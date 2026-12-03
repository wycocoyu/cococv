"""
学校 Logo 管理（纯本地仓库资产版）
所有校徽统一存放在仓库根目录 images/school_logo/ 下，按目录分组：985 / 211 / 香港 / 双非。
"""
from __future__ import annotations

from pathlib import Path
import re
import shutil
import time

_REPO_ROOT = Path(__file__).resolve().parent.parent
LOCAL_SCHOOL_LOGO_DIR = _REPO_ROOT / "images" / "school_logo"
LOCAL_SCHOOL_LOGO_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}
LATEX_SUPPORTED_EXTS = {".png", ".jpg", ".jpeg", ".pdf"}
DEFAULT_GROUP_NAME = "未分组"
GROUP_ORDER = ["985", "211", "香港", "双非", DEFAULT_GROUP_NAME]

_local_cache: list[dict] | None = None
_local_group_cache: list[dict] | None = None
_local_cache_time: float = 0
_local_cache_dir: Path | None = None
_LOCAL_CACHE_TTL = 60
_local_key_to_file: dict[str, str] = {}
_local_lower_key_to_file: dict[str, str] = {}


def _normalize_keyword(name: str) -> str:
    s = (name or "").strip()
    s = re.sub(r"\s+", "", s)
    s = re.sub(r"[（）()【】\[\]·\-—_/]", "", s)
    return s.lower()


def _build_keywords(name: str) -> list[str]:
    base = name.strip()
    aliases = {
        base,
        base.replace("大学", ""),
        base.replace("学院", ""),
        base.replace("大学", "").replace("学院", ""),
        base.replace("（", "(").replace("）", ")"),
    }
    cleaned = {_normalize_keyword(a) for a in aliases if a and _normalize_keyword(a)}
    out = [base]
    out.extend(sorted(cleaned))
    return out


def _group_sort_key(name: str) -> tuple[int, str]:
    try:
        idx = GROUP_ORDER.index(name)
    except ValueError:
        idx = len(GROUP_ORDER)
    return (idx, name)


def _build_group_payload(grouped: dict[str, list[dict]]) -> list[dict]:
    result: list[dict] = []
    for group_name in sorted(grouped.keys(), key=_group_sort_key):
        result.append(
            {
                "key": group_name,
                "name": group_name,
                "logos": sorted(grouped[group_name], key=lambda item: item["name"]),
            }
        )
    return result


def clear_cache():
    global _local_cache, _local_group_cache, _local_cache_time, _local_cache_dir, _local_key_to_file, _local_lower_key_to_file
    _local_cache = None
    _local_group_cache = None
    _local_cache_time = 0
    _local_cache_dir = None
    _local_key_to_file = {}
    _local_lower_key_to_file = {}


def _scan_local_school_logos() -> tuple[list[dict], list[dict]] | tuple[None, None]:
    global _local_key_to_file, _local_lower_key_to_file, _local_cache, _local_group_cache, _local_cache_time, _local_cache_dir
    now = time.time()
    if (
        _local_cache is not None
        and _local_group_cache is not None
        and _local_cache_dir == LOCAL_SCHOOL_LOGO_DIR
        and (now - _local_cache_time) < _LOCAL_CACHE_TTL
    ):
        return _local_cache, _local_group_cache
    if not LOCAL_SCHOOL_LOGO_DIR.is_dir():
        return None, None

    files = sorted(
        p for p in LOCAL_SCHOOL_LOGO_DIR.rglob("*")
        if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in LOCAL_SCHOOL_LOGO_EXTS
    )
    if not files:
        return None, None

    logos: list[dict] = []
    grouped: dict[str, list[dict]] = {}
    key_map: dict[str, str] = {}
    lower_key_map: dict[str, str] = {}

    for f in files:
        name = f.stem.strip()
        if not name:
            continue
        try:
            rel_path = f.relative_to(LOCAL_SCHOOL_LOGO_DIR)
            rel_parent = rel_path.parent
        except ValueError:
            rel_path = Path(f.name)
            rel_parent = Path(".")
        group_name = rel_parent.parts[0] if rel_parent.parts else DEFAULT_GROUP_NAME
        rel_str = str(rel_path)
        logo = {
            "key": name,
            "name": name,
            "group": group_name,
            "filename": f.name,
            "rel_path": rel_str,
            "url": f"/api/school-logos/file/{name}",
            "keywords": _build_keywords(name),
        }
        logos.append(logo)
        grouped.setdefault(group_name, []).append(logo)
        key_map[name] = rel_str
        key_map[f.name] = rel_str
        lower_key_map[name.lower()] = rel_str
        lower_key_map[f.name.lower()] = rel_str

    _local_key_to_file = key_map
    _local_lower_key_to_file = lower_key_map
    result_logos = sorted(logos, key=lambda item: item["name"])
    result_groups = _build_group_payload(grouped)
    _local_cache = result_logos
    _local_group_cache = result_groups
    _local_cache_time = time.time()
    _local_cache_dir = LOCAL_SCHOOL_LOGO_DIR
    return result_logos, result_groups


def get_all_school_logos_with_urls() -> list[dict]:
    local_logos, _ = _scan_local_school_logos()
    return local_logos or []


def get_grouped_school_logos_with_urls() -> list[dict]:
    local_logos, local_groups = _scan_local_school_logos()
    if local_logos:
        return local_groups or []
    return []


def _is_safe_school_logo_key(key: str) -> bool:
    if not isinstance(key, str) or not key.strip():
        return False
    if "/" in key or "\\" in key or ".." in key or "\x00" in key:
        return False
    if Path(key).is_absolute():
        return False
    return True


def _resolve_within_school_logo_dir(candidate: Path) -> Path | None:
    try:
        base_dir = LOCAL_SCHOOL_LOGO_DIR.resolve()
        resolved = candidate.resolve()
    except OSError:
        return None
    if not resolved.is_relative_to(base_dir):
        return None
    return resolved if resolved.is_file() else None


def get_school_logo_local_path(key: str) -> Path | None:
    if not _is_safe_school_logo_key(key):
        return None
    local_logos, _ = _scan_local_school_logos()
    if not local_logos:
        return None
    filename = _local_key_to_file.get(key) or _local_lower_key_to_file.get(key.lower())
    if filename:
        found = _resolve_within_school_logo_dir(LOCAL_SCHOOL_LOGO_DIR / filename)
        if found:
            return found
    for p in LOCAL_SCHOOL_LOGO_DIR.rglob("*"):
        if p.is_file() and (p.stem == key or p.stem.lower() == key.lower()) and p.suffix.lower() in LOCAL_SCHOOL_LOGO_EXTS:
            found = _resolve_within_school_logo_dir(p)
            if found:
                return found
    return None


def is_school_logo_latex_supported(key: str, *, offline: bool = False) -> bool:
    del offline  # 纯本地资产解析，保留参数签名兼容既有调用方
    path = get_school_logo_local_path(key)
    return bool(path and path.is_file() and path.suffix.lower() in LATEX_SUPPORTED_EXTS)


def download_school_logos_to_dir(
    education_list: list,
    target_dir: str,
    *,
    offline: bool = False,
) -> dict[int, str]:
    del offline  # 纯本地资产解析，保留参数签名兼容既有调用方
    logos_dir = Path(target_dir) / "logos"
    logo_map: dict[int, str] = {}
    scanned_local = False

    for idx, edu in enumerate(education_list or []):
        if not isinstance(edu, dict):
            continue
        logo_key = edu.get("logo")
        if not logo_key:
            continue

        logos_dir.mkdir(parents=True, exist_ok=True)
        if not scanned_local:
            _scan_local_school_logos()
            scanned_local = True

        src = get_school_logo_local_path(logo_key)
        if src and src.is_file():
            local_filename = f"school_logo_{idx}{src.suffix.lower() or '.png'}"
            local_path = logos_dir / local_filename
            try:
                shutil.copy2(src, local_path)
                logo_map[idx] = local_filename
            except Exception as e:
                print(f"[SchoolLogo] 复制失败 ({logo_key}): {e}")

    return logo_map
