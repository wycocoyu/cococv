"""Deterministic tests for Issue #79 (L2 PDFCache, remote asset cache, .fmt acceleration) and Issue #82 (semaphore + burst rate limit)."""
from __future__ import annotations

from io import BytesIO
import os
from pathlib import Path
import socket
import sys
import threading
import time
from types import SimpleNamespace
import urllib.request

from fastapi.testclient import TestClient
import pytest

from backend import company_logos, latex_compiler, latex_generator, school_logos
from backend.main import app
import backend.middleware.auth as backend_auth_mod
from backend.middleware.auth import AppUser
from backend.routes import pdf as pdf_route
from backend.services import pdf_guard
import middleware.auth as mw_auth_mod


FAKE_PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRfake-png"
VALID_PDF = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"
SAMPLE_RESUME_TEX = (
    "% !TEX TS-program = xelatex\n"
    "\\documentclass[11pt]{resume}\n"
    "\\usepackage{zh_CN-Adobefonts_external}\n"
    "\\usepackage{linespacing_fix}\n"
    "\\usepackage{cite}\n"
    "\\usepackage{graphicx}\n"
    "\\pdfstringdefDisableCommands{\n  \\def\\hspace#1{}\n}\n"
    "\\begin{document}\n"
    "\\name{张三}\n"
    "\\end{document}\n"
)


def _minimal_type0_pdf(*, with_tounicode: bool) -> bytes:
    cmap = (
        b"/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n"
        b"/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n"
        b"/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n"
        b"1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n"
        b"1 beginbfchar\n<0001> <5F20>\nendbfchar\n"
        b"endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n"
    )
    tu = b" /ToUnicode 6 0 R" if with_tounicode else b""
    font_obj = (
        b"5 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /AdobeSongStd-Light "
        b"/Encoding /Identity-H /DescendantFonts [7 0 R]" + tu + b" >>\nendobj\n"
    )
    cmap_obj = (
        f"6 0 obj\n<< /Length {len(cmap)} >>\nstream\n".encode("ascii") + cmap + b"\nendstream\nendobj\n"
        if with_tounicode
        else b""
    )
    return (
        b"%PDF-1.4\n"
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n"
        b"4 0 obj\n<< /Length 33 >>\nstream\nBT /F1 12 Tf 72 712 Td <0001> Tj ET\nendstream\nendobj\n"
        + font_obj
        + cmap_obj
        + b"7 0 obj\n<< /Type /Font /Subtype /CIDFontType0 /BaseFont /AdobeSongStd-Light "
        b"/CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /FontDescriptor 8 0 R >>\nendobj\n"
        b"8 0 obj\n<< /Type /FontDescriptor /FontName /AdobeSongStd-Light /Flags 4 "
        b"/FontBBox [0 0 1000 1000] /Ascent 880 /Descent -120 /CapHeight 800 /StemV 80 >>\nendobj\n"
        b"xref\n0 9\n0000000000 65535 f \ntrailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n"
    )


@pytest.fixture(autouse=True)
def _isolated_pdf_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    disk_dir = tmp_path / "pdf_cache"
    asset_dir = tmp_path / "asset_cache"
    fmt_dir = tmp_path / "fmt_cache"
    monkeypatch.setenv("PDF_DISK_CACHE_DIR", str(disk_dir))
    monkeypatch.setenv("PDF_ASSET_CACHE_DIR", str(asset_dir))
    monkeypatch.setenv("PDF_FMT_CACHE_DIR", str(fmt_dir))
    monkeypatch.setenv("PDF_DISK_CACHE_MAX_BYTES", str(10 * 1024 * 1024))
    monkeypatch.setenv("PDF_ASSET_CACHE_MAX_BYTES", str(10 * 1024 * 1024))
    monkeypatch.setenv("PDF_ASSET_CACHE_TTL_SECONDS", "600")
    monkeypatch.setenv("MAX_CONCURRENT_LATEX_COMPILES", "2")
    monkeypatch.setenv("LATEX_COMPILE_QUEUE_TIMEOUT_SECONDS", "5")
    monkeypatch.setenv("PDF_COMPILE_RATE_LIMIT_MAX", "15")
    monkeypatch.setenv("PDF_COMPILE_RATE_LIMIT_WINDOW_SECONDS", "60")

    pdf_route._pdf_cache.clear()
    latex_generator.clear_user_photo_cache()
    pdf_guard.clear_remote_asset_cache()
    pdf_guard.clear_fmt_cache()
    pdf_guard.reset_compile_limiter()
    pdf_guard.reset_pdf_rate_limiter()
    company_logos.clear_cache()
    school_logos.clear_cache()

    try:
        yield tmp_path
    finally:
        pdf_route._pdf_cache.clear()
        latex_generator.clear_user_photo_cache()
        pdf_guard.clear_remote_asset_cache()
        pdf_guard.clear_fmt_cache()
        pdf_guard.reset_compile_limiter()
        pdf_guard.reset_pdf_rate_limiter()
        app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Issue #79: Cross-Worker L2 Disk PDFCache
# ---------------------------------------------------------------------------


def test_pdf_cache_cross_worker_disk_l2_sharing_and_promotion(tmp_path: Path):
    shared_dir = tmp_path / "shared_l2"
    worker_a = pdf_route.PDFCache(max_size=10, disk_dir=shared_dir)
    worker_b = pdf_route.PDFCache(max_size=10, disk_dir=shared_dir)

    key = worker_a.get_cache_key({"name": "Alice"}, ["summary"])
    worker_a.put(key, VALID_PDF)

    assert not list(shared_dir.glob("*.tmp"))
    assert (shared_dir / f"{key}.pdf").is_file()

    # Worker B has empty L1, hits L2 disk, then promotes into its L1
    hit_b, tier_b = worker_b.get_with_tier(key)
    assert hit_b == VALID_PDF
    assert tier_b == "L2"

    hit_b2, tier_b2 = worker_b.get_with_tier(key)
    assert hit_b2 == VALID_PDF
    assert tier_b2 == "L1"


def test_pdf_cache_disk_lru_eviction_and_atomic_write(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    shared_dir = tmp_path / "bounded_l2"
    cache = pdf_route.PDFCache(max_size=10, disk_dir=shared_dir, max_disk_bytes=120)

    k1 = "a" * 64
    k2 = "b" * 64
    k3 = "c" * 64
    p50 = b"%PDF-" + b"x" * 45  # 50 bytes

    cache.put(k1, p50)
    time.sleep(0.01)
    cache.put(k2, p50)
    time.sleep(0.01)
    # Touch k1 so k2 is the LRU victim
    cache._cache.clear()
    assert cache.get(k1) == p50
    time.sleep(0.01)

    cache.put(k3, p50)  # 150 > 120 -> k2 must be evicted

    assert (shared_dir / f"{k1}.pdf").is_file()
    assert not (shared_dir / f"{k2}.pdf").is_file()
    assert (shared_dir / f"{k3}.pdf").is_file()

    # Unsafe keys must never traverse disk dir
    cache.put("../escape", b"bad")
    assert not (tmp_path / "escape.pdf").exists()

    # Failed atomic replace cleans up temp file
    def _boom_replace(_src, _dst):
        raise OSError("disk full")

    monkeypatch.setattr(pdf_guard.os, "replace", _boom_replace)
    cache.put("d" * 64, p50)
    assert not list(shared_dir.glob("*.tmp"))
    assert not (shared_dir / f"{'d' * 64}.pdf").exists()


# ---------------------------------------------------------------------------
# Issue #79: Safe Remote Logo/Avatar Byte Cache & SSRF Protection
# ---------------------------------------------------------------------------


def test_ssrf_blocks_private_loopback_metadata_and_redirects(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    blocked_urls = [
        "/etc/passwd",
        "file:///etc/passwd",
        "ftp://example.com/a.png",
        "http://127.0.0.1/avatar.png",
        "http://localhost/avatar.png",
        "http://[::1]/avatar.png",
        "http://[::ffff:127.0.0.1]/avatar.png",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/avatar.png",
        "http://192.168.1.10/avatar.png",
        "http://100.64.0.1/avatar.png",
        "http://metadata.internal/avatar.png",
        "https://user:pass@cdn.example.com/avatar.png",
    ]
    for url in blocked_urls:
        with pytest.raises(pdf_guard.SSRFBlockedError):
            pdf_guard.validate_remote_asset_url(url)

    # DNS resolving to private IP is blocked
    monkeypatch.setattr(
        pdf_guard.socket,
        "getaddrinfo",
        lambda *_a, **_k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))],
    )
    with pytest.raises(pdf_guard.SSRFBlockedError):
        pdf_guard.validate_remote_asset_url("https://rebind.public.test/avatar.png")

    # Redirect hop to internal IP is blocked by _SafeRedirectHandler
    handler = pdf_guard._SafeRedirectHandler()
    req = urllib.request.Request("https://public.test/start.png")
    with pytest.raises(pdf_guard.SSRFBlockedError):
        handler.redirect_request(req, None, 302, "Found", {}, "http://169.254.169.254/latest")

    # End-to-end compile_latex_to_pdf degrades SSRF photo URL without calling downloader
    download_calls = 0

    def _fail_if_called(*_a, **_k):
        nonlocal download_calls
        download_calls += 1
        raise AssertionError("SSRF URL must never invoke network downloader")

    monkeypatch.setattr(company_logos, "_download_url_to_path", _fail_if_called)
    monkeypatch.setattr(latex_generator, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(
        latex_generator.subprocess,
        "run",
        lambda cmd, cwd=None, **_k: (
            (Path(cwd) / "resume.pdf").write_bytes(VALID_PDF),
            SimpleNamespace(returncode=0, stdout="", stderr=""),
        )[1],
    )

    template_dir = Path(__file__).resolve().parents[2] / "latex-resume-template"
    warnings_out: list[str] = []
    pdf_io = latex_generator.compile_latex_to_pdf(
        SAMPLE_RESUME_TEX,
        template_dir,
        resume_data={"name": "张三", "photo": "http://169.254.169.254/latest/meta-data"},
        warnings_out=warnings_out,
        use_fmt=False,
    )
    assert pdf_io.getvalue() == VALID_PDF
    assert download_calls == 0
    assert warnings_out


def test_remote_avatar_and_logo_disk_cache_across_cold_compiles(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    fetch_calls: list[str] = []

    def _fake_download(url: str, local_path: Path, timeout: float = 15.0):
        fetch_calls.append(url)
        Path(local_path).write_bytes(FAKE_PNG)

    monkeypatch.setattr(company_logos, "_download_url_to_path", _fake_download)
    monkeypatch.setattr(latex_generator, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(
        latex_generator.subprocess,
        "run",
        lambda cmd, cwd=None, **_k: (
            (Path(cwd) / "resume.pdf").write_bytes(VALID_PDF),
            SimpleNamespace(returncode=0, stdout="", stderr=""),
        )[1],
    )
    # Force DNS validation to resolve fake public IP for test domains
    monkeypatch.setattr(
        pdf_guard.socket,
        "getaddrinfo",
        lambda host, port, **_k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port))],
    )

    template_dir = Path(__file__).resolve().parents[2] / "latex-resume-template"
    resume = {
        "name": "张三",
        "photo": "https://cdn.example.com/u1/avatar.png",
        "internships": [{"company": "RemoteCo", "logo": "https://cdn.example.com/logos/co.png"}],
    }

    # Cold compile 1 fetches avatar + remote logo once
    pdf1 = latex_generator.compile_latex_to_pdf(
        SAMPLE_RESUME_TEX, template_dir, resume_data=resume, use_fmt=False
    )
    assert pdf1.getvalue() == VALID_PDF
    assert len(fetch_calls) == 2

    # Simulate fresh worker process: wipe in-memory L1 caches while keeping disk asset cache
    latex_generator.clear_user_photo_cache()
    pdf_guard.get_remote_asset_cache()._memory.clear()

    # Cold compile 2 hits disk asset cache -> zero additional network calls
    pdf2 = latex_generator.compile_latex_to_pdf(
        SAMPLE_RESUME_TEX, template_dir, resume_data=resume, use_fmt=False
    )
    assert pdf2.getvalue() == VALID_PDF
    assert len(fetch_calls) == 2

    # Invalid/non-image bytes must not be cached
    bad_calls = 0

    def _bad_download(url: str, local_path: Path, timeout: float = 15.0):
        nonlocal bad_calls
        bad_calls += 1
        Path(local_path).write_bytes(b"<html>404</html>")

    monkeypatch.setattr(company_logos, "_download_url_to_path", _bad_download)
    assert (
        pdf_guard.fetch_remote_asset_cached(
            "https://cdn.example.com/bad.html",
            ext_detector=latex_generator._detect_xelatex_image_ext,
            downloader=_bad_download,
        )
        is None
    )
    assert (
        pdf_guard.fetch_remote_asset_cached(
            "https://cdn.example.com/bad.html",
            ext_detector=latex_generator._detect_xelatex_image_ext,
            downloader=_bad_download,
        )
        is None
    )
    assert bad_calls == 2


# ---------------------------------------------------------------------------
# Issue #79: Precompiled LaTeX .fmt Acceleration & Graceful Fallbacks
# ---------------------------------------------------------------------------


def test_fmt_acceleration_and_template_fingerprint_invalidation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    tpl_dir = tmp_path / "tpl"
    tpl_dir.mkdir()
    for fname in (
        "resume.cls",
        "zh_CN-Adobefonts_external.sty",
        "zh_CN-Adobefonts_internal.sty",
        "linespacing_fix.sty",
        "fontawesome.sty",
    ):
        (tpl_dir / fname).write_text(f"% {fname} v1\n", encoding="utf-8")

    commands_seen: list[list[str]] = []

    def _fake_xelatex(cmd, cwd=None, **_kwargs):
        commands_seen.append(list(cmd))
        if "-ini" in cmd:
            job = next(c.split("=", 1)[1] for c in cmd if c.startswith("-jobname="))
            (Path(cwd) / f"{job}.fmt").write_bytes(b"FAKEFMT1")
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        if "-fmt" in cmd:
            (Path(cwd) / "resume.pdf").write_bytes(_minimal_type0_pdf(with_tounicode=True))
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        raise AssertionError(f"Unexpected fallback cmd: {cmd}")

    monkeypatch.setattr(latex_generator, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(latex_generator.subprocess, "run", _fake_xelatex)

    # First compile: builds .fmt (-ini) then compiles (-fmt)
    out1 = latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, use_fmt=True)
    assert out1.getvalue().startswith(b"%PDF-")
    assert len(commands_seen) == 2
    assert "-ini" in commands_seen[0]
    assert "-fmt" in commands_seen[1]

    # Second compile: reuses cached .fmt without -ini
    commands_seen.clear()
    out2 = latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, use_fmt=True)
    assert out2.getvalue().startswith(b"%PDF-")
    assert len(commands_seen) == 1
    assert "-fmt" in commands_seen[0]

    # Modify template file -> template fingerprint changes -> triggers new .fmt build
    (tpl_dir / "resume.cls").write_text("% resume.cls v2 changed\n", encoding="utf-8")
    commands_seen.clear()
    out3 = latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, use_fmt=True)
    assert out3.getvalue().startswith(b"%PDF-")
    assert len(commands_seen) == 2
    assert "-ini" in commands_seen[0]


def test_fmt_falls_back_gracefully_on_build_failure_and_cjk_cmap_failure(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    tpl_dir = Path(__file__).resolve().parents[2] / "latex-resume-template"

    # Case 1: .fmt generation fails -> standard compile succeeds
    seen1: list[list[str]] = []

    def _fail_ini_run(cmd, cwd=None, **_kwargs):
        seen1.append(list(cmd))
        if "-ini" in cmd:
            return SimpleNamespace(returncode=1, stdout="! Cannot dump", stderr="")
        (Path(cwd) / "resume.pdf").write_bytes(_minimal_type0_pdf(with_tounicode=True))
        return SimpleNamespace(returncode=0, stdout="", stderr="")

    monkeypatch.setattr(latex_generator, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(latex_generator.subprocess, "run", _fail_ini_run)
    pdf_a = latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, use_fmt=True)
    assert pdf_a.getvalue().startswith(b"%PDF-")
    assert any("-ini" in c for c in seen1)
    assert any("-ini" not in c and "-fmt" not in c for c in seen1)

    # Case 2: .fmt PDF fails CJK /ToUnicode check (tested with pymupdf=None stdlib check!) -> fallback to standard
    pdf_guard.clear_fmt_cache()
    monkeypatch.setitem(sys.modules, "pymupdf", None)
    monkeypatch.setitem(sys.modules, "fitz", None)
    seen2: list[list[str]] = []

    def _bad_cjk_fmt_run(cmd, cwd=None, **_kwargs):
        seen2.append(list(cmd))
        if "-ini" in cmd:
            job = next(c.split("=", 1)[1] for c in cmd if c.startswith("-jobname="))
            (Path(cwd) / f"{job}.fmt").write_bytes(b"FAKEFMT2")
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        if "-fmt" in cmd:
            # Missing /ToUnicode on Type0 font!
            (Path(cwd) / "resume.pdf").write_bytes(_minimal_type0_pdf(with_tounicode=False))
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        # Standard fallback produces valid Type0 + /ToUnicode
        (Path(cwd) / "resume.pdf").write_bytes(_minimal_type0_pdf(with_tounicode=True))
        return SimpleNamespace(returncode=0, stdout="", stderr="")

    monkeypatch.setattr(latex_compiler, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(latex_compiler.subprocess, "run", _bad_cjk_fmt_run)
    monkeypatch.setattr(latex_compiler, "_ensure_cjk_tounicode_cmaps", lambda b, _t: b)

    pdf_b = latex_compiler.compile_latex_raw(SAMPLE_RESUME_TEX, use_fmt=True)
    assert b"/ToUnicode" in pdf_b.getvalue()
    assert any("-fmt" in c for c in seen2)
    assert any("-ini" not in c and "-fmt" not in c for c in seen2)

    # Case 3: xelatex absent raises clean RuntimeError without crashing .fmt manager
    monkeypatch.setattr(latex_compiler, "resolve_xelatex_executable", lambda: None)
    with pytest.raises(RuntimeError, match="xelatex"):
        latex_compiler.compile_latex_raw(SAMPLE_RESUME_TEX, use_fmt=True)


# ---------------------------------------------------------------------------
# Issue #82: XeLaTeX Concurrency Semaphore & Lock-Free Cache Hits
# ---------------------------------------------------------------------------


def test_concurrency_semaphore_returns_429_while_l1_and_l2_hits_stay_lock_free(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("MAX_CONCURRENT_LATEX_COMPILES", "1")
    monkeypatch.setenv("LATEX_COMPILE_QUEUE_TIMEOUT_SECONDS", "0.08")

    # Seed one cached PDF first
    monkeypatch.setattr(pdf_route, "_prepare_latex_content", lambda *_a, **_k: "latex")
    monkeypatch.setattr(pdf_route, "_compile_pdf_bytes", lambda *_a, **_k: VALID_PDF)
    client = TestClient(app)

    cached_payload = {"resume": {"name": "CachedUser"}, "section_order": []}
    seed_resp = client.post("/api/pdf/render", json=cached_payload)
    assert seed_resp.status_code == 200
    assert seed_resp.headers["X-PDF-Cache"] == "MISS"

    # Now make cold compile block on an event inside _compile_pdf_bytes
    entered = threading.Event()
    release = threading.Event()

    def _blocking_compile(*_a, **_k):
        entered.set()
        release.wait(timeout=5.0)
        return VALID_PDF

    monkeypatch.setattr(pdf_route, "_compile_pdf_bytes", _blocking_compile)

    holder_results: list[int] = []

    def _run_holder():
        resp = client.post("/api/pdf/render", json={"resume": {"name": "SlowUser"}, "section_order": []})
        holder_results.append(resp.status_code)

    holder_thread = threading.Thread(target=_run_holder)
    holder_thread.start()
    assert entered.wait(timeout=3.0)

    try:
        # 1. Another cold compile on /api/pdf/render must time out with 429
        busy_resp = client.post("/api/pdf/render", json={"resume": {"name": "Burst1"}, "section_order": []})
        assert busy_resp.status_code == 429
        assert "Retry-After" in busy_resp.headers

        # 2. Cold compile on /api/pdf/render/stream must also return HTTP 429
        busy_stream = client.post(
            "/api/pdf/render/stream",
            json={"resume": {"name": "BurstStream"}, "section_order": []},
        )
        assert busy_stream.status_code == 429

        # 3. L1 cache hit MUST stay 100% lock-free and succeed immediately (200)
        l1_hit = client.post("/api/pdf/render", json=cached_payload)
        assert l1_hit.status_code == 200
        assert l1_hit.headers["X-PDF-Cache"] == "HIT"
        assert l1_hit.headers["X-PDF-Cache-Tier"] == "L1"

        # 4. L2 disk cache hit (clear L1 only!) MUST also succeed immediately (200) on both routes
        pdf_route._pdf_cache._cache.clear()
        l2_hit = client.post("/api/pdf/render", json=cached_payload)
        assert l2_hit.status_code == 200
        assert l2_hit.headers["X-PDF-Cache"] == "HIT"
        assert l2_hit.headers["X-PDF-Cache-Tier"] == "L2"

        pdf_route._pdf_cache._cache.clear()
        l2_stream_hit = client.post("/api/pdf/render/stream", json=cached_payload)
        assert l2_stream_hit.status_code == 200
        assert "event: pdf" in l2_stream_hit.text
    finally:
        release.set()
        holder_thread.join(timeout=5.0)

    assert holder_results == [200]


def test_direct_compiler_entrypoint_guards_concurrency_without_deadlock(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("MAX_CONCURRENT_LATEX_COMPILES", "1")
    monkeypatch.setenv("LATEX_COMPILE_QUEUE_TIMEOUT_SECONDS", "0.05")
    monkeypatch.setattr(latex_compiler, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")

    entered = threading.Event()
    release = threading.Event()

    def _slow_subprocess(cmd, cwd=None, **_kwargs):
        entered.set()
        release.wait(timeout=5.0)
        (Path(cwd) / "resume.pdf").write_bytes(VALID_PDF)
        return SimpleNamespace(returncode=0, stdout="", stderr="")

    monkeypatch.setattr(latex_compiler.subprocess, "run", _slow_subprocess)
    monkeypatch.setattr(latex_compiler, "_ensure_cjk_tounicode_cmaps", lambda b, _t: b)

    t_out: list[bytes] = []

    def _run_first():
        t_out.append(latex_compiler.compile_latex_raw("tex-1", use_fmt=False).getvalue())

    t1 = threading.Thread(target=_run_first)
    t1.start()
    assert entered.wait(timeout=3.0)
    try:
        with pytest.raises(pdf_guard.LatexCompileQueueTimeoutError):
            latex_compiler.compile_latex_raw("tex-2", use_fmt=False)
    finally:
        release.set()
        t1.join(timeout=5.0)

    assert t_out == [VALID_PDF]

    # Verify nested compile_slot_held_context() does not deadlock when MAX_CONCURRENT_LATEX_COMPILES=1
    release.set()
    with pdf_guard.acquire_compile_slot_sync():
        with pdf_guard.compile_slot_held_context():
            assert latex_compiler.compile_latex_raw("tex-nested", use_fmt=False).getvalue() == VALID_PDF


# ---------------------------------------------------------------------------
# Issue #82: Sliding-Window Per-IP Burst Rate Limiter (Cache-Miss Only)
# ---------------------------------------------------------------------------


def test_per_ip_sliding_window_rate_limit_applies_only_to_cache_misses(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("PDF_COMPILE_RATE_LIMIT_MAX", "2")
    monkeypatch.setenv("PDF_COMPILE_RATE_LIMIT_WINDOW_SECONDS", "60")
    monkeypatch.setattr(pdf_route, "_prepare_latex_content", lambda *_a, **_k: "latex")
    monkeypatch.setattr(pdf_route, "_compile_pdf_bytes", lambda *_a, **_k: VALID_PDF)

    client = TestClient(app)
    headers_ip_a = {"X-Forwarded-For": "198.51.100.10"}
    headers_ip_b = {"X-Forwarded-For": "203.0.113.20"}

    r1 = client.post("/api/pdf/render", json={"resume": {"name": "U1"}, "section_order": []}, headers=headers_ip_a)
    assert r1.status_code == 200
    r2 = client.post("/api/pdf/render", json={"resume": {"name": "U2"}, "section_order": []}, headers=headers_ip_a)
    assert r2.status_code == 200

    # 3rd cache-miss from IP A is rejected with 429
    r3 = client.post("/api/pdf/render", json={"resume": {"name": "U3"}, "section_order": []}, headers=headers_ip_a)
    assert r3.status_code == 429
    assert int(r3.headers["Retry-After"]) >= 1

    # Stream endpoint also respects IP burst limit on cache-miss
    r3_stream = client.post(
        "/api/pdf/render/stream",
        json={"resume": {"name": "U4"}, "section_order": []},
        headers=headers_ip_a,
    )
    assert r3_stream.status_code == 429

    # Cache HITs from IP A (both L1 and L2 disk) still succeed 200!
    r_hit_l1 = client.post(
        "/api/pdf/render",
        json={"resume": {"name": "U1"}, "section_order": []},
        headers=headers_ip_a,
    )
    assert r_hit_l1.status_code == 200
    assert r_hit_l1.headers["X-PDF-Cache"] == "HIT"

    pdf_route._pdf_cache._cache.clear()
    r_hit_l2 = client.post(
        "/api/pdf/render/stream",
        json={"resume": {"name": "U1"}, "section_order": []},
        headers=headers_ip_a,
    )
    assert r_hit_l2.status_code == 200

    # Different IP B has its own independent window
    r_b = client.post("/api/pdf/render", json={"resume": {"name": "U5"}, "section_order": []}, headers=headers_ip_b)
    assert r_b.status_code == 200

    # Window expiry allows IP A again
    monkeypatch.setenv("PDF_COMPILE_RATE_LIMIT_WINDOW_SECONDS", "0.05")
    pdf_guard.reset_pdf_rate_limiter()
    assert client.post("/api/pdf/render", json={"resume": {"name": "U6"}, "section_order": []}, headers=headers_ip_a).status_code == 200
    assert client.post("/api/pdf/render", json={"resume": {"name": "U7"}, "section_order": []}, headers=headers_ip_a).status_code == 200
    assert client.post("/api/pdf/render", json={"resume": {"name": "U8"}, "section_order": []}, headers=headers_ip_a).status_code == 429
    time.sleep(0.08)
    assert client.post("/api/pdf/render", json={"resume": {"name": "U9"}, "section_order": []}, headers=headers_ip_a).status_code == 200


def test_compile_latex_endpoints_enforce_guard_and_share_l2_cache(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("PDF_COMPILE_RATE_LIMIT_MAX", "1")
    monkeypatch.setenv("MAX_CONCURRENT_LATEX_COMPILES", "1")
    monkeypatch.setenv("LATEX_COMPILE_QUEUE_TIMEOUT_SECONDS", "0.05")

    user = AppUser(id="u_latex_1", email="u1@example.com", name="Tester", role="user", pdf_download_count=0)

    async def _fake_user():
        return user

    app.dependency_overrides[mw_auth_mod.get_current_user] = _fake_user
    app.dependency_overrides[backend_auth_mod.get_current_user] = _fake_user
    monkeypatch.setattr(latex_compiler, "compile_latex_raw", lambda _tex: BytesIO(VALID_PDF))

    client = TestClient(app)
    headers = {"X-Forwarded-For": "198.51.100.77"}
    r1 = client.post("/api/pdf/compile-latex", json={"latex_content": "\\doc1"}, headers=headers)
    assert r1.status_code == 200
    assert r1.headers["X-PDF-Cache"] == "MISS"

    # L2 disk hit succeeds even after burst limit (1) is exhausted
    pdf_route._pdf_cache._cache.clear()
    r_hit = client.post("/api/pdf/compile-latex", json={"latex_content": "\\doc1"}, headers=headers)
    assert r_hit.status_code == 200
    assert r_hit.headers["X-PDF-Cache"] == "HIT"
    assert r_hit.headers["X-PDF-Cache-Tier"] == "L2"

    # Second distinct raw latex triggers 429 rate limit
    r2 = client.post("/api/pdf/compile-latex/stream", json={"latex_content": "\\doc2"}, headers=headers)
    assert r2.status_code == 429


def test_remote_asset_cache_ttl_lru_and_cos_logo_cross_compile_cache(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    # 1. TTL expiration & bounded LRU size cap in RemoteAssetCache
    monkeypatch.setenv("PDF_ASSET_CACHE_TTL_SECONDS", "0.20")
    monkeypatch.setenv("PDF_ASSET_CACHE_MAX_BYTES", "160")
    cache = pdf_guard.RemoteAssetCache()
    payload50 = FAKE_PNG + b"x" * (50 - len(FAKE_PNG))
    k1 = cache.key_for("avatar", "https://cdn.example.com/1.png")
    k2 = cache.key_for("avatar", "https://cdn.example.com/2.png")
    k3 = cache.key_for("avatar", "https://cdn.example.com/3.png")

    cache.put(k1, ".png", payload50)
    time.sleep(0.01)
    cache.put(k2, ".png", payload50)
    time.sleep(0.01)
    cache._memory.clear()
    assert cache.get(k1) == (".png", payload50)
    time.sleep(0.01)
    cache.put(k3, ".png", payload50)
    assert cache.get(k2) is None  # k2 evicted by LRU byte cap

    time.sleep(0.22)
    assert cache.get(k1) is None  # expired by TTL

    # 2. Company & school COS logos cached across cold compiles even if LOCAL_*_DIR is not persisted
    monkeypatch.setenv("PDF_ASSET_CACHE_TTL_SECONDS", "600")
    monkeypatch.setenv("PDF_ASSET_CACHE_MAX_BYTES", str(10 * 1024 * 1024))
    empty_co = tmp_path / "empty_co"
    empty_sc = tmp_path / "empty_sc"
    empty_co.mkdir()
    empty_sc.mkdir()
    monkeypatch.setattr(company_logos, "LOCAL_LOGO_DIR", empty_co)
    monkeypatch.setattr(school_logos, "LOCAL_SCHOOL_LOGO_DIR", empty_sc)
    monkeypatch.setattr(company_logos, "_persist_logo_to_local", lambda *_a, **_k: None)
    monkeypatch.setattr(school_logos, "_persist_school_logo_to_local", lambda *_a, **_k: None)

    cos_downloads: list[str] = []

    def _fake_cos_scan():
        company_logos._cos_key_to_file = {"acme": "company_logo/acme.png"}
        company_logos._key_to_file = dict(company_logos._cos_key_to_file)
        return [{"key": "acme", "name": "acme", "url": "https://cos.example/company_logo/acme.png"}]

    def _fake_school_scan():
        school_logos._cos_key_to_file["univx"] = "school_logo/univx.png"
        return [{"key": "univx", "name": "univx", "url": "https://cos.example/school_logo/univx.png"}], []

    def _fake_download(url: str, local_path: Path, timeout: float = 15.0):
        cos_downloads.append(url)
        Path(local_path).write_bytes(FAKE_PNG)

    monkeypatch.setattr(company_logos, "_scan_cos_logos", _fake_cos_scan)
    monkeypatch.setattr(school_logos, "_scan_cos_school_logos", _fake_school_scan)
    monkeypatch.setattr(company_logos, "_download_url_to_path", _fake_download)
    monkeypatch.setattr(latex_generator, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(
        latex_generator.subprocess,
        "run",
        lambda cmd, cwd=None, **_k: (
            (Path(cwd) / "resume.pdf").write_bytes(VALID_PDF),
            SimpleNamespace(returncode=0, stdout="", stderr=""),
        )[1],
    )

    tpl_dir = Path(__file__).resolve().parents[2] / "latex-resume-template"
    resume = {
        "name": "张三",
        "internships": [{"company": "Acme", "logo": "acme"}],
        "education": [{"title": "UnivX", "logo": "univx"}],
    }

    latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, resume_data=resume, use_fmt=False)
    assert len(cos_downloads) == 2

    # Second cold compile hits RemoteAssetCache with zero COS downloads
    latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, resume_data=resume, use_fmt=False)
    assert len(cos_downloads) == 2


def test_fmt_compile_failure_falls_back_to_standard_compile(monkeypatch: pytest.MonkeyPatch):
    tpl_dir = Path(__file__).resolve().parents[2] / "latex-resume-template"
    seen: list[list[str]] = []

    def _fmt_compile_fails_run(cmd, cwd=None, **_kwargs):
        seen.append(list(cmd))
        if "-ini" in cmd:
            job = next(c.split("=", 1)[1] for c in cmd if c.startswith("-jobname="))
            (Path(cwd) / f"{job}.fmt").write_bytes(b"FAKEFMT3")
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        if "-fmt" in cmd:
            return SimpleNamespace(returncode=1, stdout="! Format mismatch", stderr="")
        (Path(cwd) / "resume.pdf").write_bytes(_minimal_type0_pdf(with_tounicode=True))
        return SimpleNamespace(returncode=0, stdout="", stderr="")

    monkeypatch.setattr(latex_generator, "resolve_xelatex_executable", lambda: "/usr/bin/xelatex")
    monkeypatch.setattr(latex_generator.subprocess, "run", _fmt_compile_fails_run)

    pdf_io = latex_generator.compile_latex_to_pdf(SAMPLE_RESUME_TEX, tpl_dir, use_fmt=True)
    assert pdf_io.getvalue().startswith(b"%PDF-")
    assert any("-fmt" in c for c in seen)
    assert any("-ini" not in c and "-fmt" not in c for c in seen)

