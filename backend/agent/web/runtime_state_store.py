"""Cross-worker file-backed runtime state for SSE streams, stop signals, and owners.

Follows the DiskShareStore atomic write pattern (temp file + os.replace) so
multi-worker Uvicorn deployments share active stream status, stop requests, and
session owner keys without split-brain 404/not_found responses.
"""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Optional

DEFAULT_ACTIVE_STREAM_TTL_SECONDS = 1800.0
DEFAULT_SESSION_OWNER_TTL_SECONDS = 3600.0
DEFAULT_STOP_SIGNAL_TTL_SECONDS = 300.0

_LOCAL_LOCK = threading.RLock()


def resolve_runtime_state_dir() -> Path:
    """Resolve the shared runtime state directory dynamically."""
    env_dir = (os.getenv("AGENT_RUNTIME_STATE_DIR") or "").strip()
    if env_dir:
        return Path(env_dir)
    docker_data = Path("/app/data")
    if docker_data.is_dir():
        return docker_data / "agent_runtime"
    return Path(tempfile.gettempdir()) / "cococv_agent_runtime"


def _conversation_digest(conversation_id: str) -> str:
    return hashlib.sha256(conversation_id.encode("utf-8")).hexdigest()


def atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    """Write JSON atomically using mkstemp + os.replace in the same directory."""
    base = path.parent
    base.mkdir(parents=True, exist_ok=True)
    encoded = json.dumps(payload, ensure_ascii=False)
    fd, tmp_name = tempfile.mkstemp(
        prefix=f".{path.stem}_",
        suffix=".tmp",
        dir=str(base),
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(encoded)
            fh.flush()
        os.replace(tmp_path, path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def read_json_dict(path: Path) -> Optional[dict[str, Any]]:
    if not path.is_file():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return payload if isinstance(payload, dict) else None


def _is_expired(payload: Optional[dict[str, Any]], *, now: float, default_ttl: float) -> bool:
    if not payload:
        return True
    try:
        updated_at = float(payload.get("updated_at") or payload.get("requested_at") or payload.get("created_at") or 0.0)
        ttl = float(payload.get("ttl_seconds") or default_ttl)
    except (TypeError, ValueError):
        return True
    if updated_at <= 0.0 or ttl <= 0.0:
        return True
    return (now - updated_at) > ttl


def _stream_path(conversation_id: str) -> Path:
    return resolve_runtime_state_dir() / "streams" / f"{_conversation_digest(conversation_id)}.json"


def _stop_path(conversation_id: str) -> Path:
    return resolve_runtime_state_dir() / "stops" / f"{_conversation_digest(conversation_id)}.json"


def _owner_path(conversation_id: str) -> Path:
    return resolve_runtime_state_dir() / "owners" / f"{_conversation_digest(conversation_id)}.json"


def register_session_owner(
    conversation_id: str,
    owner_key: Optional[str],
    *,
    ttl_seconds: float = DEFAULT_SESSION_OWNER_TTL_SECONDS,
) -> None:
    if not conversation_id or not owner_key:
        return
    now = time.time()
    payload = {
        "conversation_id": conversation_id,
        "owner_key": owner_key,
        "updated_at": now,
        "ttl_seconds": float(ttl_seconds),
    }
    with _LOCAL_LOCK:
        atomic_write_json(_owner_path(conversation_id), payload)


def get_session_owner(conversation_id: str) -> Optional[str]:
    if not conversation_id:
        return None
    path = _owner_path(conversation_id)
    now = time.time()
    payload = read_json_dict(path)
    if payload is None:
        return None
    if _is_expired(payload, now=now, default_ttl=DEFAULT_SESSION_OWNER_TTL_SECONDS):
        path.unlink(missing_ok=True)
        return None
    owner = payload.get("owner_key")
    return str(owner) if isinstance(owner, str) and owner else None


def clear_session_owner(conversation_id: str) -> bool:
    if not conversation_id:
        return False
    path = _owner_path(conversation_id)
    existed = path.is_file()
    path.unlink(missing_ok=True)
    return existed


def register_active_stream(
    conversation_id: str,
    stream_token: str,
    *,
    owner_key: Optional[str] = None,
    ttl_seconds: float = DEFAULT_ACTIVE_STREAM_TTL_SECONDS,
) -> None:
    if not conversation_id or not stream_token:
        return
    now = time.time()
    with _LOCAL_LOCK:
        # Preserve live token-scoped stop signals (both for current stream_token
        # and for an older stream_token still shutting down during session_switch).
        stop_file = _stop_path(conversation_id)
        if stop_file.is_file():
            stop_payload = read_json_dict(stop_file)
            if (
                stop_payload is None
                or _is_expired(
                    stop_payload,
                    now=now,
                    default_ttl=DEFAULT_STOP_SIGNAL_TTL_SECONDS,
                )
                or stop_payload.get("stream_token") is None
            ):
                stop_file.unlink(missing_ok=True)
        atomic_write_json(
            _stream_path(conversation_id),
            {
                "conversation_id": conversation_id,
                "stream_token": stream_token,
                "owner_key": owner_key,
                "started_at": now,
                "updated_at": now,
                "ttl_seconds": float(ttl_seconds),
            },
        )
        if owner_key:
            register_session_owner(conversation_id, owner_key)


def touch_active_stream(
    conversation_id: str,
    stream_token: str,
    *,
    ttl_seconds: float = DEFAULT_ACTIVE_STREAM_TTL_SECONDS,
) -> None:
    if not conversation_id or not stream_token:
        return
    path = _stream_path(conversation_id)
    with _LOCAL_LOCK:
        existing = read_json_dict(path)
        if not existing or existing.get("stream_token") != stream_token:
            return
        existing["updated_at"] = time.time()
        existing["ttl_seconds"] = float(ttl_seconds)
        atomic_write_json(path, existing)


def get_active_stream(conversation_id: str) -> Optional[dict[str, Any]]:
    if not conversation_id:
        return None
    path = _stream_path(conversation_id)
    payload = read_json_dict(path)
    if payload is None:
        return None
    if _is_expired(payload, now=time.time(), default_ttl=DEFAULT_ACTIVE_STREAM_TTL_SECONDS):
        path.unlink(missing_ok=True)
        return None
    return payload


def has_active_stream(conversation_id: str) -> bool:
    return get_active_stream(conversation_id) is not None


def clear_active_stream(conversation_id: str, stream_token: Optional[str] = None) -> bool:
    if not conversation_id:
        return False
    stream_file = _stream_path(conversation_id)
    stop_file = _stop_path(conversation_id)
    with _LOCAL_LOCK:
        stop_existing = read_json_dict(stop_file)
        if stream_token is not None:
            existing = read_json_dict(stream_file)
            if existing and existing.get("stream_token") not in (None, stream_token):
                if stop_existing and stop_existing.get("stream_token") == stream_token:
                    stop_file.unlink(missing_ok=True)
                return False
        existed = stream_file.is_file()
        stream_file.unlink(missing_ok=True)
        if stream_token is None or not stop_existing or stop_existing.get("stream_token") in (None, stream_token):
            stop_file.unlink(missing_ok=True)
        return existed


def request_stop(
    conversation_id: str,
    *,
    reason: str = "manual",
    stream_token: Optional[str] = None,
    ttl_seconds: float = DEFAULT_STOP_SIGNAL_TTL_SECONDS,
) -> bool:
    """Persist a cross-worker stop signal if an active stream exists (or token supplied)."""
    if not conversation_id:
        return False
    with _LOCAL_LOCK:
        active = get_active_stream(conversation_id)
        if active is None and stream_token is None:
            return False
        target_token = stream_token if stream_token is not None else (active or {}).get("stream_token")
        now = time.time()
        atomic_write_json(
            _stop_path(conversation_id),
            {
                "conversation_id": conversation_id,
                "stream_token": target_token,
                "reason": reason,
                "requested_at": now,
                "updated_at": now,
                "ttl_seconds": float(ttl_seconds),
            },
        )
        return True


def get_stop_reason(
    conversation_id: str,
    *,
    stream_token: Optional[str] = None,
) -> Optional[str]:
    if not conversation_id:
        return None
    path = _stop_path(conversation_id)
    if not path.is_file():
        return None
    payload = read_json_dict(path)
    if payload is None:
        return None
    if _is_expired(payload, now=time.time(), default_ttl=DEFAULT_STOP_SIGNAL_TTL_SECONDS):
        path.unlink(missing_ok=True)
        return None
    target_token = payload.get("stream_token")
    if stream_token is not None and target_token not in (None, stream_token):
        return None
    reason = payload.get("reason")
    return str(reason) if isinstance(reason, str) and reason else "manual"


def clear_session_runtime_state(conversation_id: str) -> bool:
    """Remove stream/stop/owner markers when a session is explicitly discarded."""
    if not conversation_id:
        return False
    with _LOCAL_LOCK:
        active = get_active_stream(conversation_id)
        if active is not None:
            request_stop(
                conversation_id,
                reason="session_switch",
                stream_token=active.get("stream_token"),
            )
        removed_stream = _stream_path(conversation_id).is_file()
        _stream_path(conversation_id).unlink(missing_ok=True)
        removed_owner = clear_session_owner(conversation_id)
        return removed_stream or removed_owner
