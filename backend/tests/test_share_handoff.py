"""Tests for cross-worker DiskShareStore, in-place share updates and opt-in `cococv handoff` CLI."""
from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
import httpx
import pytest

from backend.cli import run_cli
from backend.cli.schema import build_initial_resume
from backend.main import app
import backend.routes.share as share_route


def _write_valid_resume(tmp_path: Path, name: str = "林零", title: str = "承接测试") -> Path:
    resume = build_initial_resume(title=title)
    resume["basic"]["name"] = name
    path = tmp_path / "resume.json"
    path.write_text(json.dumps(resume, ensure_ascii=False), encoding="utf-8")
    return path


def test_share_inplace_update_flow_and_token_isolation(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store_dir = tmp_path / "shares"
    monkeypatch.setenv("SHARE_STORE_DIR", str(store_dir))
    monkeypatch.setenv("FRONTEND_URL", "https://cococv.cn")

    worker = share_route.DiskShareStore()
    worker.clear()
    client = TestClient(app)

    # 1. Create returns a write_token and never stores its plaintext on disk
    resp = client.post(
        "/api/resume/share",
        json={
            "resume_data": {"basic": {"name": "初版"}, "education": []},
            "resume_name": "初版简历",
            "expire_minutes": 30,
        },
    )
    assert resp.status_code == 200, resp.text
    created = resp.json()
    sid = created["share_id"]
    token = created["write_token"]
    assert token and len(token) >= 24
    on_disk = json.loads((store_dir / f"{sid}.json").read_text(encoding="utf-8"))
    assert "write_token" not in on_disk
    assert on_disk["write_token_hash"] != token

    # 2. Public read and list endpoints never expose the write token
    get_resp = client.get(f"/api/resume/share/{sid}")
    assert get_resp.status_code == 200
    assert "write_token" not in get_resp.text
    list_resp = client.get("/api/resume/shares")
    assert list_resp.status_code == 200
    assert "write_token" not in list_resp.text

    # 3. Wrong / missing tokens are rejected with 403 / 422 and data stays unchanged
    wrong = client.put(
        f"/api/resume/share/{sid}",
        json={
            "resume_data": {"basic": {"name": "篡改"}},
            "resume_name": "篡改",
            "write_token": "forged-token",
        },
    )
    assert wrong.status_code == 403
    missing_token = client.put(
        f"/api/resume/share/{sid}",
        json={"resume_data": {"basic": {"name": "篡改"}}, "resume_name": "篡改"},
    )
    assert missing_token.status_code == 422
    assert worker[sid]["resume_data"]["basic"]["name"] == "初版"

    # 4. Valid token updates in place: same share_id / share_url, content & TTL refreshed
    old_expires = created["expires_at"]
    update = client.put(
        f"/api/resume/share/{sid}",
        json={
            "resume_data": {"basic": {"name": "修订版"}, "education": []},
            "resume_name": "修订版简历",
            "write_token": token,
            "expire_minutes": 90,
        },
    )
    assert update.status_code == 200, update.text
    updated = update.json()
    assert updated["share_id"] == sid
    assert updated["share_url"] == f"https://cococv.cn/share/{sid}"
    assert updated["expires_at"] >= old_expires
    assert "write_token" not in updated or updated.get("write_token") in (None, "")

    reget = client.get(f"/api/resume/share/{sid}")
    assert reget.status_code == 200
    assert reget.json()["data"]["basic"]["name"] == "修订版"
    assert reget.json()["name"] == "修订版简历"

    # 5. Update keeps working for an expired-but-not-yet-pruned record (reactivates the same link)
    rec = worker[sid]
    rec["expires_at"] = "2020-01-01T00:00:00"
    worker[sid] = rec
    revive = client.put(
        f"/api/resume/share/{sid}",
        json={
            "resume_data": {"basic": {"name": "复活版"}},
            "resume_name": "复活版",
            "write_token": token,
            "expire_minutes": 10,
        },
    )
    assert revive.status_code == 200
    assert client.get(f"/api/resume/share/{sid}").status_code == 200

    # 6. Unknown share 404s; oversized payload is rejected before token verification
    not_found = client.put(
        "/api/resume/share/doesnotexist",
        json={"resume_data": {}, "resume_name": "x", "write_token": token},
    )
    assert not_found.status_code == 404
    oversized = client.put(
        f"/api/resume/share/{sid}",
        json={
            "resume_data": {"blob": "x" * (520 * 1024)},
            "resume_name": "Big",
            "write_token": "forged-token",
        },
    )
    assert oversized.status_code == 413

    worker.clear()


def test_disk_share_store_cross_instance_ttl_size_and_traversal(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store_dir = tmp_path / "shares"
    monkeypatch.setenv("SHARE_STORE_DIR", str(store_dir))
    monkeypatch.setenv("FRONTEND_URL", "https://cococv.cn")

    # Separate DiskShareStore instances mimic multi-worker Uvicorn processes
    worker_a = share_route.DiskShareStore()
    worker_b = share_route.DiskShareStore()
    worker_a.clear()

    client = TestClient(app)

    # 1. Create with expire_minutes
    resp = client.post(
        "/api/resume/share",
        json={
            "resume_data": {"basic": {"name": "跨进程测试"}, "education": []},
            "resume_name": "跨进程测试",
            "expire_minutes": 60,
        },
    )
    assert resp.status_code == 200, resp.text
    created = resp.json()
    sid = created["share_id"]
    assert created["share_url"] == f"https://cococv.cn/share/{sid}"
    assert sid in worker_a
    assert sid in worker_b
    assert worker_b[sid]["resume_name"] == "跨进程测试"

    # 2. Fetch increments persisted view count
    get_resp = client.get(f"/api/resume/share/{sid}")
    assert get_resp.status_code == 200
    assert get_resp.json()["views"] == 1
    assert worker_b[sid]["views"] == 1

    # 3. Path traversal keys rejected safely
    with pytest.raises(KeyError):
        _ = worker_a["../secret"]
    assert client.get("/api/resume/share/..%2Fsecret").status_code in (404, 422)

    # 4. Payload > 512 KB returns 413
    oversized = client.post(
        "/api/resume/share",
        json={
            "resume_data": {"basic": {"name": "Big"}, "blob": "x" * (520 * 1024)},
            "resume_name": "Big",
            "expire_minutes": 10,
        },
    )
    assert oversized.status_code == 413

    # 5. Expired record returns 404 and is deleted from disk
    rec = worker_a[sid]
    rec["expires_at"] = "2020-01-01T00:00:00"
    worker_a[sid] = rec
    expired_resp = client.get(f"/api/resume/share/{sid}")
    assert expired_resp.status_code == 404
    assert sid not in worker_b

    worker_a.clear()
    assert len(worker_b) == 0


def test_cli_handoff_validates_before_network_and_uploads_draft(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    import backend.cli.handoff_cmd as handoff_cmd

    captured_requests: list[tuple[str, dict]] = []

    def _mock_handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured_requests.append((str(request.url), body))
        return httpx.Response(
            200,
            json={
                "share_id": "abc123xyz",
                "share_url": "https://cococv.cn/share/abc123xyz",
                "expires_at": "2026-11-16T00:00:00",
            },
        )

    monkeypatch.setattr(handoff_cmd, "_custom_httpx_transport", httpx.MockTransport(_mock_handler))

    # 1. Invalid JSON fails validation without hitting network
    bad_file = tmp_path / "bad.json"
    bad_file.write_text('{"id": "x"}', encoding="utf-8")
    code_bad = run_cli(["handoff", str(bad_file), "--api-url", "https://cococv.cn", "--json"])
    assert code_bad != 0
    bad_out = json.loads(capsys.readouterr().out)
    assert bad_out["error"]["code"] == "validation_failed"
    assert captured_requests == []

    # 2. Valid resume uploads with expire_minutes=45
    resume = build_initial_resume(title="承接测试")
    resume["basic"]["name"] = "林零"
    good_file = tmp_path / "good.json"
    good_file.write_text(json.dumps(resume, ensure_ascii=False), encoding="utf-8")

    code_ok = run_cli(
        [
            "handoff",
            str(good_file),
            "--api-url",
            "https://cococv.cn",
            "--ttl-minutes",
            "45",
            "--json",
        ]
    )
    assert code_ok == 0
    ok_out = json.loads(capsys.readouterr().out)
    assert ok_out["ok"] is True
    assert ok_out["share_id"] == "abc123xyz"
    assert ok_out["share_url"] == "https://cococv.cn/share/abc123xyz"
    assert ok_out["ttl_minutes"] == 45
    assert len(captured_requests) == 1
    req_url, req_body = captured_requests[0]
    assert req_url == "https://cococv.cn/api/resume/share"
    assert req_body["expire_minutes"] == 45
    assert req_body["resume_name"] == "林零"


def test_cli_handoff_reuses_sidecar_state_for_inplace_update(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Second run must PUT to the same share_id; --new forces a fresh POST."""
    import backend.cli.handoff_cmd as handoff_cmd

    captured: list[tuple[str, str, dict]] = []
    create_counter = {"n": 0}

    def _mock_handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured.append((request.method, str(request.url), body))
        if request.method == "POST":
            create_counter["n"] += 1
            sid = f"share-{create_counter['n']}"
            return httpx.Response(
                200,
                json={
                    "share_id": sid,
                    "share_url": f"https://cococv.cn/share/{sid}",
                    "expires_at": "2026-12-14T01:00:00",
                    "write_token": f"token-{sid}",
                },
            )
        # PUT
        sid = str(request.url).rsplit("/", 1)[-1]
        if body.get("write_token") != f"token-{sid}":
            return httpx.Response(403, json={"detail": "write_token 无效，无法原位更新该分享链接"})
        return httpx.Response(
            200,
            json={
                "share_id": sid,
                "share_url": f"https://cococv.cn/share/{sid}",
                "expires_at": "2026-12-14T02:00:00",
            },
        )

    monkeypatch.setattr(handoff_cmd, "_custom_httpx_transport", httpx.MockTransport(_mock_handler))

    good_file = _write_valid_resume(tmp_path)
    base_args = ["handoff", str(good_file), "--api-url", "https://cococv.cn", "--json"]

    # 1. First run creates and persists a 0600 sidecar with the write_token
    assert run_cli(base_args) == 0
    first = json.loads(capsys.readouterr().out)
    assert first["action"] == "create"
    assert first["share_id"] == "share-1"
    assert first["write_token"] == "token-share-1"
    state_path = tmp_path / "resume.handoff.json"
    assert first["state_file"] == str(state_path)
    assert state_path.is_file()
    assert oct(state_path.stat().st_mode & 0o777) == "0o600"
    state = json.loads(state_path.read_text(encoding="utf-8"))
    assert state["api_endpoint"] == "https://cococv.cn/api/resume/share"
    assert state["share_id"] == "share-1"

    # 2. Second run reuses the sidecar and updates in place (PUT, same URL)
    assert run_cli(base_args) == 0
    second = json.loads(capsys.readouterr().out)
    assert second["action"] == "update"
    assert second["share_id"] == "share-1"
    assert second["share_url"] == "https://cococv.cn/share/share-1"
    methods_urls = [(m, u) for m, u, _ in captured]
    assert methods_urls == [
        ("POST", "https://cococv.cn/api/resume/share"),
        ("PUT", "https://cococv.cn/api/resume/share/share-1"),
    ]
    put_body = captured[1][2]
    assert put_body["write_token"] == "token-share-1"
    assert put_body["expire_minutes"] == 60

    # 3. --new forces a separate link and overwrites the sidecar
    assert run_cli([*base_args, "--new"]) == 0
    third = json.loads(capsys.readouterr().out)
    assert third["action"] == "create"
    assert third["share_id"] == "share-2"
    assert json.loads(state_path.read_text(encoding="utf-8"))["share_id"] == "share-2"

    # 4. Explicit --share-id/--write-token target an arbitrary share without sidecar lookup
    assert run_cli(
        [
            *base_args,
            "--share-id",
            "share-1",
            "--write-token",
            "token-share-1",
        ]
    ) == 0
    fourth = json.loads(capsys.readouterr().out)
    assert fourth["action"] == "update"
    assert fourth["share_id"] == "share-1"
    assert captured[-1][0] == "PUT"
    assert captured[-1][1].endswith("/share/share-1")

    # 5. --share-id without any token errors before hitting the network
    before = len(captured)
    code_missing = run_cli([*base_args, "--share-id", "orphan-share"])
    assert code_missing != 0
    err_out = json.loads(capsys.readouterr().out)
    assert err_out["error"]["code"] == "missing_write_token"
    assert len(captured) == before


def test_cli_handoff_recovers_new_link_when_share_pruned_and_rejects_bad_token(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """PUT 404 -> transparently recreate a fresh link; PUT 403 -> hard error suggesting --new."""
    import backend.cli.handoff_cmd as handoff_cmd

    existing_shares: set[str] = set()

    def _mock_handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        if request.method == "POST":
            sid = "fresh-share"
            existing_shares.add(sid)
            return httpx.Response(
                200,
                json={
                    "share_id": sid,
                    "share_url": f"https://cococv.cn/share/{sid}",
                    "expires_at": "2026-12-14T01:00:00",
                    "write_token": "fresh-token",
                },
            )
        sid = str(request.url).rsplit("/", 1)[-1]
        if sid not in existing_shares:
            return httpx.Response(404, json={"detail": "分享链接不存在"})
        if body.get("write_token") != "fresh-token":
            return httpx.Response(403, json={"detail": "write_token 无效，无法原位更新该分享链接"})
        return httpx.Response(200, json={"share_id": sid, "share_url": "https://cococv.cn/share/x", "expires_at": "x"})

    monkeypatch.setattr(handoff_cmd, "_custom_httpx_transport", httpx.MockTransport(_mock_handler))

    good_file = _write_valid_resume(tmp_path)
    base_args = ["handoff", str(good_file), "--api-url", "https://cococv.cn", "--json"]

    # 1. Seed the sidecar with a share that no longer exists server-side -> recreate
    state_path = tmp_path / "resume.handoff.json"
    state_path.write_text(
        json.dumps(
            {
                "version": 1,
                "api_endpoint": "https://cococv.cn/api/resume/share",
                "share_id": "pruned-share",
                "share_url": "https://cococv.cn/share/pruned-share",
                "write_token": "old-token",
                "updated_at": "2026-12-14T00:00:00+00:00",
            }
        ),
        encoding="utf-8",
    )
    assert run_cli(base_args) == 0
    recovered = json.loads(capsys.readouterr().out)
    assert recovered["action"] == "create"
    assert recovered["recovered"] is True
    assert recovered["share_id"] == "fresh-share"
    assert json.loads(state_path.read_text(encoding="utf-8"))["share_id"] == "fresh-share"

    # 2. Tampered token -> server 403 is a hard error mentioning --new, no silent re-creation
    state = json.loads(state_path.read_text(encoding="utf-8"))
    state["write_token"] = "tampered-token"
    state_path.write_text(json.dumps(state), encoding="utf-8")
    code_403 = run_cli(base_args)
    assert code_403 != 0
    err_out = json.loads(capsys.readouterr().out)
    assert err_out["error"]["code"] == "http_403"
    assert "--new" in err_out["error"]["message"]

    # 3. --new after a 403 recovers with a fresh link
    assert run_cli([*base_args, "--new"]) == 0
    final = json.loads(capsys.readouterr().out)
    assert final["action"] == "create"
    assert final["share_id"] == "fresh-share"
