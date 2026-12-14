"""
分享简历的 API 路由
提供生成分享链接和查看分享简历的功能
"""
from collections.abc import MutableMapping
from datetime import datetime, timedelta
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import tempfile
import threading
from typing import Any, Dict, Iterator, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from loguru import logger
from pydantic import BaseModel, Field

try:
    from backend.api_docs import is_production_env
except ImportError:
    from api_docs import is_production_env

try:
    from middleware.auth import AppUser, get_current_user_optional
except ImportError:
    from backend.middleware.auth import AppUser, get_current_user_optional

try:
    from backend.services import pdf_guard
    from backend.routes.pdf import (
        _compile_pdf_bytes,
        _get_latex_template_fingerprint,
        _pdf_cache,
        _prepare_latex_content,
        _resolve_template_dir,
    )
    from backend.resume_converter import convert_to_backend_format
except ImportError:
    from services import pdf_guard
    from routes.pdf import (
        _compile_pdf_bytes,
        _get_latex_template_fingerprint,
        _pdf_cache,
        _prepare_latex_content,
        _resolve_template_dir,
    )
    from resume_converter import convert_to_backend_format

# 与其他接口保持一致，使用 /api 前缀
router = APIRouter(prefix="/api/resume", tags=["Resume Share"])

MAX_SHARE_PAYLOAD_BYTES = 512 * 1024
_SHARE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_REPO_ROOT = Path(__file__).resolve().parents[2]


def _resolve_share_store_dir() -> Path:
    env_dir = (os.getenv("SHARE_STORE_DIR") or "").strip()
    if env_dir:
        return Path(env_dir)
    docker_data = Path("/app/data")
    if docker_data.is_dir():
        return docker_data / "shares"
    return _REPO_ROOT / "backend" / "data" / "shares"


class DiskShareStore(MutableMapping[str, Dict[str, Any]]):
    """Cross-worker file-backed share store with atomic writes and strict key validation."""

    def _base_dir(self) -> Path:
        return _resolve_share_store_dir()

    def _validate_key(self, key: str) -> str:
        if not isinstance(key, str) or not _SHARE_ID_RE.fullmatch(key):
            raise KeyError(key)
        return key

    def _entry_path(self, key: str) -> Path:
        valid_key = self._validate_key(key)
        return self._base_dir() / f"{valid_key}.json"

    def __getitem__(self, key: str) -> Dict[str, Any]:
        path = self._entry_path(key)
        if not path.is_file():
            raise KeyError(key)
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise KeyError(key) from exc
        if not isinstance(payload, dict):
            raise KeyError(key)
        return payload

    def __setitem__(self, key: str, value: Dict[str, Any]) -> None:
        path = self._entry_path(key)
        base = path.parent
        base.mkdir(parents=True, exist_ok=True)
        encoded = json.dumps(value, ensure_ascii=False)
        fd, tmp_name = tempfile.mkstemp(prefix=".share_", suffix=".tmp", dir=str(base))
        tmp_path = Path(tmp_name)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(encoded)
                fh.flush()
            os.replace(tmp_path, path)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise

    def __delitem__(self, key: str) -> None:
        path = self._entry_path(key)
        if not path.is_file():
            raise KeyError(key)
        path.unlink(missing_ok=True)

    def __iter__(self) -> Iterator[str]:
        base = self._base_dir()
        if not base.is_dir():
            return iter(())
        keys = [
            p.stem
            for p in sorted(base.glob("*.json"))
            if _SHARE_ID_RE.fullmatch(p.stem)
        ]
        return iter(keys)

    def __len__(self) -> int:
        base = self._base_dir()
        if not base.is_dir():
            return 0
        return sum(1 for p in base.glob("*.json") if _SHARE_ID_RE.fullmatch(p.stem))

    def clear(self) -> None:
        base = self._base_dir()
        if not base.is_dir():
            return
        for path in base.glob("*.json"):
            if _SHARE_ID_RE.fullmatch(path.stem):
                path.unlink(missing_ok=True)


def _prune_expired_shares(store: MutableMapping[str, Dict[str, Any]]) -> None:
    now = datetime.now()
    for sid in list(store.keys()):
        try:
            record = store[sid]
            exp = record.get("expires_at")
            if isinstance(exp, str) and now > datetime.fromisoformat(exp):
                del store[sid]
        except (KeyError, ValueError, TypeError):
            continue


# 跨 worker 共享的磁盘持久化存储（避免 --workers 2 进程间 404）
share_store: MutableMapping[str, Dict[str, Any]] = DiskShareStore()

# 获取前端域名（从环境变量读取，默认为生产环境域名）
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://cococv.cn")
logger.info(f"[Share] FRONTEND_URL 配置: {FRONTEND_URL}")


class ShareResumeRequest(BaseModel):
    """分享简历请求"""
    resume_data: Dict[str, Any]
    resume_name: str
    expire_days: int = Field(default=30, ge=1, le=365)  # 默认 30 天后过期
    expire_minutes: Optional[int] = Field(default=None, ge=1, le=10080)


class ShareResumeUpdateRequest(BaseModel):
    """原位更新分享简历请求（保持 share_id / share_url 不变）"""
    resume_data: Dict[str, Any]
    resume_name: str
    write_token: str = Field(min_length=1, max_length=256)
    expire_minutes: Optional[int] = Field(default=None, ge=1, le=10080)


class ShareResumeResponse(BaseModel):
    """分享简历响应（write_token 仅在创建时返回给创建方）"""
    share_url: str
    share_id: str
    expires_at: str
    write_token: Optional[str] = None


def _hash_write_token(token: str) -> str:
    """存储层只保留 write_token 的 SHA256 摘要，原文不落盘。"""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _verify_write_token(stored_hash: Any, provided_token: str) -> bool:
    if not isinstance(stored_hash, str) or not stored_hash:
        return False
    return hmac.compare_digest(stored_hash, _hash_write_token(provided_token))


def _resolve_expire_delta(expire_minutes: Optional[int], expire_days: int) -> timedelta:
    return timedelta(minutes=expire_minutes) if expire_minutes is not None else timedelta(days=expire_days)


def _assert_payload_size(resume_data: Dict[str, Any]) -> None:
    payload_bytes = len(json.dumps(resume_data, ensure_ascii=False).encode("utf-8"))
    if payload_bytes > MAX_SHARE_PAYLOAD_BYTES:
        raise HTTPException(status_code=413, detail="简历体积超出临时同步上限（512KB）")


# ---------------------------------------------------------------------------
# (share_id, content_hash) 编译产物缓存与后台预编译
# ---------------------------------------------------------------------------

_SHARE_CACHE_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_SHARE_PREWARM_INFLIGHT: set[str] = set()
_SHARE_PREWARM_LOCK = threading.Lock()


def _share_content_hash(resume_data: Dict[str, Any]) -> str:
    """分享内容的规范化 SHA256；键序/空白无关，内容未变则哈希不变。"""
    normalized = json.dumps(resume_data, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _share_pdf_cache_key(share_id: str, content_hash: str) -> str:
    # boundary: 键必须兼容 pdf_guard._SAFE_KEY_RE（<=128 字符），
    # share_id<=64 + hash 截断 32 + 模板指纹 16 + 分隔符，最坏约 118 字符。
    template_fp = _get_latex_template_fingerprint()
    return f"share_{share_id}_{content_hash[:32]}_{template_fp}"


def _convert_share_resume_for_compile(resume_data: Dict[str, Any]) -> Dict[str, Any]:
    """分享存储的是前端 Workspace v2 简历格式，编译前复用 CLI 同款 Python 转换。"""
    if not isinstance(resume_data.get("basic"), dict) or not isinstance(resume_data.get("menuSections"), list):
        raise ValueError("分享内容不是可编译的简历编辑器格式")
    return convert_to_backend_format(resume_data)


def _compile_share_pdf_sync(resume_data: Dict[str, Any], cache_key: str) -> bytes:
    """在线程池/后台线程中执行一次完整的转换-编译-入缓存流程（调用方需持有编译槽或接受并发保护）"""
    # boundary: contextvars 不跨线程传播，工作线程内必须重新标记持槽上下文，
    # 否则 latex_generator 内层获取编译槽会再占一份额度，并发时自锁排队超时。
    with pdf_guard.compile_slot_held_context():
        backend_data = _convert_share_resume_for_compile(resume_data)
        section_order = list(backend_data.get("sectionOrder") or [])
        latex_content = _prepare_latex_content(backend_data, section_order)
        pdf_bytes = _compile_pdf_bytes(latex_content, _resolve_template_dir(), backend_data)
    if pdf_bytes:
        _pdf_cache.put(cache_key, pdf_bytes)
    return pdf_bytes


def prewarm_share_pdf(share_id: str, resume_data: Dict[str, Any]) -> None:
    """创建/原位更新后后台预编译 PDF；失败静默降级为首次访问时同步编译。"""
    content_hash = _share_content_hash(resume_data)
    cache_key = _share_pdf_cache_key(share_id, content_hash)
    if _pdf_cache.get(cache_key):
        return

    def _worker() -> None:
        try:
            with pdf_guard.acquire_compile_slot_sync():
                _compile_share_pdf_sync(resume_data, cache_key)
            logger.info(f"[Share] PDF 预编译完成: share_id={share_id}")
        except pdf_guard.LatexCompileQueueTimeoutError:
            logger.warning(f"[Share] PDF 预编译排队超时，等待访问时补编译: share_id={share_id}")
        except Exception as exc:
            logger.warning(f"[Share] PDF 预编译失败: share_id={share_id}, error={exc}")
        finally:
            with _SHARE_PREWARM_LOCK:
                _SHARE_PREWARM_INFLIGHT.discard(cache_key)

    with _SHARE_PREWARM_LOCK:
        if cache_key in _SHARE_PREWARM_INFLIGHT:
            return
        _SHARE_PREWARM_INFLIGHT.add(cache_key)
    threading.Thread(target=_worker, name=f"share-prewarm-{share_id}", daemon=True).start()


@router.post("/share", response_model=ShareResumeResponse)
async def create_share_link(request: ShareResumeRequest):
    """
    生成分享链接
    """
    _assert_payload_size(request.resume_data)

    _prune_expired_shares(share_store)

    # 生成高熵 URL 安全 ID 与仅创建方持有的原位更新凭证（存储层只留哈希）
    share_id = secrets.token_urlsafe(9)
    write_token = secrets.token_urlsafe(24)

    # 计算过期时间（CLI handoff 可传分钟级 TTL）
    delta = _resolve_expire_delta(request.expire_minutes, request.expire_days)
    expires_at = datetime.now() + delta

    # 存储分享数据
    share_store[share_id] = {
        "resume_data": request.resume_data,
        "resume_name": request.resume_name,
        "created_at": datetime.now().isoformat(),
        "expires_at": expires_at.isoformat(),
        "views": 0,
        "write_token_hash": _hash_write_token(write_token),
    }

    frontend_base = (os.getenv("FRONTEND_URL") or FRONTEND_URL).rstrip("/")
    share_url = f"{frontend_base}/share/{share_id}"

    logger.info(f"[Share] 创建分享链接: share_id={share_id}, name={request.resume_name}")
    logger.info(f"[Share] 生成的链接: {share_url}")

    prewarm_share_pdf(share_id, request.resume_data)

    return ShareResumeResponse(
        share_url=share_url,
        share_id=share_id,
        expires_at=expires_at.isoformat(),
        write_token=write_token,
    )


@router.put("/share/{share_id}", response_model=ShareResumeResponse)
async def update_share_link(share_id: str, request: ShareResumeUpdateRequest):
    """
    原位更新分享简历：覆盖内容与续期，share_id / share_url 保持不变。
    只读预览接口与列表接口永不返回 write_token，更新需校验创建方持有的凭证。
    """
    _assert_payload_size(request.resume_data)

    try:
        share_data = share_store[share_id]
    except KeyError:
        raise HTTPException(status_code=404, detail="分享链接不存在")

    if not _verify_write_token(share_data.get("write_token_hash"), request.write_token):
        logger.warning(f"[Share] 原位更新凭证校验失败: share_id={share_id}")
        raise HTTPException(status_code=403, detail="write_token 无效，无法原位更新该分享链接")

    # 续期：只要磁盘记录还在（未过期被清理），原位更新即重新激活同一链接
    delta = _resolve_expire_delta(request.expire_minutes, 30)
    expires_at = datetime.now() + delta

    share_data["resume_data"] = request.resume_data
    share_data["resume_name"] = request.resume_name
    share_data["expires_at"] = expires_at.isoformat()
    share_data.pop("write_token", None)  # 历史脏数据防御：原文凭证绝不持久化
    share_store[share_id] = share_data

    frontend_base = (os.getenv("FRONTEND_URL") or FRONTEND_URL).rstrip("/")
    share_url = f"{frontend_base}/share/{share_id}"

    logger.info(f"[Share] 原位更新分享链接: share_id={share_id}, name={request.resume_name}")

    prewarm_share_pdf(share_id, request.resume_data)

    return ShareResumeResponse(
        share_url=share_url,
        share_id=share_id,
        expires_at=expires_at.isoformat(),
    )


@router.get("/share/{share_id}")
async def get_shared_resume(share_id: str):
    """获取分享的简历"""
    logger.info(f"[Share] 访问分享链接: share_id={share_id}")

    try:
        share_data = share_store[share_id]
    except KeyError:
        logger.warning(f"[Share] 分享链接不存在: share_id={share_id}")
        raise HTTPException(status_code=404, detail="分享链接不存在或已过期")

    # 检查是否过期
    expires_at = datetime.fromisoformat(share_data["expires_at"])
    if datetime.now() > expires_at:
        logger.warning(f"[Share] 分享链接已过期: share_id={share_id}")
        del share_store[share_id]
        raise HTTPException(status_code=404, detail="分享链接已过期")

    # 增加浏览次数并持久化
    share_data["views"] = int(share_data.get("views", 0)) + 1
    share_store[share_id] = share_data
    logger.info(f"[Share] 获取成功: share_id={share_id}, views={share_data['views']}")

    return {
        "success": True,
        "data": share_data["resume_data"],
        "name": share_data["resume_name"],
        "expires_at": share_data["expires_at"],
        "views": share_data["views"],
    }


@router.get("/share/{share_id}/pdf")
async def get_shared_resume_pdf(share_id: str, request: Request):
    """
    直接返回该分享当前内容编译好的 PDF 二进制。
    命中 (share_id, content_hash) 缓存时秒回；未命中则限流后同步编译并写入缓存，
    使同一内容在过期前的后续访问都走缓存。
    """
    try:
        share_data = share_store[share_id]
    except KeyError:
        raise HTTPException(status_code=404, detail="分享链接不存在或已过期")

    expires_at = datetime.fromisoformat(share_data["expires_at"])
    if datetime.now() > expires_at:
        del share_store[share_id]
        raise HTTPException(status_code=404, detail="分享链接已过期")

    resume_data = share_data["resume_data"]
    content_hash = _share_content_hash(resume_data)
    cache_key = _share_pdf_cache_key(share_id, content_hash)
    content_disposition = 'inline; filename="resume.pdf"'
    base_headers = {
        "Content-Disposition": content_disposition,
        "Cache-Control": "no-store",
        "X-Share-Content-Hash": content_hash[:32],
    }

    cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
    if cached_pdf:
        return Response(
            content=cached_pdf,
            media_type="application/pdf",
            headers={**base_headers, "X-PDF-Cache": "HIT", "X-PDF-Cache-Tier": cache_tier or "L1"},
        )

    pdf_guard.enforce_pdf_compile_rate_limit(request)
    lease = await pdf_guard.acquire_compile_slot_async()
    try:
        # 双重检查：等待编译槽期间后台预编译或其他并发请求可能已完成同一内容的编译
        cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
        if not cached_pdf:
            try:
                cached_pdf = await run_in_threadpool(_compile_share_pdf_sync, resume_data, cache_key)
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
            except Exception as exc:
                logger.warning(f"[Share] PDF 同步编译失败: share_id={share_id}, error={exc}")
                raise HTTPException(status_code=500, detail=f"PDF 编译失败: {exc}") from exc
            cache_tier = None
        if not cached_pdf:
            raise HTTPException(status_code=500, detail="PDF 编译产物为空")
        return Response(
            content=cached_pdf,
            media_type="application/pdf",
            headers={**base_headers, "X-PDF-Cache": "HIT" if cache_tier else "MISS", "X-PDF-Cache-Tier": cache_tier or "MISS"},
        )
    finally:
        lease.release()


@router.delete("/share/{share_id}")
async def delete_share_link(
    share_id: str,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
):
    """删除分享链接"""
    if is_production_env() and current_user is None:
        raise HTTPException(status_code=401, detail="未提供有效的认证信息")
    if share_id not in share_store:
        raise HTTPException(status_code=404, detail="分享链接不存在")

    del share_store[share_id]
    return {"success": True, "message": "分享链接已删除"}


@router.get("/shares")
async def list_share_links(
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
):
    """列出所有分享链接"""
    if is_production_env() and current_user is None:
        raise HTTPException(status_code=401, detail="未提供有效的认证信息")
    shares = []
    for share_id, data in share_store.items():
        expires_at = datetime.fromisoformat(data["expires_at"])
        is_expired = datetime.now() > expires_at

        shares.append({
            "share_id": share_id,
            "resume_name": data["resume_name"],
            "created_at": data["created_at"],
            "expires_at": data["expires_at"],
            "views": data["views"],
            "is_expired": is_expired,
        })

    return {"shares": shares}
