import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

import backend.company_logos as company_logos
from backend.latex_generator import _sanitize_resume_for_available_assets


def test_get_all_logos_always_uses_local_dir_even_in_production(tmp_path, monkeypatch):
    logo_dir = tmp_path / "logo"
    logo_dir.mkdir(parents=True)
    (logo_dir / "腾讯.png").write_bytes(b"fake-tencent")
    (logo_dir / "Meshy.png").write_bytes(b"fake-meshy")

    monkeypatch.setenv("LOG_MODE", "production")
    monkeypatch.setattr(company_logos, "LOCAL_LOGO_DIR", logo_dir)
    company_logos.clear_cache()

    logos = company_logos.get_all_logos_with_urls()

    keys = {item["key"] for item in logos}
    assert keys == {"tencent", "meshy"}
    assert all(item["url"].startswith("/api/logos/file/") for item in logos)


def test_get_logo_local_path_supports_key_stem_and_case_insensitive(tmp_path, monkeypatch):
    logo_dir = tmp_path / "logo"
    logo_dir.mkdir(parents=True)
    (logo_dir / "字节跳动.png").write_bytes(b"fake-bytedance")
    (logo_dir / "Meshy.png").write_bytes(b"fake-meshy")

    monkeypatch.setattr(company_logos, "LOCAL_LOGO_DIR", logo_dir)
    company_logos.clear_cache()

    assert company_logos.get_logo_local_path("bytedance") == (logo_dir / "字节跳动.png").resolve()
    assert company_logos.get_logo_local_path("字节跳动") == (logo_dir / "字节跳动.png").resolve()
    assert company_logos.get_logo_local_path("meshy") == (logo_dir / "Meshy.png").resolve()
    assert company_logos.get_logo_local_path("Meshy") == (logo_dir / "Meshy.png").resolve()
    assert company_logos.get_logo_local_path("../secret") is None


def test_download_logos_copies_from_local_dir_without_network(tmp_path, monkeypatch):
    logo_dir = tmp_path / "logo"
    logo_dir.mkdir(parents=True)
    (logo_dir / "腾讯.png").write_bytes(b"fake-logo")

    monkeypatch.setattr(company_logos, "LOCAL_LOGO_DIR", logo_dir)
    company_logos.clear_cache()

    out_dir = tmp_path / "out"
    logo_map = company_logos.download_logos_to_dir([{"logo": "tencent"}], str(out_dir))
    out = out_dir / "logos" / "logo_0.png"

    assert logo_map == {0: "logo_0.png"}
    assert out.exists()
    assert out.read_bytes() == b"fake-logo"


def test_sanitize_resume_removes_missing_company_logos():
    resume = {
        "internships": [
            {"logo": "tencent", "title": "腾讯"},
            {"title": "字节跳动"},
        ],
        "education": [
            {"logo": "北京大学", "title": "北京大学"},
        ],
    }

    sanitized = _sanitize_resume_for_available_assets(
        resume,
        logo_map={},
        school_logo_map={0: "school_logo_0.png"},
    )

    assert "logo" not in sanitized["internships"][0]
    assert "logoSize" not in sanitized["internships"][0]
    assert sanitized["education"][0]["logo"] == "北京大学"
