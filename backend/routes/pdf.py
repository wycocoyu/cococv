"""
PDF 渲染路由 - 使用 LaTeX 生成专业简历 PDF
"""
import base64
import hashlib
import io
import json
import os
import time
import logging
import threading
from collections import OrderedDict
from pathlib import Path
from typing import Optional, Any, List
from fastapi import APIRouter, HTTPException, Request, Depends
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sse_starlette.sse import EventSourceResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

try:
    from models import RenderPDFRequest
    from database import get_db
    from middleware.auth import AppUser, get_current_user, get_current_user_optional
    from services.pdf_download_quota import (
        assert_pdf_download_allowed,
        build_quota_payload,
        record_successful_pdf_download,
    )
    from services.runtime_features import is_auth_enabled
    from services import pdf_guard
except ImportError:
    from backend.models import RenderPDFRequest
    from backend.database import get_db
    from backend.middleware.auth import AppUser, get_current_user, get_current_user_optional
    from backend.services.pdf_download_quota import (
        assert_pdf_download_allowed,
        build_quota_payload,
        record_successful_pdf_download,
    )
    from backend.services.runtime_features import is_auth_enabled
    from backend.services import pdf_guard

router = APIRouter(prefix="/api", tags=["PDF"])
logger = logging.getLogger("backend")

# PDF 事件的载荷编码。
#
# 历史实现把 PDF 字节 hex 编码后塞进 SSE 的 data 字段，体积是原始字节的 2 倍，
# 在跨区域链路上代价明显；base64 只有 4/3。但**老前端只会按 hex 解析**，
# 默认切换会让所有未刷新的页面拿到损坏的 PDF。
#
# 因此编码改为按请求头显式协商：
#   - 不带该头（老前端 / admin 远程流 / 其它调用方）→ 仍然发 hex 的 `pdf` 事件，
#     与改动前逐字节一致；
#   - 带头且值为 base64（新前端）→ 发 base64 的 `pdf_b64` 事件。
# 新前端同时能解析两种事件，所以新旧组合的任意搭配都能正常工作。
PDF_PAYLOAD_ENCODING_HEADER = "X-PDF-Payload-Encoding"
PDF_PAYLOAD_BASE64 = "base64"
PDF_EVENT_HEX = "pdf"
PDF_EVENT_BASE64 = "pdf_b64"


_PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
_LATEX_FINGERPRINT_FILES = (
    _PROJECT_ROOT / "latex-resume-template" / "resume.cls",
    _PROJECT_ROOT / "backend" / "latex_sections.py",
    _PROJECT_ROOT / "backend" / "latex_generator.py",
    _PROJECT_ROOT / "backend" / "html_to_latex.py",
)
_TEMPLATE_FP_LOCK = threading.Lock()
_TEMPLATE_FP_STAT_KEY: Optional[tuple] = None
_TEMPLATE_FP_VALUE: str = ""


def _get_latex_template_fingerprint() -> str:
    """Compute a fast stat-cached content SHA256 across core LaTeX template/generator files."""
    global _TEMPLATE_FP_STAT_KEY, _TEMPLATE_FP_VALUE
    stats = []
    for path in _LATEX_FINGERPRINT_FILES:
        try:
            st = path.stat()
            stats.append((str(path), st.st_mtime_ns, st.st_size))
        except OSError:
            stats.append((str(path), -1, -1))
    stat_key = tuple(stats)

    with _TEMPLATE_FP_LOCK:
        if _TEMPLATE_FP_STAT_KEY == stat_key and _TEMPLATE_FP_VALUE:
            return _TEMPLATE_FP_VALUE
        hasher = hashlib.sha256()
        for path in _LATEX_FINGERPRINT_FILES:
            hasher.update(path.name.encode("utf-8"))
            try:
                hasher.update(path.read_bytes())
            except OSError:
                hasher.update(b"<missing>")
        fp = hasher.hexdigest()[:16]
        _TEMPLATE_FP_STAT_KEY = stat_key
        _TEMPLATE_FP_VALUE = fp
        return fp


class PDFCache:
    """
    L1 内存 LRU + L2 跨 Worker 磁盘 LRU 共享缓存
    使用请求参数的规范化 JSON SHA256 作为缓存键（包含模板指纹）
    """
    def __init__(
        self,
        max_size: int = 100,
        *,
        disk_dir: Optional[str | Path] = None,
        max_disk_bytes: Optional[int] = None,
        enable_disk_cache: Optional[bool] = None,
    ):
        self.max_size = max_size
        self._cache: OrderedDict[str, bytes] = OrderedDict()
        self._lock = threading.Lock()
        self._explicit_disk_dir = Path(disk_dir) if disk_dir is not None else None
        self._explicit_max_disk_bytes = max_disk_bytes
        self._explicit_enable_disk = enable_disk_cache

    def _resolve_disk_dir(self) -> Optional[Path]:
        if self._explicit_enable_disk is False:
            return None
        if self._explicit_disk_dir is not None:
            return self._explicit_disk_dir
        env_dir = (os.getenv("PDF_DISK_CACHE_DIR") or "").strip()
        if env_dir:
            return Path(env_dir)
        if self._explicit_enable_disk is True:
            return pdf_guard.get_pdf_disk_cache_dir()
        return None

    def _resolve_max_disk_bytes(self) -> int:
        if self._explicit_max_disk_bytes is not None:
            return max(0, int(self._explicit_max_disk_bytes))
        return pdf_guard.get_pdf_disk_cache_max_bytes()

    def _disk_entry_path(self, key: str) -> Optional[Path]:
        disk_dir = self._resolve_disk_dir()
        if disk_dir is None or not pdf_guard.is_safe_cache_key(key):
            return None
        candidate = disk_dir / f"{key}.pdf"
        try:
            if not candidate.resolve().is_relative_to(disk_dir.resolve()):
                return None
        except OSError:
            return None
        return candidate

    def get_cache_key(self, resume_data: Any, section_order: Optional[List[Any]] = None) -> str:
        payload = {
            "resume": resume_data,
            "order": section_order or [],
            "tpl": _get_latex_template_fingerprint(),
        }
        normalized = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
        return hashlib.sha256(normalized.encode("utf-8")).hexdigest()

    def get_latex_cache_key(self, latex_content: str) -> str:
        fp = _get_latex_template_fingerprint()
        return hashlib.sha256(f"{fp}::{latex_content}".encode("utf-8")).hexdigest()

    def _put_l1(self, key: str, pdf_bytes: bytes) -> None:
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
            else:
                if len(self._cache) >= self.max_size:
                    self._cache.popitem(last=False)
            self._cache[key] = pdf_bytes

    def get_with_tier(self, key: str) -> tuple[Optional[bytes], Optional[str]]:
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                return self._cache[key], "L1"

        disk_path = self._disk_entry_path(key)
        if disk_path is None or not disk_path.is_file():
            return None, None
        try:
            data = disk_path.read_bytes()
        except OSError:
            return None, None
        if not data:
            disk_path.unlink(missing_ok=True)
            return None, None
        try:
            os.utime(disk_path, None)
        except OSError:
            pass
        self._put_l1(key, data)
        return data, "L2"

    def get(self, key: str) -> Optional[bytes]:
        data, _tier = self.get_with_tier(key)
        return data

    def put(self, key: str, pdf_bytes: bytes) -> None:
        self._put_l1(key, pdf_bytes)

        if not pdf_bytes:
            return
        disk_path = self._disk_entry_path(key)
        if disk_path is None:
            return
        max_bytes = self._resolve_max_disk_bytes()
        if max_bytes <= 0 or len(pdf_bytes) > max_bytes:
            return
        try:
            pdf_guard.atomic_write_bytes(disk_path, pdf_bytes, prefix=f".{key[:16]}.")
            os.utime(disk_path, None)
            pdf_guard.evict_dir_lru_bytes(
                disk_path.parent,
                max_bytes,
                glob_pattern="*.pdf",
                preserve=disk_path,
            )
        except OSError:
            pass

    def clear(self) -> None:
        with self._lock:
            self._cache.clear()
        disk_dir = self._resolve_disk_dir()
        if disk_dir is not None and disk_dir.is_dir():
            for path in disk_dir.glob("*.pdf"):
                path.unlink(missing_ok=True)

    def __len__(self) -> int:
        with self._lock:
            return len(self._cache)


_pdf_cache = PDFCache(max_size=100, enable_disk_cache=True)


def _encode_pdf_event(pdf_bytes: bytes, requested_encoding: str) -> dict:
    """把 PDF 字节封装成 SSE 事件；缺省或无法识别的编码一律回退 hex。"""
    if (requested_encoding or "").strip().lower() == PDF_PAYLOAD_BASE64:
        return dict(
            event=PDF_EVENT_BASE64,
            data=base64.b64encode(pdf_bytes).decode("ascii"),
        )
    return dict(event=PDF_EVENT_HEX, data=pdf_bytes.hex())


def _resolve_template_dir() -> Path:
    current_dir = Path(__file__).resolve().parent
    return current_dir.parents[1] / "latex-resume-template"


def _prepare_latex_content(resume_data, section_order):
    try:
        from backend.latex_generator import json_to_latex
    except ImportError:
        from latex_generator import json_to_latex
    return json_to_latex(resume_data, section_order)


def _compile_pdf_bytes(latex_content: str, template_dir: Path, resume_data):
    try:
        from backend.latex_generator import compile_latex_to_pdf
    except ImportError:
        from latex_generator import compile_latex_to_pdf
    return compile_latex_to_pdf(latex_content, template_dir, resume_data=resume_data).getvalue()


def _compile_pdf_bytes_guarded(latex_content: str, template_dir: Path, resume_data):
    with pdf_guard.compile_slot_held_context():
        return _compile_pdf_bytes(latex_content, template_dir, resume_data)


def _compile_latex_raw_guarded(latex_content: str) -> bytes:
    try:
        from backend.latex_compiler import compile_latex_raw
    except ImportError:
        from latex_compiler import compile_latex_raw
    with pdf_guard.compile_slot_held_context():
        return compile_latex_raw(latex_content).getvalue()


def _resume_brief(resume_data):
    if not isinstance(resume_data, dict):
        return {"type": type(resume_data).__name__}
    return {
        "keys": list(resume_data.keys())[:20],
        "name": resume_data.get("name"),
        "has_basic": "basic" in resume_data,
        "has_experience": "experience" in resume_data,
        "has_projects": "projects" in resume_data,
    }


class CompileLatexRequest(BaseModel):
    """LaTeX 编译请求"""
    latex_content: str


def _anonymous_unlimited_quota_payload() -> dict:
    return {"unlimited": True, "limit": None, "used": 0, "remaining": None}


@router.get("/pdf/quota")
async def get_pdf_download_quota(
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
):
    """查询当前用户 PDF 下载配额。"""
    if current_user is None:
        if is_auth_enabled():
            raise HTTPException(status_code=401, detail="未提供有效的认证信息")
        return _anonymous_unlimited_quota_payload()
    return build_quota_payload(current_user)


@router.post("/pdf/downloads/record")
async def record_pdf_download(
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    """记录一次真实 PDF 下载。预览/渲染不消耗下载次数。"""
    if current_user is None:
        if is_auth_enabled():
            raise HTTPException(status_code=401, detail="未提供有效的认证信息")
        return _anonymous_unlimited_quota_payload()

    before_quota = build_quota_payload(current_user)
    logger.info(
        "[PDF DOWNLOAD][record_request] user_id=%s username=%s role=%s used=%s limit=%s remaining=%s",
        current_user.id,
        current_user.email,
        current_user.role,
        before_quota["used"],
        before_quota["limit"],
        before_quota["remaining"],
    )
    try:
        assert_pdf_download_allowed(current_user)
        record_successful_pdf_download(current_user, db)
    except HTTPException as exc:
        detail = exc.detail
        code = detail.get("code") if isinstance(detail, dict) else None
        message = detail.get("message") if isinstance(detail, dict) else str(detail)
        logger.warning(
            "[PDF DOWNLOAD][record_denied] status=%s code=%s message=%s user_id=%s "
            "username=%s role=%s used=%s limit=%s remaining=%s",
            exc.status_code,
            code or "-",
            message,
            current_user.id,
            current_user.email,
            current_user.role,
            before_quota["used"],
            before_quota["limit"],
            before_quota["remaining"],
        )
        raise

    return build_quota_payload(current_user)


def _build_pdf_streaming_response(
    pdf_bytes: bytes,
    *,
    render_time: float,
    cache_status: str,
    cache_tier: str,
    trace_id: Optional[str] = None,
    quota: Optional[dict] = None,
) -> StreamingResponse:
    headers = {
        "Content-Disposition": 'inline; filename="resume.pdf"',
        "X-Render-Time": f"{render_time:.4f}" if cache_status == "HIT" else str(render_time),
        "X-PDF-Cache": cache_status,
        "X-PDF-Cache-Tier": cache_tier,
    }
    if trace_id is not None:
        headers["X-PDF-Trace-Id"] = trace_id
        remaining = quota["remaining"] if quota and quota["remaining"] is not None else -1
        headers["X-PDF-Download-Remaining"] = str(remaining)
    return StreamingResponse(iter([pdf_bytes]), media_type="application/pdf", headers=headers)


def _quota_sse_event(quota: Optional[dict]) -> Optional[dict]:
    if not quota:
        return None
    return dict(
        event="quota",
        data=str(
            {
                "remaining": quota["remaining"],
                "used": quota["used"],
                "limit": quota["limit"],
            }
        ),
    )


def _cached_render_stream_events(
    pdf_bytes: bytes,
    payload_encoding: str,
    current_user: Optional[AppUser],
) -> list[dict]:
    events = [
        dict(event="start", data="开始生成PDF..."),
        dict(event="progress", data="命中渲染缓存，即时就绪 (0.0s)"),
        _encode_pdf_event(pdf_bytes, payload_encoding),
    ]
    quota_ev = _quota_sse_event(build_quota_payload(current_user) if current_user else None)
    if quota_ev is not None:
        events.append(quota_ev)
    return events


@router.post("/pdf/render")
async def render_pdf(
    body: RenderPDFRequest,
    request: Request,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    """
    将简历 JSON 渲染为 PDF 并返回
    使用 LaTeX (xelatex) 生成专业排版的简历
    优先命中 L1/L2 LRU 缓存加速
    """
    start_time = time.time()
    resume_data = body.resume
    trace_id = request.headers.get("X-PDF-Trace-Id") or f"backend-{int(start_time * 1000)}"
    trace_source = request.headers.get("X-PDF-Trace-Source") or "-"
    trace_trigger = request.headers.get("X-PDF-Trace-Trigger") or "-"
    client = request.client.host if request.client else "-"
    uid = current_user.id if current_user else "anon"
    urole = current_user.role if current_user else "anon"
    print(
        f"[PDF TRACE][render:request] trace_id={trace_id} source={trace_source} trigger={trace_trigger} "
        f"user_id={uid} role={urole} "
        f"session_id={request.headers.get('X-Agent-Session-Id') or '-'} "
        f"resume_id={request.headers.get('X-Agent-Resume-Id') or '-'} client={client} "
        f"origin={request.headers.get('origin') or '-'} referer={request.headers.get('referer') or '-'} "
        f"section_order={body.section_order} resume_brief={_resume_brief(resume_data)}"
    )

    cache_key = _pdf_cache.get_cache_key(resume_data, body.section_order)
    cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
    if cached_pdf:
        render_time = time.time() - start_time
        quota = build_quota_payload(current_user) if current_user else None
        print(
            f"[PDF TRACE][render:cache-hit] trace_id={trace_id} tier={cache_tier} elapsed={render_time:.4f}s "
            f"bytes={len(cached_pdf)} user_id={uid}"
        )
        return _build_pdf_streaming_response(
            cached_pdf,
            render_time=render_time,
            cache_status="HIT",
            cache_tier=cache_tier or "L1",
            trace_id=trace_id,
            quota=quota,
        )

    pdf_guard.enforce_pdf_compile_rate_limit(request)
    lease = await pdf_guard.acquire_compile_slot_async()
    try:
        cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
        if cached_pdf:
            render_time = time.time() - start_time
            quota = build_quota_payload(current_user) if current_user else None
            return _build_pdf_streaming_response(
                cached_pdf,
                render_time=render_time,
                cache_status="HIT",
                cache_tier=cache_tier or "L1",
                trace_id=trace_id,
                quota=quota,
            )

        latex_content = await run_in_threadpool(_prepare_latex_content, resume_data, body.section_order)
        pdf_bytes = await run_in_threadpool(
            _compile_pdf_bytes_guarded,
            latex_content,
            _resolve_template_dir(),
            resume_data,
        )

        _pdf_cache.put(cache_key, pdf_bytes)

        render_time = time.time() - start_time
        quota = build_quota_payload(current_user) if current_user else None
        print(
            f"[PDF TRACE][render:done] trace_id={trace_id} elapsed={render_time:.2f}s "
            f"bytes={len(pdf_bytes)} user_id={uid} pdf_used={quota['used'] if quota else '-'}"
        )

        return _build_pdf_streaming_response(
            pdf_bytes,
            render_time=render_time,
            cache_status="MISS",
            cache_tier="MISS",
            trace_id=trace_id,
            quota=quota,
        )
    except HTTPException:
        raise
    except pdf_guard.LatexCompileQueueTimeoutError as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": "5"}) from exc
    except Exception as e:
        print(f"[PDF TRACE][render:error] trace_id={trace_id} error={e}")
        raise HTTPException(status_code=500, detail=f"PDF 渲染失败: {e}")
    finally:
        lease.release()


@router.post("/pdf/render/stream")
async def render_pdf_stream(
    body: RenderPDFRequest,
    request: Request,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    """
    流式渲染PDF，提供实时进度反馈
    """
    session_id = request.headers.get("X-Agent-Session-Id")
    resume_id = request.headers.get("X-Agent-Resume-Id")
    trace_id = request.headers.get("X-PDF-Trace-Id") or f"backend-s-{int(time.time() * 1000)}"
    trace_source = request.headers.get("X-PDF-Trace-Source") or "-"
    trace_trigger = request.headers.get("X-PDF-Trace-Trigger") or "-"
    payload_encoding = request.headers.get(PDF_PAYLOAD_ENCODING_HEADER) or "-"
    client = request.client.host if request.client else "-"
    resume_data = body.resume
    uid = current_user.id if current_user else "anon"
    urole = current_user.role if current_user else "anon"

    cache_key = _pdf_cache.get_cache_key(resume_data, body.section_order)
    cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
    if cached_pdf:
        async def generate_cached_pdf():
            print(
                f"[PDF TRACE][stream:request] trace_id={trace_id} source={trace_source} trigger={trace_trigger} "
                f"user_id={uid} role={urole} payload_encoding={payload_encoding} "
                f"session_id={session_id or '-'} resume_id={resume_id or '-'} client={client} "
                f"origin={request.headers.get('origin') or '-'} referer={request.headers.get('referer') or '-'} "
                f"section_order={body.section_order} resume_brief={_resume_brief(resume_data)}"
            )
            print(f"[PDF TRACE][stream:cache-hit] trace_id={trace_id} tier={cache_tier}")
            for ev in _cached_render_stream_events(cached_pdf, payload_encoding, current_user):
                yield ev
            print(
                f"[PDF TRACE][stream:done-cached] trace_id={trace_id} session_id={session_id or '-'} "
                f"resume_id={resume_id or '-'} size={len(cached_pdf)} bytes user_id={uid}"
            )

        return EventSourceResponse(generate_cached_pdf())

    pdf_guard.enforce_pdf_compile_rate_limit(request)
    lease = await pdf_guard.acquire_compile_slot_async()

    async def generate_pdf(slot_lease: pdf_guard.CompileSlotLease):
        try:
            print(
                f"[PDF TRACE][stream:request] trace_id={trace_id} source={trace_source} trigger={trace_trigger} "
                f"user_id={uid} role={urole} payload_encoding={payload_encoding} "
                f"session_id={session_id or '-'} resume_id={resume_id or '-'} client={client} "
                f"origin={request.headers.get('origin') or '-'} referer={request.headers.get('referer') or '-'} "
                f"section_order={body.section_order} resume_brief={_resume_brief(resume_data)}"
            )
            queued_hit, _ = _pdf_cache.get_with_tier(cache_key)
            if queued_hit:
                for ev in _cached_render_stream_events(queued_hit, payload_encoding, current_user):
                    yield ev
                return

            print(f"[PDF TRACE][stream:start] trace_id={trace_id}")
            yield dict(event="start", data="开始生成PDF...")

            latex_start = time.time()
            yield dict(event="progress", data="正在生成LaTeX代码...")

            latex_content = await run_in_threadpool(
                _prepare_latex_content,
                resume_data,
                body.section_order,
            )
            latex_time = time.time() - latex_start
            print(
                f"[PDF TRACE][stream:latex-ready] trace_id={trace_id} "
                f"elapsed={latex_time:.2f}s latex_chars={len(latex_content)}"
            )
            yield dict(event="progress", data=f"LaTeX代码生成完成 ({latex_time:.1f}s)")

            compile_start = time.time()
            yield dict(event="progress", data="正在编译PDF（可能需要几秒）...")

            try:
                pdf_bytes = await run_in_threadpool(
                    _compile_pdf_bytes_guarded,
                    latex_content,
                    _resolve_template_dir(),
                    resume_data,
                )
                _pdf_cache.put(cache_key, pdf_bytes)
                compile_time = time.time() - compile_start
                print(
                    f"[PDF TRACE][stream:compile-done] trace_id={trace_id} "
                    f"elapsed={compile_time:.2f}s pdf_bytes={len(pdf_bytes)}"
                )
                yield dict(event="progress", data=f"PDF编译完成 ({compile_time:.1f}s)")

                quota = build_quota_payload(current_user) if current_user else None

                pdf_event = _encode_pdf_event(pdf_bytes, payload_encoding)
                yield pdf_event
                quota_ev = _quota_sse_event(quota)
                if quota_ev is not None:
                    yield quota_ev
                print(
                    f"[PDF TRACE][stream:done] trace_id={trace_id} session_id={session_id or '-'} "
                    f"resume_id={resume_id or '-'} event={pdf_event['event']} size={len(pdf_bytes)} bytes user_id={uid} "
                    f"pdf_used={quota['used'] if quota else '-'}"
                )

            except HTTPException as exc:
                detail = exc.detail
                if isinstance(detail, dict):
                    message = detail.get("message") or str(detail)
                else:
                    message = str(detail)
                yield dict(event="error", data=message)

            except Exception as e:
                import traceback
                error_msg = f"LaTeX编译错误: {str(e)}\n{traceback.format_exc()}"
                print(f"[PDF TRACE][stream:compile-error] trace_id={trace_id} detail={error_msg}")
                error_data = str(e) if len(str(e)) <= 5000 else str(e)[:5000] + "...(错误信息过长，已截断)"
                yield dict(event="error", data=error_data)

        except HTTPException as exc:
            detail = exc.detail
            message = detail.get("message") if isinstance(detail, dict) else str(detail)
            yield dict(event="error", data=message or "PDF 渲染请求被拒绝")
        except Exception as e:
            import traceback
            error_msg = f"PDF生成失败: {str(e)}\n{traceback.format_exc()}"
            print(f"[PDF TRACE][stream:error] trace_id={trace_id} detail={error_msg}")
            error_data = str(e) if len(str(e)) <= 5000 else str(e)[:5000] + "...(错误信息过长，已截断)"
            yield dict(event="error", data=error_data)
        finally:
            slot_lease.release()

    handed_off = False
    try:
        response = EventSourceResponse(generate_pdf(lease))
        handed_off = True
        return response
    finally:
        if not handed_off:
            lease.release()


@router.post("/pdf/compile-latex")
async def compile_latex(
    body: CompileLatexRequest,
    request: Request,
    current_user: AppUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    直接编译 LaTeX 源代码为 PDF
    使用 slager 原版样式（与 slager.link 完全一致）
    优先命中 LRU 内存/磁盘缓存
    """
    start_time = time.time()
    cache_key = _pdf_cache.get_latex_cache_key(body.latex_content)
    cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
    if cached_pdf:
        return _build_pdf_streaming_response(
            cached_pdf,
            render_time=time.time() - start_time,
            cache_status="HIT",
            cache_tier=cache_tier or "L1",
        )

    pdf_guard.enforce_pdf_compile_rate_limit(request)
    lease = await pdf_guard.acquire_compile_slot_async()
    try:
        cached_pdf, cache_tier = _pdf_cache.get_with_tier(cache_key)
        if cached_pdf:
            return _build_pdf_streaming_response(
                cached_pdf,
                render_time=time.time() - start_time,
                cache_status="HIT",
                cache_tier=cache_tier or "L1",
            )

        # subprocess.run(timeout=180) 是重阻塞，必须放线程池，否则冻结事件循环，
        # 连带同进程所有 asyncio.to_thread 结果回调（如 PDF 导入结构化）一起卡住。
        pdf_bytes = await run_in_threadpool(_compile_latex_raw_guarded, body.latex_content)
        _pdf_cache.put(cache_key, pdf_bytes)

        render_time = time.time() - start_time
        print(f"[LaTeX 编译] 完成，耗时: {render_time:.2f}秒, user_id={current_user.id}")

        return _build_pdf_streaming_response(
            pdf_bytes,
            render_time=render_time,
            cache_status="MISS",
            cache_tier="MISS",
        )
    except HTTPException:
        raise
    except pdf_guard.LatexCompileQueueTimeoutError as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": "5"}) from exc
    except Exception as e:
        import traceback
        error_msg = f"LaTeX 编译失败: {str(e)}"
        print(f"[错误] {error_msg}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=error_msg)
    finally:
        lease.release()


@router.post("/pdf/compile-latex/stream")
async def compile_latex_stream(
    body: CompileLatexRequest,
    request: Request,
    current_user: AppUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    流式编译 LaTeX 源代码为 PDF，提供实时进度反馈
    """
    cache_key = _pdf_cache.get_latex_cache_key(body.latex_content)
    cached_pdf, _ = _pdf_cache.get_with_tier(cache_key)
    if cached_pdf:
        async def generate_cached():
            yield dict(event="start", data="开始编译 LaTeX...")
            yield dict(event="progress", data="命中编译缓存，即时就绪 (0.0s)")
            yield dict(event="pdf", data=cached_pdf.hex())

        return EventSourceResponse(generate_cached())

    pdf_guard.enforce_pdf_compile_rate_limit(request)
    lease = await pdf_guard.acquire_compile_slot_async()

    async def generate(slot_lease: pdf_guard.CompileSlotLease):
        try:
            queued_hit, _ = _pdf_cache.get_with_tier(cache_key)
            if queued_hit:
                yield dict(event="start", data="开始编译 LaTeX...")
                yield dict(event="progress", data="命中编译缓存，即时就绪 (0.0s)")
                yield dict(event="pdf", data=queued_hit.hex())
                return

            yield dict(event="start", data="开始编译 LaTeX...")
            yield dict(event="progress", data="正在准备编译环境...")

            compile_start = time.time()
            yield dict(event="progress", data="正在编译 PDF（可能需要几秒）...")

            # 同 /pdf/compile-latex：subprocess.run 必须放线程池，避免冻结事件循环。
            pdf_bytes = await run_in_threadpool(_compile_latex_raw_guarded, body.latex_content)
            _pdf_cache.put(cache_key, pdf_bytes)
            compile_time = time.time() - compile_start

            yield dict(event="progress", data=f"PDF 编译完成 ({compile_time:.1f}s)")

            pdf_hex = pdf_bytes.hex()
            yield dict(event="pdf", data=pdf_hex)
            print(f"[LaTeX 编译] 成功，大小: {len(pdf_hex)/2} 字节, user_id={current_user.id}")

        except HTTPException as exc:
            detail = exc.detail
            message = detail.get("message") if isinstance(detail, dict) else str(detail)
            yield dict(event="error", data=message or "LaTeX 编译请求被拒绝")
        except Exception as e:
            import traceback
            error_msg = f"LaTeX 编译错误: {str(e)}"
            print(f"[错误] {error_msg}\n{traceback.format_exc()}")
            error_data = str(e) if len(str(e)) <= 5000 else str(e)[:5000] + "...(错误信息过长，已截断)"
            yield dict(event="error", data=error_data)
        finally:
            slot_lease.release()

    handed_off = False
    try:
        response = EventSourceResponse(generate(lease))
        handed_off = True
        return response
    finally:
        if not handed_off:
            lease.release()
