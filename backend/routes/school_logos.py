"""
学校 Logo 路由（纯本地存储版）
- GET    /api/school-logos
- GET    /api/school-logos/file/{key}
- POST   /api/school-logos/upload
- DELETE /api/school-logos
"""
from __future__ import annotations

import mimetypes
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from starlette.concurrency import run_in_threadpool

from middleware.auth import AppUser, require_admin_only

router = APIRouter(prefix="/api", tags=["SchoolLogos"])

_ALLOWED_GROUPS = {"985", "211", "香港", "双非"}


def _import_school_logos():
    try:
        import backend.school_logos as m
    except ModuleNotFoundError:
        import school_logos as m
    return m


def _atomic_write_bytes(target_path: Path, content: bytes) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".school_logo_", suffix=".tmp", dir=str(target_path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(content)
            fh.flush()
        os.replace(tmp_path, target_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


@router.get("/school-logos/file/{key}")
async def get_school_logo_file(key: str):
    if ".." in key or "/" in key or "\\" in key:
        raise HTTPException(status_code=400, detail="无效的 key")
    m = _import_school_logos()
    path = await run_in_threadpool(m.get_school_logo_local_path, key)
    if path is None:
        raise HTTPException(status_code=404, detail="School logo 不存在")
    media_type = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    return FileResponse(path, media_type=media_type)


@router.get("/school-logos")
async def get_school_logos():
    try:
        m = _import_school_logos()
        logos = await run_in_threadpool(m.get_all_school_logos_with_urls)
        groups = await run_in_threadpool(m.get_grouped_school_logos_with_urls)
        return JSONResponse(status_code=200, content={"logos": logos, "groups": groups})
    except Exception as e:
        return JSONResponse(
            status_code=200,
            content={
                "logos": [],
                "groups": [],
                "error_code": "SCHOOL_LOGO_LIST_FAILED",
                "error": str(e),
                "error_message": str(e),
            },
        )


@router.post("/school-logos/upload")
async def upload_school_logo(
    file: UploadFile = File(...),
    group: str = Form(...),
    current_user: AppUser = Depends(require_admin_only),
):
    del current_user
    if not file.filename:
        raise HTTPException(status_code=400, detail="缺少文件名")
    safe_filename = Path(file.filename).name
    if not safe_filename or safe_filename in (".", ".."):
        raise HTTPException(status_code=400, detail="文件名无效")

    if group not in _ALLOWED_GROUPS:
        raise HTTPException(status_code=400, detail="分组无效")

    allowed_ext = {".png", ".jpg", ".jpeg", ".webp", ".svg"}
    ext = os.path.splitext(safe_filename)[1].lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail=f"不支持的格式 {ext}，仅支持 {', '.join(sorted(allowed_ext))}")

    content = await file.read()
    max_size = 2 * 1024 * 1024
    if len(content) > max_size:
        raise HTTPException(status_code=400, detail="文件过大，最大 2MB")

    try:
        m = _import_school_logos()

        def _save_sync():
            local_dir = Path(m.LOCAL_SCHOOL_LOGO_DIR) / group
            _atomic_write_bytes(local_dir / safe_filename, content)
            m.clear_cache()

        await run_in_threadpool(_save_sync)

        name = os.path.splitext(safe_filename)[0]
        return {
            "success": True,
            "logo": {
                "key": name,
                "name": name,
                "group": group,
                "filename": safe_filename,
                "url": f"/api/school-logos/file/{name}",
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"上传失败: {str(e)}")


@router.delete("/school-logos")
async def delete_school_logo(
    filename: str,
    group: str,
    current_user: AppUser = Depends(require_admin_only),
):
    """删除本地学校 Logo（支持传入文件名或校名 key），并清列表缓存。仅管理员。"""
    del current_user
    safe = Path(filename).name
    if not safe or safe in (".", "..") or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="文件名无效")
    if group not in _ALLOWED_GROUPS:
        raise HTTPException(status_code=400, detail="分组无效")

    m = _import_school_logos()
    try:
        def _delete_sync() -> bool:
            group_dir = (Path(m.LOCAL_SCHOOL_LOGO_DIR) / group).resolve()
            if not group_dir.is_dir():
                return False
            direct = (group_dir / safe).resolve()
            if direct.is_relative_to(group_dir) and direct.is_file():
                direct.unlink()
                m.clear_cache()
                return True
            stem = os.path.splitext(safe)[0]
            for candidate in group_dir.iterdir():
                if candidate.is_file() and candidate.stem == stem:
                    candidate.unlink()
                    m.clear_cache()
                    return True
            return False

        deleted = await run_in_threadpool(_delete_sync)
        if not deleted:
            raise HTTPException(status_code=404, detail="校徽不存在")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"删除失败: {str(e)}")
