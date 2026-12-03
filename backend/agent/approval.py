"""
运行时确认(approval)挂起表

requires_approval 工具被 LLM 调用时,execute_tool 不执行工具,而是在这里
登记一条 pending,并把 approval_request 结构化事件推给前端确认卡;用户在
卡片中批准(可携带编辑后的参数)后,由 /api/agent/approval 端点取出 pending
并直接执行工具。未经批准,工具在任何路径下都不会被执行——这是运行时语义,
不依赖模型自觉。

跨 worker 共享存储:基于原子临时文件写入 + os.replace 的共享目录持久化,
TTL 10 分钟、同一会话仅保留最新一条 pending(新调用顶替旧的,旧确认卡随之失效)。
"""
import os
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, Optional

from backend.agent.web.runtime_state_store import (
    atomic_write_json,
    read_json_dict,
    resolve_runtime_state_dir,
)

TTL_SECONDS = 600
_APPROVAL_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")
_LOCK = threading.RLock()


def _approvals_dir() -> Path:
    return resolve_runtime_state_dir() / "approvals"


def _approval_path(approval_id: str) -> Optional[Path]:
    if not isinstance(approval_id, str) or not _APPROVAL_ID_RE.fullmatch(approval_id):
        return None
    return _approvals_dir() / f"{approval_id}.json"


def _is_expired(record: Optional[Dict[str, Any]], now: float) -> bool:
    if not record:
        return True
    try:
        created_at = float(record.get("created_at") or 0.0)
    except (TypeError, ValueError):
        return True
    return created_at <= 0.0 or (now - created_at) > TTL_SECONDS


def _evict_expired(*, supersede_session_id: Optional[str] = None) -> None:
    base = _approvals_dir()
    if not base.is_dir():
        return
    now = time.time()
    for path in list(base.glob("*.json")):
        if not _APPROVAL_ID_RE.fullmatch(path.stem):
            continue
        record = read_json_dict(path)
        if _is_expired(record, now) or (
            supersede_session_id is not None
            and isinstance(record, dict)
            and record.get("session_id") == supersede_session_id
        ):
            path.unlink(missing_ok=True)


def create(
    session_id: str,
    user_id: Optional[str],
    tool_name: str,
    args: Dict[str, Any],
    owner_key: Optional[str] = None,
) -> str:
    """登记一条挂起;同 session 旧 pending 被顶替。返回 approval_id。"""
    with _LOCK:
        _evict_expired(supersede_session_id=session_id)
        approval_id = f"appr_{uuid.uuid4().hex[:16]}"
        path = _approval_path(approval_id)
        assert path is not None
        atomic_write_json(
            path,
            {
                "approval_id": approval_id,
                "session_id": session_id,
                "user_id": user_id,
                "owner_key": owner_key,
                "tool_name": tool_name,
                "args": dict(args),
                "created_at": time.time(),
            },
        )
        return approval_id


def get_valid(approval_id: str) -> Optional[Dict[str, Any]]:
    path = _approval_path(approval_id)
    if path is None:
        return None
    with _LOCK:
        record = read_json_dict(path)
        if record is None:
            return None
        if _is_expired(record, time.time()):
            path.unlink(missing_ok=True)
            return None
        return record


def pop(approval_id: str) -> Optional[Dict[str, Any]]:
    path = _approval_path(approval_id)
    if path is None:
        return None
    with _LOCK:
        if not path.is_file():
            return None
        claim_path = path.with_name(f".claimed_{path.stem}_{uuid.uuid4().hex}.tmp")
        try:
            os.replace(path, claim_path)
        except FileNotFoundError:
            return None
        try:
            record = read_json_dict(claim_path)
        finally:
            claim_path.unlink(missing_ok=True)
        if record is None or _is_expired(record, time.time()):
            return None
        return record
