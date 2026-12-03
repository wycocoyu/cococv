from pathlib import Path

import pytest

from backend import company_logos, latex_generator, school_logos


FAKE_PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRfake-png-payload"


@pytest.fixture(autouse=True)
def _reset_caches():
    company_logos.clear_cache()
    school_logos.clear_cache()
    latex_generator.clear_user_photo_cache()
    try:
        yield
    finally:
        company_logos.clear_cache()
        school_logos.clear_cache()
        latex_generator.clear_user_photo_cache()


def test_company_logo_local_first_even_in_production_mode(tmp_path, monkeypatch):
    local_dir = tmp_path / "logo"
    local_dir.mkdir(parents=True)
    (local_dir / "字节跳动.png").write_bytes(FAKE_PNG)

    monkeypatch.setattr(company_logos, "LOCAL_LOGO_DIR", local_dir)
    monkeypatch.setenv("LOG_MODE", "production")

    def fail_network(*_args, **_kwargs):
        raise AssertionError("HTTP download should not happen for local logo")

    monkeypatch.setattr(company_logos, "_download_url_to_path", fail_network)

    out_dir = tmp_path / "compile_out"
    logo_map = company_logos.download_logos_to_dir(
        [{"company": "ByteDance", "logo": "bytedance"}],
        str(out_dir),
    )

    assert logo_map == {0: "logo_0.png"}
    assert (out_dir / "logos" / "logo_0.png").read_bytes() == FAKE_PNG


def test_school_logo_local_only_resolution_zero_network(tmp_path, monkeypatch):
    local_dir = tmp_path / "school_logo"
    (local_dir / "985").mkdir(parents=True)
    (local_dir / "985" / "tsinghua.png").write_bytes(FAKE_PNG)

    monkeypatch.setattr(school_logos, "LOCAL_SCHOOL_LOGO_DIR", local_dir)
    monkeypatch.setenv("LOG_MODE", "production")

    assert school_logos.is_school_logo_latex_supported("tsinghua") is True
    assert school_logos.is_school_logo_latex_supported("nonexistent_univ") is False

    out_local = tmp_path / "edu_local"
    map_local = school_logos.download_school_logos_to_dir(
        [{"logo": "tsinghua"}, {"logo": "nonexistent_univ"}],
        str(out_local),
    )
    assert map_local == {0: "school_logo_0.png"}
    assert (out_local / "logos" / "school_logo_0.png").read_bytes() == FAKE_PNG


def test_user_photo_ttl_cache_and_security_guards(tmp_path, monkeypatch):
    download_calls = 0

    def fake_download(url, local_path, timeout=15.0):
        nonlocal download_calls
        download_calls += 1
        Path(local_path).write_bytes(FAKE_PNG)

    monkeypatch.setattr(company_logos, "_download_url_to_path", fake_download)

    # Security and offline guards
    assert latex_generator._download_user_photo_to_dir("https://cdn.example.com/a.png", str(tmp_path / "s0"), offline=True) is None
    assert latex_generator._download_user_photo_to_dir("/etc/passwd", str(tmp_path / "s1")) is None
    assert latex_generator._download_user_photo_to_dir("file:///etc/passwd", str(tmp_path / "s2")) is None
    assert latex_generator._download_user_photo_to_dir("", str(tmp_path / "s3")) is None
    assert download_calls == 0

    url = "https://cdn.example.com/avatar.png"
    assert latex_generator._download_user_photo_to_dir(url, str(tmp_path / "c1")) == "photo.png"
    assert latex_generator._download_user_photo_to_dir(url, str(tmp_path / "c2")) == "photo.png"
    assert (tmp_path / "c2" / "logos" / "photo.png").read_bytes() == FAKE_PNG
    assert download_calls == 1

    # Expire TTL and verify re-fetch
    fetched_at, ext, raw = latex_generator._USER_PHOTO_CACHE[url]
    latex_generator._USER_PHOTO_CACHE[url] = (
        fetched_at - latex_generator._USER_PHOTO_CACHE_TTL - 10.0,
        ext,
        raw,
    )
    assert latex_generator._download_user_photo_to_dir(url, str(tmp_path / "c3")) == "photo.png"
    assert download_calls == 2
