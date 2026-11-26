"""
公司 Logo 路由（纯本地存储版）
- GET    /api/logos             获取所有可用的 Logo 列表
- GET    /api/logos/file/{key}  获取本地 Logo 图片
- POST   /api/logos/upload      上传自定义 Logo 到本地 images/logo
- DELETE /api/logos             从本地 images/logo 删除 Logo
"""
import asyncio
import logging
import mimetypes
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from starlette.concurrency import run_in_threadpool

from middleware.auth import AppUser, require_admin_only

router = APIRouter(prefix="/api", tags=["Logos"])
logger = logging.getLogger(__name__)


def _import_logos():
    """兼容两种导入方式"""
    try:
        import backend.company_logos as m
    except ModuleNotFoundError:
        import company_logos as m
    return m


def _atomic_write_bytes(target_path: Path, content: bytes) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".logo_", suffix=".tmp", dir=str(target_path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(content)
            fh.flush()
        os.replace(tmp_path, target_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


@router.get("/logos/file/{key}")
async def get_logo_file(key: str):
    """提供本地 images/logo 目录下的 Logo 图片（支持中文文件名，key 可为英文或中文）"""
    m = _import_logos()
    if ".." in key or "/" in key or "\\" in key:
        raise HTTPException(status_code=400, detail="无效的 key")
    path = await run_in_threadpool(m.get_logo_local_path, key)
    if path is None:
        raise HTTPException(status_code=404, detail="Logo 不存在")
    media_type = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    return FileResponse(path, media_type=media_type)


@router.get("/logos")
async def get_logos():
    """获取所有可用的本地公司 Logo 列表。异常时始终返回 200 + 空列表，避免 500。"""
    try:
        m = _import_logos()
        logos = await asyncio.to_thread(m.get_all_logos_with_urls)
        return JSONResponse(status_code=200, content={"logos": logos})
    except Exception as e:
        module_file = ""
        logo_dir = ""
        try:
            m = _import_logos()
            module_file = str(getattr(m, "__file__", ""))
            logo_dir = str(getattr(m, "LOCAL_LOGO_DIR", ""))
        except Exception:
            pass
        logger.exception(
            "[Logo] get_logos failed: err=%s module_file=%s logo_dir=%s",
            e,
            module_file,
            logo_dir,
        )
        return JSONResponse(
            status_code=200,
            content={
                "logos": [],
                "error_code": "LOGO_LIST_FAILED",
                "error": str(e),
                "error_message": str(e),
            },
        )


@router.post("/logos/upload")
async def upload_logo(
    file: UploadFile = File(...),
    current_user: AppUser = Depends(require_admin_only),
):
    """
    上传自定义 Logo 到本地 images/logo/
    - 支持 png/jpg/jpeg/webp/svg 格式
    - 文件名作为 Logo 名称（去掉后缀）
    - 上传成功后清除缓存，下次 GET /api/logos 会包含新 Logo
    """
    del current_user
    if not file.filename:
        raise HTTPException(status_code=400, detail="缺少文件名")
    safe_filename = Path(file.filename).name
    if not safe_filename or safe_filename in (".", ".."):
        raise HTTPException(status_code=400, detail="文件名无效")

    allowed_ext = {".png", ".jpg", ".jpeg", ".webp", ".svg"}
    ext = os.path.splitext(safe_filename)[1].lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail=f"不支持的格式 {ext}，仅支持 {', '.join(sorted(allowed_ext))}")

    content = await file.read()
    max_size = 2 * 1024 * 1024  # 2MB
    if len(content) > max_size:
        raise HTTPException(status_code=400, detail="文件过大，最大 2MB")

    try:
        m = _import_logos()
        stem = os.path.splitext(safe_filename)[0]
        api_key = m.DISPLAY_NAME_TO_KEY.get(stem, stem)

        def _save_sync():
            local_dir = Path(m.LOCAL_LOGO_DIR)
            target_path = local_dir / safe_filename
            _atomic_write_bytes(target_path, content)
            m.clear_cache()

        await run_in_threadpool(_save_sync)

        return {
            "success": True,
            "logo": {
                "key": api_key,
                "name": stem,
                "filename": safe_filename,
                "url": f"/api/logos/file/{api_key}",
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"上传失败: {str(e)}")


@router.delete("/logos")
async def delete_logo(
    filename: str,
    current_user: AppUser = Depends(require_admin_only),
):
    """删除本地公司 Logo（支持传入文件名或 key），并清列表缓存。仅管理员。"""
    del current_user
    safe = Path(filename).name
    if not safe or safe in (".", "..") or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="文件名无效")

    m = _import_logos()
    try:
        def _delete_sync() -> bool:
            local_dir = Path(m.LOCAL_LOGO_DIR).resolve()
            direct = (local_dir / safe).resolve()
            if direct.is_relative_to(local_dir) and direct.is_file():
                direct.unlink()
                m.clear_cache()
                return True
            matched = m.get_logo_local_path(safe)
            if matched is not None and matched.is_file():
                matched.unlink()
                m.clear_cache()
                return True
            return False

        deleted = await run_in_threadpool(_delete_sync)
        if not deleted:
            raise HTTPException(status_code=404, detail="Logo 不存在")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"删除失败: {str(e)}")
