"""Tests for Issue #115: repo-tracked logo pack, manifest, local image optimizer, CLI/Skill assets, and HTML/LaTeX local embedding."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

from backend.asset_pack import build_assets_manifest, load_assets_manifest, search_assets
from backend.html_generator import generate_html_resume
from backend.image_optimizer import optimize_local_image

REPO_ROOT = Path(__file__).resolve().parents[2]
STANDALONE_SCRIPT = REPO_ROOT / "skills" / "resume-agent" / "scripts" / "cococv_local.py"


def test_repo_manifest_matches_disk_assets() -> None:
    manifest_file = REPO_ROOT / "images" / "manifest.json"
    assert manifest_file.is_file()
    committed = json.loads(manifest_file.read_text(encoding="utf-8"))
    built = build_assets_manifest(REPO_ROOT)

    assert committed == built
    assert load_assets_manifest(REPO_ROOT) == committed
    assert committed["counts"]["companies"] == 28
    assert committed["counts"]["schools"] == 31

    for entry in [*committed["companies"], *committed["schools"]]:
        assert (REPO_ROOT / entry["path"]).is_file(), f"Missing manifest path: {entry['path']}"

    meshy = search_assets(kind="company", query="meshy", repo_root=REPO_ROOT)
    assert len(meshy["companies"]) == 1
    assert meshy["companies"][0]["key"] == "meshy"

    pku = search_assets(kind="school", query="北京大学", repo_root=REPO_ROOT)
    assert len(pku["schools"]) == 1
    assert pku["schools"][0]["group"] == "985"


def test_image_optimizer_photo_crop_webp_and_exif_strip(tmp_path: Path) -> None:
    src = tmp_path / "portrait.webp"
    # Wide RGBA WebP with EXIF tag
    img = Image.new("RGBA", (1200, 800), (20, 80, 180, 200))
    exif = Image.Exif()
    exif[271] = "TestCamera"
    img.save(src, format="WEBP", exif=exif.tobytes())

    out = tmp_path / "portrait.jpg"
    res = optimize_local_image(
        src,
        out,
        kind="photo",
        aspect="3:4",
        max_dim=480,
        emit_data_uri=True,
    )
    assert res["ok"] is True
    assert res["format"] == "jpeg"
    assert res["width"] == 360
    assert res["height"] == 480
    assert res["data_uri"].startswith("data:image/jpeg;base64,")
    assert out.is_file()

    with Image.open(out) as parsed:
        assert parsed.format == "JPEG"
        assert parsed.size == (360, 480)
        assert not parsed.getexif()


def test_image_optimizer_logo_alpha_trim_and_png_preservation(tmp_path: Path) -> None:
    src = tmp_path / "padded_logo.png"
    canvas = Image.new("RGBA", (400, 400), (0, 0, 0, 0))
    inner = Image.new("RGBA", (100, 50), (10, 120, 240, 255))
    canvas.paste(inner, (150, 175))
    canvas.save(src, format="PNG")

    out = tmp_path / "trimmed_logo.png"
    res = optimize_local_image(src, out, kind="logo", max_dim=128)
    assert res["ok"] is True
    assert res["format"] == "png"
    assert res["width"] == 100
    assert res["height"] == 50
    with Image.open(out) as parsed:
        assert parsed.mode == "RGBA"
        assert parsed.size == (100, 50)


def test_cli_assets_list_and_optimize(tmp_path: Path) -> None:
    list_proc = subprocess.run(
        [sys.executable, "-m", "backend.cli", "assets", "list", "--kind", "company", "--query", "tencent", "--json"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert list_proc.returncode == 0, list_proc.stderr
    list_payload = json.loads(list_proc.stdout)
    assert list_payload["ok"] is True
    assert any(item["key"] == "tencent" for item in list_payload["companies"])

    src = tmp_path / "raw_logo.png"
    Image.new("RGBA", (300, 300), (30, 140, 220, 255)).save(src, format="PNG")
    out = tmp_path / "opt_logo.png"

    opt_proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "backend.cli",
            "assets",
            "optimize",
            str(src),
            "-o",
            str(out),
            "--kind",
            "logo",
            "--max-dim",
            "128",
            "--json",
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert opt_proc.returncode == 0, opt_proc.stderr
    opt_payload = json.loads(opt_proc.stdout)
    assert opt_payload["ok"] is True
    assert opt_payload["width"] == 128
    assert opt_payload["height"] == 128
    assert out.is_file()


def test_standalone_skill_assets_list_and_optimize(tmp_path: Path) -> None:
    assert STANDALONE_SCRIPT.is_file()
    list_proc = subprocess.run(
        [sys.executable, str(STANDALONE_SCRIPT), "assets", "list", "--kind", "school", "--query", "清华大学", "--json"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert list_proc.returncode == 0, list_proc.stderr
    list_payload = json.loads(list_proc.stdout)
    assert list_payload["ok"] is True
    assert any(item["name"] == "清华大学" for item in list_payload["schools"])

    src = tmp_path / "avatar.png"
    Image.new("RGB", (600, 600), (80, 100, 120)).save(src, format="PNG")
    out = tmp_path / "avatar.jpg"

    opt_proc = subprocess.run(
        [
            sys.executable,
            str(STANDALONE_SCRIPT),
            "assets",
            "optimize",
            str(src),
            "-o",
            str(out),
            "--kind",
            "photo",
            "--aspect",
            "3:4",
            "--max-dim",
            "300",
            "--json",
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert opt_proc.returncode == 0, opt_proc.stderr
    opt_payload = json.loads(opt_proc.stdout)
    assert opt_payload["ok"] is True
    assert opt_payload["format"] == "jpeg"
    assert out.is_file()


def test_html_generator_inlines_builtin_logos_and_gates_local_paths(tmp_path: Path) -> None:
    local_photo = tmp_path / "me.png"
    Image.new("RGB", (64, 64), (200, 40, 40)).save(local_photo, format="PNG")

    resume = {
        "basic": {
            "name": "张三",
            "title": "后端工程师",
            "email": "a@example.com",
            "phone": "13800138000",
            "location": "北京",
            "photo": str(local_photo),
        },
        "education": [
            {
                "id": "edu1",
                "school": "北京大学",
                "major": "计算机",
                "degree": "本科",
                "startDate": "2020.09",
                "endDate": "2024.06",
                "schoolLogo": "北京大学",
            }
        ],
        "experience": [
            {
                "id": "exp1",
                "company": "腾讯",
                "position": "研发实习生",
                "date": "2023.06 - 2023.09",
                "companyLogo": "tencent",
                "details": "<p>负责核心网关</p>",
            }
        ],
    }

    # Untrusted/web default: allow_local_paths=False must NOT inline local filesystem photo
    html_web = generate_html_resume(resume, template="asu-tech", allow_local_paths=False)
    assert '<div class="photo-slot">' not in html_web
    # Built-in repo logos are still safely inlined
    assert html_web.count('class="item-logo" src="data:image/') == 2

    # Trusted CLI mode: allow_local_paths=True inlines local photo as data URI
    html_cli = generate_html_resume(resume, template="asu-tech", allow_local_paths=True)
    assert '<div class="photo-slot"><img src="data:image/png;base64,' in html_cli
    assert html_cli.count('class="item-logo" src="data:image/') == 2


def test_cli_resolve_photo_transcodes_real_webp_file_and_data_uri(tmp_path: Path) -> None:
    import base64
    from backend.cli.render_cmd import _resolve_cli_photo

    webp_file = tmp_path / "avatar.webp"
    Image.new("RGBA", (64, 64), (10, 120, 200, 220)).save(webp_file, format="WEBP")
    dummy_resume = tmp_path / "resume.json"
    dummy_resume.write_text("{}", encoding="utf-8")

    warnings_file: list[str] = []
    marker1, payload1 = _resolve_cli_photo(str(webp_file), input_file=dummy_resume, warnings=warnings_file)
    assert marker1 == "__cli_local_photo__"
    assert payload1 is not None and payload1[0] == ".png"
    assert payload1[1].startswith(b"\x89PNG\r\n\x1a\n")
    assert warnings_file == []

    b64_webp = base64.b64encode(webp_file.read_bytes()).decode("ascii")
    warnings_uri: list[str] = []
    marker2, payload2 = _resolve_cli_photo(
        f"data:image/webp;base64,{b64_webp}",
        input_file=dummy_resume,
        warnings=warnings_uri,
    )
    assert marker2 == "__cli_local_photo__"
    assert payload2 is not None and payload2[0] == ".png"
    assert payload2[1].startswith(b"\x89PNG\r\n\x1a\n")
    assert warnings_uri == []
