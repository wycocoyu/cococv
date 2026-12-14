"""Tests for the (share_id, content_hash) compiled-PDF cache on GET /api/resume/share/{id}/pdf."""
from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from backend.main import app
from backend.cli.schema import build_initial_resume
import backend.routes.share as share_route
import backend.latex_generator as latex_generator

FAKE_PDF = b"%PDF-1.4 fake-share-pdf\n%%EOF"
FAKE_PDF_UPDATED = b"%PDF-1.4 fake-share-pdf-updated\n%%EOF"


def _valid_resume(name: str = "缓存测试") -> dict:
    resume = build_initial_resume(title="后端工程师")
    resume["basic"]["name"] = name
    return resume


@pytest.fixture()
def share_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    store_dir = tmp_path / "shares"
    monkeypatch.setenv("SHARE_STORE_DIR", str(store_dir))
    monkeypatch.setenv("FRONTEND_URL", "https://cococv.cn")
    worker = share_route.DiskShareStore()
    worker.clear()
    compile_calls: list[str] = []

    def fake_compile(latex_content, template_dir, **kwargs):
        compile_calls.append(latex_content[:0])
        return io.BytesIO(FAKE_PDF)

    monkeypatch.setattr(latex_generator, "compile_latex_to_pdf", fake_compile)
    # 预编译是后台线程：测试中直接同步执行，保证断言确定性
    monkeypatch.setattr(share_route, "prewarm_share_pdf", lambda sid, data: None)
    client = TestClient(app)
    yield client, worker, compile_calls
    worker.clear()


def _create_share(client: TestClient, name: str = "缓存测试") -> tuple[str, str]:
    resp = client.post(
        "/api/resume/share",
        json={
            "resume_data": _valid_resume(name),
            "resume_name": f"{name}简历",
            "expire_minutes": 60,
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    return body["share_id"], body["write_token"]


def test_share_pdf_endpoint_compiles_once_then_serves_cache(share_env) -> None:
    client, worker, compile_calls = share_env
    sid, _token = _create_share(client)

    # 第一次请求：MISS，执行一次真实（此处为 monkeypatch 的确定性）编译
    first = client.get(f"/api/resume/share/{sid}/pdf")
    assert first.status_code == 200, first.text
    assert first.content == FAKE_PDF
    assert first.headers["content-type"].startswith("application/pdf")
    assert first.headers["X-PDF-Cache"] == "MISS"
    assert first.headers["Cache-Control"] == "no-store"
    assert len(compile_calls) == 1

    # 第二次请求内容未变：HIT，不再编译
    second = client.get(f"/api/resume/share/{sid}/pdf")
    assert second.status_code == 200
    assert second.content == FAKE_PDF
    assert second.headers["X-PDF-Cache"] == "HIT"
    assert len(compile_calls) == 1

    # 读取分享元数据接口不受影响
    meta = client.get(f"/api/resume/share/{sid}")
    assert meta.status_code == 200
    assert meta.json()["success"] is True

    worker.clear()


def test_share_pdf_cache_invalidates_after_inplace_update(share_env, monkeypatch: pytest.MonkeyPatch) -> None:
    client, worker, compile_calls = share_env
    sid, token = _create_share(client)

    first = client.get(f"/api/resume/share/{sid}/pdf")
    assert first.status_code == 200
    assert len(compile_calls) == 1

    # 原位更新为新内容：第二次编译返回不同字节
    def fake_compile_v2(latex_content, template_dir, **kwargs):
        compile_calls.append("v2")
        return io.BytesIO(FAKE_PDF_UPDATED)

    monkeypatch.setattr(latex_generator, "compile_latex_to_pdf", fake_compile_v2)

    updated = client.put(
        f"/api/resume/share/{sid}",
        json={
            "resume_data": _valid_resume("修订版"),
            "resume_name": "修订版简历",
            "write_token": token,
            "expire_minutes": 60,
        },
    )
    assert updated.status_code == 200, updated.text

    third = client.get(f"/api/resume/share/{sid}/pdf")
    assert third.status_code == 200
    assert third.content == FAKE_PDF_UPDATED
    assert third.headers["X-PDF-Cache"] == "MISS"
    assert len(compile_calls) == 2

    # 相同新内容再次访问命中缓存
    fourth = client.get(f"/api/resume/share/{sid}/pdf")
    assert fourth.status_code == 200
    assert fourth.content == FAKE_PDF_UPDATED
    assert fourth.headers["X-PDF-Cache"] == "HIT"
    assert len(compile_calls) == 2

    worker.clear()


def test_share_pdf_endpoint_404_and_uncompilable_payload(share_env) -> None:
    client, worker, compile_calls = share_env

    missing = client.get("/api/resume/share/doesnotexist/pdf")
    assert missing.status_code == 404

    # 手工写入一个后端裸格式（非编辑器格式）的分享：无法转换编译 -> 422
    sid, _ = _create_share(client)
    record = worker[sid]
    record["resume_data"] = {"name": "裸格式", "contact": {}}
    worker[sid] = record

    resp = client.get(f"/api/resume/share/{sid}/pdf")
    assert resp.status_code == 422
    assert len(compile_calls) == 0

    # 过期分享直接 404 且不触发编译
    record = worker[sid]
    record["resume_data"] = _valid_resume()
    record["expires_at"] = "2020-01-01T00:00:00"
    worker[sid] = record
    expired = client.get(f"/api/resume/share/{sid}/pdf")
    assert expired.status_code == 404
    assert len(compile_calls) == 0

    worker.clear()


def test_prewarm_invokes_compile_and_caches_pdf(share_env, monkeypatch: pytest.MonkeyPatch) -> None:
    client, worker, compile_calls = share_env

    # 恢复真实 prewarm 但同步执行线程逻辑：直接调用 prewarm 函数本体
    monkeypatch.setattr(
        share_route,
        "prewarm_share_pdf",
        lambda sid, data: share_route._compile_share_pdf_sync(
            data, share_route._share_pdf_cache_key(sid, share_route._share_content_hash(data))
        ),
    )

    resp = client.post(
        "/api/resume/share",
        json={
            "resume_data": _valid_resume("预热"),
            "resume_name": "预热简历",
            "expire_minutes": 60,
        },
    )
    assert resp.status_code == 200
    sid = resp.json()["share_id"]
    assert len(compile_calls) == 1

    # 首次访问即命中预编译缓存
    hit = client.get(f"/api/resume/share/{sid}/pdf")
    assert hit.status_code == 200
    assert hit.headers["X-PDF-Cache"] == "HIT"
    assert hit.content == FAKE_PDF
    assert len(compile_calls) == 1

    worker.clear()


def test_compile_share_pdf_sync_marks_slot_held_inside_worker_thread(share_env, monkeypatch: pytest.MonkeyPatch) -> None:
    """回归：后台线程内嵌套的 latex 编译不得二次占用编译槽（contextvars 不跨线程传播）。"""
    _client, worker, compile_calls = share_env
    import backend.services.pdf_guard as pdf_guard

    held_seen: list[bool] = []
    original_compile = latex_generator.compile_latex_to_pdf

    def spy_compile(latex_content, template_dir, **kwargs):
        held_seen.append(pdf_guard._COMPILE_SLOT_HELD.get())
        return io.BytesIO(FAKE_PDF)

    monkeypatch.setattr(latex_generator, "compile_latex_to_pdf", spy_compile)
    data = _valid_resume()
    key = share_route._share_pdf_cache_key("slotcheck", share_route._share_content_hash(data))
    out = share_route._compile_share_pdf_sync(data, key)
    assert out == FAKE_PDF
    assert held_seen == [True]

    monkeypatch.setattr(latex_generator, "compile_latex_to_pdf", original_compile)
    worker.clear()


def test_share_content_hash_is_key_order_invariant() -> None:
    a = {"basic": {"name": "甲", "title": "x"}, "menuSections": []}
    b = {"menuSections": [], "basic": {"title": "x", "name": "甲"}}
    assert share_route._share_content_hash(a) == share_route._share_content_hash(b)
    c = {"basic": {"name": "乙", "title": "x"}, "menuSections": []}
    assert share_route._share_content_hash(a) != share_route._share_content_hash(c)

    key = share_route._share_pdf_cache_key("A" * 64, share_route._share_content_hash(a))
    assert len(key) <= 128
    import backend.services.pdf_guard as pdf_guard

    assert pdf_guard.is_safe_cache_key(key)
