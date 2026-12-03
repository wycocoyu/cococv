"""
用户照片上传路由（纯本地非 Git 持久化目录版）
- POST /api/photos/upload                  上传用户照片到本地 data/uploads/photos/
- GET  /api/photos/list                    列出当前用户已上传照片
- GET  /api/photos/file/{account}/{name}   读取本地已上传照片
"""
from __future__ import annotations

import hashlib
import mimetypes
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from middleware.auth import get_current_user

router = APIRouter(prefix="/api", tags=["Photos"])

_REPO_ROOT = Path(__file__).resolve().parents[2]
_DEFAULT_UPLOAD_DIR = _REPO_ROOT / "data" / "uploads" / "photos"
LOCAL_PHOTO_UPLOAD_DIR = _DEFAULT_UPLOAD_DIR


def get_photo_upload_dir() -> Path:
    """Resolve user photo upload root (allows env override or monkeypatching LOCAL_PHOTO_UPLOAD_DIR)."""
    env_dir = (os.getenv("LOCAL_PHOTO_UPLOAD_DIR") or "").strip()
    if env_dir and LOCAL_PHOTO_UPLOAD_DIR == _DEFAULT_UPLOAD_DIR:
        return Path(env_dir)
    return Path(LOCAL_PHOTO_UPLOAD_DIR)


def _sanitize_account_name(account: str) -> str:
    """将账号名转换为安全的文件夹名"""
    if not account:
        return "unknown"
    lowered = account.strip().lower()
    return re.sub(r"[^a-z0-9._-]+", "_", lowered).strip("._-") or "unknown"


def _is_safe_segment(seg: str) -> bool:
    if not seg or seg in (".", ".."):
        return False
    if "/" in seg or "\\" in seg or ".." in seg or "\x00" in seg:
        return False
    return True


def _build_photo_key(safe_account: str, content: bytes, ext: str) -> tuple[str, str]:
    """内容寻址存储 key 与文件名：同一张照片（字节完全相同）恒映射到同一个文件。"""
    digest = hashlib.sha256(content).hexdigest()[:32]
    filename = f"{digest}{ext}"
    return f"users/{safe_account}/photos/{filename}", filename


def _atomic_write_bytes(target_path: Path, content: bytes) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".photo_", suffix=".tmp", dir=str(target_path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(content)
            fh.flush()
        os.replace(tmp_path, target_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


@router.get("/photos/file/{account}/{filename}")
async def get_photo_file(account: str, filename: str):
    """读取用户上传到本地目录的照片文件（严格限制在 LOCAL_PHOTO_UPLOAD_DIR 内）。"""
    if not _is_safe_segment(account) or not _is_safe_segment(filename):
        raise HTTPException(status_code=400, detail="无效的文件路径")

    base_dir = get_photo_upload_dir().resolve()
    candidate = (base_dir / account / filename).resolve()
    if not candidate.is_relative_to(base_dir) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="照片不存在")

    media_type = mimetypes.guess_type(str(candidate))[0] or "application/octet-stream"
    return FileResponse(candidate, media_type=media_type)


@router.post("/photos/upload")
async def upload_photo(
    file: UploadFile = File(...),
    current_user=Depends(get_current_user),
):
    """
    上传用户照片到本地目录（data/uploads/photos/<account>/<sha256>.<ext>）
    - 仅登录用户可用
    - 支持 png/jpg/jpeg/webp
    - 最大 2MB
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="缺少文件名")

    allowed_ext = {".png", ".jpg", ".jpeg", ".webp"}
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail=f"不支持的格式 {ext}，仅支持 {', '.join(sorted(allowed_ext))}")

    content = await file.read()
    max_size = 2 * 1024 * 1024  # 2MB
    if len(content) > max_size:
        raise HTTPException(status_code=400, detail="文件过大，最大 2MB")

    try:
        account = (
            getattr(current_user, "username", "")
            or getattr(current_user, "email", "")
            or str(getattr(current_user, "id", ""))
        )
        safe_account = _sanitize_account_name(account)
        photo_key, filename = _build_photo_key(safe_account, content, ext)
        upload_root = get_photo_upload_dir()

        def _save_sync() -> bool:
            target_path = (upload_root / safe_account / filename).resolve()
            if not target_path.is_relative_to(upload_root.resolve()):
                raise HTTPException(status_code=400, detail="无效的存储路径")
            reused_flag = target_path.is_file()
            if not reused_flag:
                _atomic_write_bytes(target_path, content)
            return reused_flag

        reused = await run_in_threadpool(_save_sync)
        url = f"/api/photos/file/{safe_account}/{filename}"

        return {
            "success": True,
            "reused": reused,
            "photo": {
                "url": url,
                "key": photo_key,
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"上传失败: {str(e)}")


@router.get("/photos/list")
async def list_photos(current_user=Depends(get_current_user)):
    """列出当前用户已上传到本地目录的照片，供前端复用选择。"""
    try:
        account = (
            getattr(current_user, "username", "")
            or getattr(current_user, "email", "")
            or str(getattr(current_user, "id", ""))
        )
        safe_account = _sanitize_account_name(account)
        upload_root = get_photo_upload_dir()
        user_dir = upload_root / safe_account

        def _list_sync() -> list[dict]:
            if not user_dir.is_dir():
                return []
            items: list[tuple[float, dict]] = []
            allowed_ext = {".png", ".jpg", ".jpeg", ".webp"}
            for p in user_dir.iterdir():
                if not p.is_file() or p.name.startswith(".") or p.suffix.lower() not in allowed_ext:
                    continue
                stat = p.stat()
                last_mod = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
                items.append(
                    (
                        stat.st_mtime,
                        {
                            "url": f"/api/photos/file/{safe_account}/{p.name}",
                            "key": f"users/{safe_account}/photos/{p.name}",
                            "lastModified": last_mod,
                        },
                    )
                )
            items.sort(key=lambda pair: pair[0], reverse=True)
            return [item for _, item in items]

        photos = await run_in_threadpool(_list_sync)
        return {"success": True, "photos": photos}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"读取照片列表失败: {str(e)}")
