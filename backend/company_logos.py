"""
公司 Logo 管理（纯本地仓库资产版）
所有公司 Logo 统一存放在仓库根目录 images/logo/ 下，零外部 COS 依赖。
"""
from __future__ import annotations

import os
import shutil
import time
import urllib.request
from pathlib import Path

# 仓库根目录下的 images/logo
_REPO_ROOT = Path(__file__).resolve().parent.parent
LOCAL_LOGO_DIR = _REPO_ROOT / "images" / "logo"
LOCAL_LOGO_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}

# ── 已知 Logo 的丰富元数据（用于关键词匹配和英文 key 映射） ──
# 若 images/logo/ 中的文件不在此表中，会自动按文件名生成基础信息
KNOWN_LOGO_META = {
    '字节跳动.png': {
        'key': 'bytedance',
        'keywords': ['字节', '跳动', 'bytedance', 'tiktok', '抖音', '飞书', '头条'],
    },
    '字节跳动（无文字）.png': {
        'key': 'bytedance-icon',
        'keywords': ['字节跳动', 'bytedance', '无文字'],
    },
    '腾讯.png': {
        'key': 'tencent',
        'keywords': ['腾讯', 'tencent', '微信', 'wechat', 'qq'],
    },
    '腾讯云.png': {
        'key': 'tencentcloud',
        'keywords': ['腾讯云', 'tencent cloud', 'tencentcloud'],
    },
    '阿里巴巴.png': {
        'key': 'alibaba',
        'keywords': ['阿里', 'alibaba', '淘宝', '天猫', '达摩院', '钉钉'],
    },
    '美团.png': {
        'key': 'meituan',
        'keywords': ['美团', 'meituan'],
    },
    '快手.png': {
        'key': 'kuaishou',
        'keywords': ['快手', 'kuaishou'],
    },
    '百度.png': {
        'key': 'baidu',
        'keywords': ['百度', 'baidu'],
    },
    '京东.png': {
        'key': 'jd',
        'keywords': ['京东', 'jd', 'jingdong'],
    },
    '华为.png': {
        'key': 'huawei',
        'keywords': ['华为', 'huawei'],
    },
    '小红书.png': {
        'key': 'xiaohongshu',
        'keywords': ['小红书', 'xiaohongshu', 'red'],
    },
    '网易.png': {
        'key': 'netease',
        'keywords': ['网易', 'netease'],
    },
    '小米.png': {
        'key': 'xiaomi',
        'keywords': ['小米', 'xiaomi', 'mi'],
    },
    '滴滴.png': {
        'key': 'didi',
        'keywords': ['滴滴', 'didi'],
    },
    '拼多多.png': {
        'key': 'pinduoduo',
        'keywords': ['拼多多', 'pinduoduo', 'pdd'],
    },
    'bilibili.png': {
        'key': 'bilibili',
        'keywords': ['bilibili', 'b站', '哔哩', '哔哩哔哩'],
    },
    '蚂蚁集团.png': {
        'key': 'antgroup',
        'keywords': ['蚂蚁集团', '蚂蚁金服', 'ant', '支付宝'],
    },
    '微软.png': {
        'key': 'microsoft',
        'keywords': ['微软', 'microsoft', 'msft'],
    },
    '谷歌.png': {
        'key': 'google',
        'keywords': ['谷歌', 'google'],
    },
    '苹果.png': {
        'key': 'apple',
        'keywords': ['苹果', 'apple'],
    },
    '深言科技.png': {
        'key': 'deeplang',
        'keywords': ['深言', 'deeplang', '深言科技'],
    },
    'Meshy.png': {
        'key': 'meshy',
        'keywords': ['meshy', 'Meshy'],
    },
    'Karis.png': {
        'key': 'karis',
        'keywords': ['karis', 'Karis'],
    },
}

# key -> 中文显示名
LOGO_KEY_TO_DISPLAY_NAME = {
    meta['key']: filename.rsplit('.', 1)[0]
    for filename, meta in KNOWN_LOGO_META.items()
}
# 中文显示名 -> 英文 key（本地用中文文件名时，API 仍返回英文 key 兼容旧简历）
DISPLAY_NAME_TO_KEY = {v: k for k, v in LOGO_KEY_TO_DISPLAY_NAME.items()}
DISPLAY_NAME_TO_KEY.setdefault('哔哩哔哩', 'bilibili')

# ── 本地扫描结果缓存 ──
_local_cache: list[dict] | None = None
_local_cache_time: float = 0
_local_cache_dir: Path | None = None
_LOCAL_CACHE_TTL = 60

# key / lower_key / stem -> 文件名 查找表
_local_key_to_file: dict[str, str] = {}
_local_lower_key_to_file: dict[str, str] = {}


def clear_cache():
    """清除本地扫描缓存，下次调用会重新扫描 images/logo/"""
    global _local_cache, _local_cache_time, _local_cache_dir, _local_key_to_file, _local_lower_key_to_file
    _local_cache = None
    _local_cache_time = 0
    _local_cache_dir = None
    _local_key_to_file = {}
    _local_lower_key_to_file = {}


def _scan_local_logos() -> list[dict] | None:
    """扫描本地 images/logo/ 目录返回 Logo 列表；目录缺失或为空返回 None。"""
    global _local_key_to_file, _local_lower_key_to_file, _local_cache, _local_cache_time, _local_cache_dir
    now = time.time()
    if (
        _local_cache is not None
        and _local_cache_dir == LOCAL_LOGO_DIR
        and (now - _local_cache_time) < _LOCAL_CACHE_TTL
    ):
        return _local_cache
    try:
        if not LOCAL_LOGO_DIR.is_dir():
            return None
        files = sorted(
            p for p in LOCAL_LOGO_DIR.iterdir()
            if p.is_file() and not p.name.startswith('.') and p.suffix.lower() in LOCAL_LOGO_EXTS
        )
        if not files:
            return None

        logos: list[dict] = []
        key_map: dict[str, str] = {}
        lower_key_map: dict[str, str] = {}
        for f in files:
            stem = f.stem
            api_key = DISPLAY_NAME_TO_KEY.get(stem, stem)
            key_map[api_key] = f.name
            key_map[f.name] = f.name
            lower_key_map[api_key.lower()] = f.name
            lower_key_map[f.name.lower()] = f.name
            if stem != api_key:
                key_map[stem] = f.name
                lower_key_map[stem.lower()] = f.name
            meta = KNOWN_LOGO_META.get(f.name) or next(
                (m for m in KNOWN_LOGO_META.values() if m.get('key') == api_key),
                {},
            )
            keywords = list(dict.fromkeys([str(k) for k in meta.get('keywords', [stem])] + [stem, str(api_key)]))
            logos.append({
                "key": str(api_key),
                "name": str(stem),
                "filename": f.name,
                "url": f"/api/logos/file/{api_key}",
                "keywords": keywords,
            })

        _local_key_to_file = key_map
        _local_lower_key_to_file = lower_key_map
        _local_cache = logos
        _local_cache_time = time.time()
        _local_cache_dir = LOCAL_LOGO_DIR
        return logos
    except Exception as e:
        print(f"[Logo] 本地扫描异常: {e}")
        return None


def get_all_logos_with_urls() -> list[dict]:
    """获取所有本地公司 Logo 列表。"""
    return _scan_local_logos() or []


def _is_safe_logo_key(key: str) -> bool:
    """Reject empty keys, path separators, parent traversal, NUL bytes, and absolute paths."""
    if not isinstance(key, str) or not key.strip():
        return False
    if "/" in key or "\\" in key or ".." in key or "\x00" in key:
        return False
    if Path(key).is_absolute():
        return False
    return True


def _resolve_within_logo_dir(candidate: Path) -> Path | None:
    try:
        base_dir = LOCAL_LOGO_DIR.resolve()
        resolved = candidate.resolve()
    except OSError:
        return None
    if not resolved.is_relative_to(base_dir):
        return None
    return resolved if resolved.is_file() else None


def get_logo_local_path(key: str) -> Path | None:
    """根据 key、显示名或文件名返回本地 Logo 文件路径（大小写不敏感兜底）。"""
    if not _is_safe_logo_key(key):
        return None
    _scan_local_logos()
    filename = _local_key_to_file.get(key) or _local_lower_key_to_file.get(key.lower())
    if filename:
        found = _resolve_within_logo_dir(LOCAL_LOGO_DIR / filename)
        if found:
            return found
    direct = _resolve_within_logo_dir(LOCAL_LOGO_DIR / key)
    if direct:
        return direct
    for ext in LOCAL_LOGO_EXTS:
        found = _resolve_within_logo_dir(LOCAL_LOGO_DIR / f"{key}{ext}")
        if found:
            return found
    return None


_MAX_REMOTE_ASSET_BYTES = 20 * 1024 * 1024


def _download_url_to_path(
    url: str,
    local_path: Path,
    timeout: float = 15.0,
    max_bytes: int = _MAX_REMOTE_ASSET_BYTES,
) -> None:
    """带超时与最大字节上限的 HTTP 下载，供合法外部 http(s) URL 资产拉取与防 SSRF 缓存使用。"""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    req = urllib.request.Request(url, headers={"User-Agent": "CocoCV/3.15.0"})
    with opener.open(req, timeout=timeout) as resp:
        data = resp.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise ValueError(f"Remote asset exceeds {max_bytes} bytes limit: {url}")
        local_path.write_bytes(data)


def download_logos_to_dir(
    internships: list,
    target_dir: str,
    prefix: str = 'logo',
    *,
    offline: bool = False,
) -> dict[int, str]:
    """
    将 internships 中用到的本地 Logo 写入目标目录（`{prefix}_{idx}.png`）。
    全本地解析 images/logo/，不再发起任何 COS 网络请求。
    """
    del offline  # 保留参数签名兼容既有调用方
    logos_dir = Path(target_dir) / 'logos'
    logo_map: dict[int, str] = {}
    scanned_local = False

    for idx, it in enumerate(internships or []):
        if not isinstance(it, dict):
            continue
        logo_key = it.get('logo')
        if not logo_key:
            continue

        logos_dir.mkdir(parents=True, exist_ok=True)
        local_filename = f'{prefix}_{idx}.png'
        local_path = logos_dir / local_filename

        if not scanned_local:
            _scan_local_logos()
            scanned_local = True

        src = get_logo_local_path(logo_key)
        if src and src.is_file():
            try:
                shutil.copy2(src, local_path)
                logo_map[idx] = local_filename
                continue
            except Exception as e:
                print(f"[Logo] 本地复制失败 ({logo_key}): {e}")

        print(f"[Logo] 本地未找到 Logo key: {logo_key}")

    return logo_map
