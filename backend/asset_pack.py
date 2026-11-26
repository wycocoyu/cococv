"""Unified repository-tracked logo asset pack manifest & discovery helpers."""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any, Literal

from backend import company_logos, school_logos

_REPO_ROOT = Path(__file__).resolve().parent.parent


def _resolve_repo_root(repo_root: Path | None = None) -> Path:
    return (repo_root or _REPO_ROOT).resolve()


def build_assets_manifest(repo_root: Path | None = None) -> dict[str, Any]:
    """Scan local company and school logos and build a deterministic manifest dict."""
    root = _resolve_repo_root(repo_root)
    logo_dir = root / "images" / "logo"
    school_dir = root / "images" / "school_logo"

    orig_logo_dir = company_logos.LOCAL_LOGO_DIR
    orig_school_dir = school_logos.LOCAL_SCHOOL_LOGO_DIR
    try:
        company_logos.LOCAL_LOGO_DIR = logo_dir
        school_logos.LOCAL_SCHOOL_LOGO_DIR = school_dir
        company_logos.clear_cache()
        school_logos.clear_cache()

        raw_companies = company_logos.get_all_logos_with_urls()
        raw_schools = school_logos.get_all_school_logos_with_urls()
        raw_groups = school_logos.get_grouped_school_logos_with_urls()
    finally:
        company_logos.LOCAL_LOGO_DIR = orig_logo_dir
        school_logos.LOCAL_SCHOOL_LOGO_DIR = orig_school_dir
        company_logos.clear_cache()
        school_logos.clear_cache()

    companies = [
        {
            "key": item["key"],
            "name": item["name"],
            "filename": item.get("filename") or f"{item['name']}.png",
            "path": f"images/logo/{item.get('filename') or item['name'] + '.png'}",
            "keywords": list(item.get("keywords") or [item["name"], item["key"]]),
        }
        for item in sorted(raw_companies, key=lambda x: (str(x["key"]).lower(), str(x["name"])))
    ]

    schools = [
        {
            "key": item["key"],
            "name": item["name"],
            "group": item.get("group") or school_logos.DEFAULT_GROUP_NAME,
            "filename": item.get("filename") or f"{item['name']}.png",
            "path": f"images/school_logo/{item.get('rel_path') or item['name'] + '.png'}",
            "keywords": list(item.get("keywords") or [item["name"]]),
        }
        for item in sorted(raw_schools, key=lambda x: (str(x.get("group", "")), str(x["name"])))
    ]

    school_groups = [
        {
            "name": grp["name"],
            "count": len(grp.get("logos") or []),
        }
        for grp in raw_groups
    ]

    return {
        "schema_version": 1,
        "directories": {
            "company_logos": "images/logo",
            "school_logos": "images/school_logo",
        },
        "counts": {
            "companies": len(companies),
            "schools": len(schools),
        },
        "school_groups": school_groups,
        "companies": companies,
        "schools": schools,
    }


def write_assets_manifest(repo_root: Path | None = None) -> Path:
    """Atomically write ``images/manifest.json`` from the local asset pack."""
    root = _resolve_repo_root(repo_root)
    manifest_path = root / "images" / "manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    payload = build_assets_manifest(root)
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

    fd, tmp_name = tempfile.mkstemp(prefix=".manifest_", suffix=".tmp", dir=str(manifest_path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
            fh.flush()
        os.replace(tmp_path, manifest_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise
    return manifest_path


def load_assets_manifest(repo_root: Path | None = None) -> dict[str, Any]:
    """Load ``images/manifest.json`` when present, else build dynamically."""
    root = _resolve_repo_root(repo_root)
    manifest_path = root / "images" / "manifest.json"
    if manifest_path.is_file():
        try:
            data = json.loads(manifest_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and "companies" in data and "schools" in data:
                return data
        except Exception:
            pass
    return build_assets_manifest(root)


def _matches_query(entry: dict[str, Any], q_lower: str) -> bool:
    if not q_lower:
        return True
    haystacks = [
        str(entry.get("key") or ""),
        str(entry.get("name") or ""),
        str(entry.get("group") or ""),
        *(str(k) for k in (entry.get("keywords") or [])),
    ]
    return any(q_lower in item.lower() for item in haystacks)


def search_assets(
    *,
    kind: Literal["all", "company", "school"] = "all",
    query: str = "",
    repo_root: Path | None = None,
) -> dict[str, Any]:
    """Search company and school logo entries for CLI and Skill discovery."""
    manifest = load_assets_manifest(repo_root)
    q_lower = (query or "").strip().lower()

    companies = manifest.get("companies") or [] if kind in ("all", "company") else []
    schools = manifest.get("schools") or [] if kind in ("all", "school") else []

    if q_lower:
        companies = [c for c in companies if _matches_query(c, q_lower)]
        schools = [s for s in schools if _matches_query(s, q_lower)]

    return {
        "schema_version": manifest.get("schema_version", 1),
        "directories": manifest.get("directories") or {
            "company_logos": "images/logo",
            "school_logos": "images/school_logo",
        },
        "kind": kind,
        "query": query or "",
        "companies": companies,
        "schools": schools,
        "counts": {
            "companies": len(companies),
            "schools": len(schools),
        },
    }
