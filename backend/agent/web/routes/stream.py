"""SSE Stream route for agent interaction.

This module provides:
- POST /stream: SSE endpoint for streaming agent responses
- Heartbeat mechanism for keeping connection alive
- StreamEvent -> SSE 对外协议（前端再适配为 CLTP chunk）
"""

from __future__ import annotations

import asyncio
import copy
from dataclasses import dataclass
import os
import re
import time
import uuid
from typing import Any, AsyncGenerator, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from openai import PermissionDeniedError
from starlette.concurrency import run_in_threadpool

from backend.agent.config import NetworkConfig, config
from backend.agent.memory.chat_history_manager import ChatHistoryManager
from backend.agent.memory.conversation_manager import ConversationManager
from backend.agent.pi_core.metrics import (
    get_pi_core_metrics,
    get_pi_core_metrics_owner,
    metrics_registry,
)
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.cltp.storage.factory import get_conversation_storage
from backend.agent.schema import Message, Role
from backend.agent.web import runtime_state_store, session_manager
from backend.agent.web.schemas.stream import HeartbeatEvent, SSEEvent, StreamRequest
from backend.agent.web.streaming.agent_stream import StreamProcessor
from backend.agent.web.streaming.events import StreamEvent, SystemEvent
from backend.agent.web.streaming.state_machine import AgentStateMachine
from backend.core.logger import get_logger
from backend.middleware.auth import AppUser, get_current_user_optional
from backend.services.ai_guard import (
    AI_QUOTA_EXHAUSTED_MESSAGE,
    AiQuotaExhaustedError,
    InvalidByokConfigError,
    _resolve_effective_user,
    check_agent_ai_guard,
    handle_upstream_quota_exception,
    is_quota_exhausted_signal,
    redact_secrets,
    validate_byok_base_url,
)

logger = get_logger(__name__)

router = APIRouter(tags=["Agent"])

# Create stream processor for agent execution
stream_processor = StreamProcessor()
storage = get_conversation_storage()
conversation_manager = ConversationManager(storage=storage)

# 允许前端按请求切换的 agent 模型白名单
# 2026-09-16：阿里云百炼欠费(400 Arrearage)，全线迁到 DeepSeek 官方。
# 旧名保留在白名单里只为兼容老会话存下的 model 值，路由表里统一指向新通道。
_ALLOWED_AGENT_MODELS = {
    "deepseek-flash",
    "deepseek-v4-pro",
    # 下面几个是已下线型号，留在白名单只为让老会话能进到归一逻辑，
    # 真正发给上游的名字由 _MODEL_ALIASES 换掉
    "deepseek-v4-flash",
    "qwen-max",
    "claude-sonnet-4-6",
}

# 模型 → LLM 通道路由表（base_url, api_key 环境变量名, extra_body）
# extra_body 随模型走：deepseek-flash 默认开思考模式，会拒绝 tool_choice=required
# （诊断/建议引擎依赖它），必须显式关掉。
# ⚠️ 关思考只认 thinking.type=disabled；DashScope 时代的 enable_thinking=false
# 在 DeepSeek 官方端被静默忽略，照抄会让 tool_choice 继续报错。
_DEEPSEEK_OFFICIAL = "https://api.deepseek.com"
_NO_THINKING = {"thinking": {"type": "disabled"}}
_MODEL_CHANNELS = {
    "deepseek-flash": (_DEEPSEEK_OFFICIAL, "DEEPSEEK_API_KEY", _NO_THINKING),
    "deepseek-v4-pro": (_DEEPSEEK_OFFICIAL, "DEEPSEEK_API_KEY", _NO_THINKING),
}

# 已下线型号 → 当前型号。老会话里存着旧 model 名，原样发给上游会 404，
# 必须在用它之前归一（只改通道不改名是不够的）。
_MODEL_ALIASES = {
    "deepseek-v4-flash": "deepseek-flash",
    "qwen-max": "deepseek-flash",
    "claude-sonnet-4-6": "deepseek-flash",
}

# In-memory session TTL — evict idle agent sessions to cap memory growth
_SESSION_TTL_SECONDS = int(os.getenv("AGENT_SESSION_TTL_SECONDS", "3600"))

# Heartbeat configuration
HEARTBEAT_INTERVAL = 25  # seconds — 低于常见 30-60s 代理空闲超时，留足余量
HEARTBEAT_V2_ENABLED = (
    os.getenv("AGENT_STREAM_HEARTBEAT_V2", "true").strip().lower() != "false"
)

_ANON_TOKEN_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


@dataclass(frozen=True)
class ByokRequestConfig:
    provider: str
    api_key: str
    base_url: str
    model: str


def get_active_agent(conversation_id: str):
    """薄委托，保持 approval 等既有 import 路径可用；实现在 session_manager。"""
    return session_manager.get_active_agent(conversation_id)


def _is_admin(user: Optional[AppUser]) -> bool:
    return user is not None and getattr(user, "role", None) == "admin"


def _extract_anon_token(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    raw = (request.headers.get("X-Anon-Session-Token") or "").strip()
    if not raw:
        return None
    if not _ANON_TOKEN_RE.fullmatch(raw):
        raise HTTPException(status_code=400, detail="无效的匿名会话标识")
    return raw


def _resolve_owner_key(
    user: Optional[AppUser],
    request: Optional[Request] = None,
    *,
    allow_ephemeral: bool = False,
) -> Optional[str]:
    if user is not None:
        return f"user:{user.id}"
    anon_token = _extract_anon_token(request)
    if anon_token:
        return f"anon:{anon_token}"
    if allow_ephemeral:
        return f"anon:ephemeral-{uuid.uuid4().hex}"
    return None


def _sanitize_anonymous_resume_data(resume_data: Optional[dict]) -> Optional[dict]:
    if not isinstance(resume_data, dict):
        return resume_data
    cleaned = copy.deepcopy(resume_data)
    cleaned.pop("user_id", None)
    meta = cleaned.get("_meta")
    if isinstance(meta, dict):
        meta.pop("user_id", None)
    return cleaned


def _normalize_history_messages(
    raw_messages: Optional[list[dict[str, Any]]],
) -> list[Message]:
    if not raw_messages:
        return []
    normalized: list[Message] = []
    for item in raw_messages[-40:]:
        if not isinstance(item, dict):
            continue
        role = str(item.get("role") or "").strip().lower()
        if role not in {"user", "assistant"}:
            continue
        content = item.get("content")
        if content is None:
            continue
        text = content if isinstance(content, str) else str(content)
        if not text.strip():
            continue
        normalized.append(
            Message.user_message(text)
            if role == "user"
            else Message(role=Role.ASSISTANT, content=text)
        )
    return normalized


def _parse_byok_config(request: Request) -> Optional[ByokRequestConfig]:
    api_key = (request.headers.get("X-AI-Api-Key") or "").strip()
    if not api_key:
        return None
    raw_base_url = (request.headers.get("X-AI-Base-Url") or "").strip()
    validated_base_url = validate_byok_base_url(raw_base_url)
    model = (request.headers.get("X-AI-Model") or "").strip()
    if not model:
        raise InvalidByokConfigError("请填写自定义模型名称。")
    provider = (request.headers.get("X-AI-Provider") or "custom").strip() or "custom"
    return ByokRequestConfig(
        provider=provider,
        api_key=api_key,
        base_url=validated_base_url,
        model=model,
    )


def _redact_payload(value: Any, extra_secrets: tuple[str, ...]) -> Any:
    if isinstance(value, str):
        return redact_secrets(value, extra_secrets)
    if isinstance(value, list):
        return [_redact_payload(item, extra_secrets) for item in value]
    if isinstance(value, dict):
        return {k: _redact_payload(v, extra_secrets) for k, v in value.items()}
    return value


def _collect_extra_secrets(
    byok_config: Optional[ByokRequestConfig],
    agent: Any,
) -> tuple[str, ...]:
    candidates: list[str] = []
    if byok_config and byok_config.api_key:
        candidates.append(byok_config.api_key)
    llm_key = getattr(getattr(agent, "llm", None), "api_key", None)
    if isinstance(llm_key, str) and llm_key.strip():
        candidates.append(llm_key.strip())
    env_key = (os.getenv("DEEPSEEK_API_KEY") or "").strip()
    if env_key:
        candidates.append(env_key)
    return tuple(dict.fromkeys(candidates))


def _assert_session_access(
    conversation_id: str,
    user: Optional[AppUser],
    owner_key: Optional[str] = None,
) -> None:
    if _is_admin(user):
        return

    effective_owner = owner_key or (f"user:{user.id}" if user is not None else None)

    persisted_owner = conversation_manager.get_session_owner(conversation_id)
    if persisted_owner is not None:
        if effective_owner != f"user:{persisted_owner}":
            raise HTTPException(status_code=403, detail="无权访问该会话")

    existing_session = session_manager.get_session(conversation_id)
    if existing_session is not None:
        session_owner = existing_session.get("owner_key") or (
            f"user:{existing_session['user_id']}"
            if existing_session.get("user_id")
            else None
        )
        if session_owner is not None and effective_owner != session_owner:
            raise HTTPException(status_code=403, detail="无权访问该会话")

    cross_worker_owner = runtime_state_store.get_session_owner(conversation_id)
    if cross_worker_owner is not None and effective_owner != cross_worker_owner:
        raise HTTPException(status_code=403, detail="无权访问该会话")

    metrics_owner = get_pi_core_metrics_owner(conversation_id)
    if metrics_owner is not None and effective_owner != metrics_owner:
        raise HTTPException(status_code=403, detail="无权访问该会话")


def _apply_llm_settings(
    llm: Any,
    model: str,
    base_url: str,
    api_key: str,
    extra_body: Optional[dict] = None,
) -> None:
    update_fn = getattr(llm, "update_model", None)
    if callable(update_fn):
        update_fn(model, base_url, api_key, extra_body=extra_body)
        return
    llm.model = model
    llm.base_url = base_url
    llm.api_key = api_key
    llm.extra_body = extra_body


def _configure_session_llm(
    session: dict,
    agent: Any,
    *,
    byok_config: Optional[ByokRequestConfig],
    model: Optional[str],
    conversation_id: str,
) -> None:
    llm = getattr(agent, "llm", None)
    if llm is None:
        return

    if "server_llm_defaults" not in session:
        session["server_llm_defaults"] = {
            "model": getattr(llm, "model", None),
            "base_url": getattr(llm, "base_url", None),
            "api_key": getattr(llm, "api_key", None),
            "extra_body": copy.deepcopy(getattr(llm, "extra_body", None)),
        }

    if byok_config is not None:
        extra_body = (
            _NO_THINKING
            if (byok_config.provider == "deepseek" and byok_config.model == "deepseek-flash")
            else None
        )
        current_tuple = (
            getattr(llm, "model", None),
            str(getattr(llm, "base_url", None) or ""),
            getattr(llm, "api_key", None),
        )
        target_tuple = (
            byok_config.model,
            byok_config.base_url,
            byok_config.api_key,
        )
        if session.get("using_byok") is not True or current_tuple != target_tuple:
            logger.info(
                f"[SSE] 启用 BYOK 通道 provider={byok_config.provider} model={byok_config.model} (conv={conversation_id})"
            )
            _apply_llm_settings(
                llm,
                byok_config.model,
                byok_config.base_url,
                byok_config.api_key,
                extra_body=extra_body,
            )
        setattr(llm, "_is_byok", True)
        session["using_byok"] = True
        return

    was_using_byok = bool(session.get("using_byok"))
    setattr(llm, "_is_byok", False)
    session["using_byok"] = False

    defaults = session.get("server_llm_defaults") or {}
    if model and model in _ALLOWED_AGENT_MODELS:
        target_model = _MODEL_ALIASES.get(model, model)
    else:
        target_model = defaults.get("model") or getattr(llm, "model", None)

    should_switch = was_using_byok or (
        bool(model and model in _ALLOWED_AGENT_MODELS)
        and target_model is not None
        and getattr(llm, "model", None) != target_model
    )
    if not should_switch:
        return

    channel = _MODEL_CHANNELS.get(target_model) if target_model else None
    if channel:
        base_url, key_env, channel_extra_body = channel
        api_key = os.getenv(key_env, "").strip()
        if api_key:
            logger.info(
                f"[SSE] 切换/恢复服务端模型 {getattr(llm, 'model', None)} -> {target_model} (conv={conversation_id}, channel={base_url})"
            )
            _apply_llm_settings(
                llm,
                target_model,
                base_url,
                api_key,
                extra_body=channel_extra_body,
            )
            return
        if not was_using_byok:
            logger.warning(f"[SSE] 模型 {target_model} 的通道 key {key_env} 未配置，跳过切换")

    if was_using_byok:
        d_model = str(target_model or defaults.get("model") or "")
        d_base = str(defaults.get("base_url") or "")
        d_key = str(defaults.get("api_key") or "")
        d_extra = defaults.get("extra_body")
        logger.info(f"[SSE] BYOK 已关闭，恢复服务端通道 model={d_model} (conv={conversation_id})")
        _apply_llm_settings(llm, d_model, d_base, d_key, extra_body=d_extra)
    elif target_model:
        logger.info(f"[SSE] 切换模型 {getattr(llm, 'model', None)} -> {target_model} (conv={conversation_id})")
        llm.model = target_model


def _get_or_create_session(
    conversation_id: str,
    user: Optional[AppUser],
    resume_path: Optional[str] = None,
    resume_data: Optional[dict] = None,
    *,
    owner_key: Optional[str] = None,
    history_messages: Optional[list[dict[str, Any]]] = None,
) -> dict:
    """Get existing session or create a new one."""
    user_id = user.id if user is not None else None
    is_admin = _is_admin(user)
    effective_owner_key = owner_key or (f"user:{user_id}" if user_id else None)

    if user is None:
        resume_data = _sanitize_anonymous_resume_data(resume_data)
        resume_path = None

    _assert_session_access(conversation_id, user, owner_key=effective_owner_key)

    existing_session = session_manager.get_session(conversation_id)
    if existing_session is not None:
        session_owner = existing_session.get("owner_key") or (
            f"user:{existing_session['user_id']}"
            if existing_session.get("user_id")
            else None
        )
        if not is_admin and session_owner is not None and effective_owner_key != session_owner:
            raise HTTPException(status_code=403, detail="无权访问该会话")
        if user is not None:
            existing_messages = storage.load_messages(
                conversation_id,
                user_id=user.id,
                is_admin=is_admin,
            )
            if not existing_messages:
                logger.info(
                    f"[SSE] Session {conversation_id} exists in memory but file deleted, "
                    "cleaning up and creating new session"
                )
                session_manager.discard_session(conversation_id, clear_resume_data=False)

    if session_manager.get_session(conversation_id) is None:
        from backend.agent.tool.resume_data_store import ResumeDataStore

        agent = None
        chat_history = None
        last_exc: Exception | None = None

        network_config = config.network or NetworkConfig()
        max_retries = network_config.agent_init_max_retries
        retry_delay_base = network_config.agent_init_retry_delay
        retry_backoff = network_config.agent_init_retry_backoff

        for attempt in range(1, max_retries + 1):
            try:
                with network_config.without_proxy():
                    agent = ResumeAgentRuntime(
                        session_id=conversation_id,
                        is_admin=is_admin,
                        user_id=user_id,
                        owner_key=effective_owner_key,
                    )
                if user is not None:
                    chat_history = conversation_manager.get_or_create_history(
                        conversation_id,
                        user_id=user.id,
                        is_admin=is_admin,
                    )
                else:
                    chat_history = ChatHistoryManager(
                        k=30,
                        session_id=conversation_id,
                        storage=None,
                        user_id=None,
                        is_admin=False,
                    )
                break
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    f"[SSE] Agent init failed (attempt {attempt}/{max_retries}): {exc}"
                )
                delay = retry_delay_base * (retry_backoff ** (attempt - 1))
                time.sleep(delay)

        if agent is None or chat_history is None:
            raise last_exc or RuntimeError("Failed to create agent session")

        if hasattr(agent, "_chat_history"):
            agent._chat_history = chat_history

        if resume_data:
            ResumeDataStore.set_data(resume_data, session_id=conversation_id)
            stored_meta = ResumeDataStore._meta_by_session.get(conversation_id, {})
            logger.info(f"[SSE] ResumeDataStore meta after set_data: {stored_meta}")
            if hasattr(agent, "_conversation_state") and agent._conversation_state:
                agent._conversation_state.update_resume_loaded(True)

        session_manager.register_session(
            conversation_id,
            {
                "agent": agent,
                "chat_history": chat_history,
                "resume_path": resume_path,
                "user_id": user_id,
                "owner_key": effective_owner_key,
                "using_byok": False,
            },
        )
        logger.info(f"[SSE] Created new session: {conversation_id}")
    else:
        session_manager.touch(conversation_id)
        session = session_manager.get_session(conversation_id)
        if effective_owner_key and not session.get("owner_key"):
            session["owner_key"] = effective_owner_key
        if resume_path and user is not None:
            session["resume_path"] = resume_path
        if resume_data:
            from backend.agent.tool.resume_data_store import ResumeDataStore

            ResumeDataStore.set_data(resume_data, session_id=conversation_id)
            agent = session.get("agent")
            if (
                agent
                and hasattr(agent, "_conversation_state")
                and agent._conversation_state
            ):
                agent._conversation_state.update_resume_loaded(True)

    session = session_manager.get_session(conversation_id)
    if effective_owner_key:
        runtime_state_store.register_session_owner(conversation_id, effective_owner_key)
        metrics_registry.set_owner(conversation_id, effective_owner_key)

    chat_history = session["chat_history"]
    agent = session["agent"]
    if (
        history_messages
        and chat_history is not None
        and chat_history.message_count == 0
        and len(agent.memory.messages) == 0
    ):
        rehydrated = _normalize_history_messages(history_messages)
        if rehydrated:
            chat_history.k = max(getattr(chat_history, "k", 30), len(rehydrated) + 10)
            chat_history.load_messages(rehydrated)
            logger.info(
                f"[SSE] Rehydrated {len(rehydrated)} client history messages (conv={conversation_id})"
            )

    return session


def clear_active_sessions_for_user(user_id: Optional[str]) -> None:
    """薄委托；session_manager 版本会同步清理 ResumeDataStore（防简历/JD 泄漏）。"""
    session_manager.clear_sessions_for_user(user_id)


def _cleanup_session(conversation_id: str) -> None:
    """Cleanup session after completion（touch-then-sweep TTL 回收，见 session_manager）。"""
    session_manager.evict_idle_sessions(conversation_id, _SESSION_TTL_SECONDS)


async def _stream_event_generator(
    conversation_id: str,
    prompt: str,
    user: Optional[AppUser],
    resume_path: Optional[str] = None,
    resume_data: Optional[dict] = None,
    cursor: Optional[str] = None,
    resume: bool = False,
    model: Optional[str] = None,
    run_id: Optional[str] = None,
    owner_key: Optional[str] = None,
    byok_config: Optional[ByokRequestConfig] = None,
    history_messages: Optional[list[dict[str, Any]]] = None,
    stream_token: Optional[str] = None,
    register_stream: bool = True,
    action: Optional[dict[str, Any]] = None,
) -> AsyncGenerator[str, None]:
    """Generate SSE events from agent execution."""
    canonical_run_id = run_id or f"run_{uuid.uuid4().hex}"
    active_token = stream_token or uuid.uuid4().hex
    event_seq = 0
    extra_secrets: tuple[str, ...] = (
        (byok_config.api_key,) if byok_config and byok_config.api_key else ()
    )
    using_byok = byok_config is not None

    def wrap_event(event_type: str, data: dict) -> SSEEvent:
        nonlocal event_seq
        event_seq += 1
        event_id = f"evt_{uuid.uuid4().hex}"
        safe_data = _redact_payload(data, extra_secrets)
        canonical = {
            "id": event_id,
            "type": event_type,
            "session_id": conversation_id,
            "run_id": canonical_run_id,
            "seq": event_seq,
            "timestamp": time.time(),
            "data": safe_data,
        }
        return SSEEvent(id=event_id, type=event_type, data=canonical)

    def wrap_stream_event(event: StreamEvent) -> SSEEvent:
        nonlocal event_seq
        event_seq += 1
        if extra_secrets or isinstance(event.data, dict):
            event.data = _redact_payload(event.data, extra_secrets)
        event.bind_envelope(run_id=canonical_run_id, seq=event_seq)
        payload = event.to_dict()
        return SSEEvent(id=event.event_id, type=event.event_type.value, data=payload)

    logger.info(
        f"[SSE Generator] Starting generator for conversation: {conversation_id}"
    )
    try:
        if register_stream:
            runtime_state_store.register_active_stream(
                conversation_id,
                active_token,
                owner_key=owner_key,
            )
        session = await run_in_threadpool(
            _get_or_create_session,
            conversation_id,
            user,
            resume_path,
            resume_data,
            owner_key=owner_key,
            history_messages=history_messages,
        )
        agent = session["agent"]
        chat_history = session["chat_history"]

        _configure_session_llm(
            session,
            agent,
            byok_config=byok_config,
            model=model,
            conversation_id=conversation_id,
        )
        extra_secrets = _collect_extra_secrets(byok_config, agent)
        logger.info("[SSE Generator] Session created/retrieved successfully")

        state_machine = AgentStateMachine(conversation_id)
        state_machine.set_extra_secrets(extra_secrets)
        state_machine.set_using_byok(using_byok)
        state_machine.set_stop_probe(
            lambda: runtime_state_store.get_stop_reason(
                conversation_id, stream_token=active_token
            )
        )

        last_emit_time = time.time()
        last_agent_event_time = time.time()

        # If a stop request arrived between HTTP stream registration and generator start,
        # short-circuit cleanly before starting the agent loop.
        early_stop_reason = runtime_state_store.get_stop_reason(
            conversation_id,
            stream_token=active_token,
        )
        if early_stop_reason:
            state_machine.request_stop(reason=early_stop_reason)
            early_stop_msg = (
                "Execution stopped due to session switch"
                if early_stop_reason == "session_switch"
                else "Execution stopped by user"
            )
            yield wrap_stream_event(
                SystemEvent(
                    message=early_stop_msg,
                    level="info",
                    session_id=conversation_id,
                )
            ).to_sse_format()
            yield wrap_event(
                "status",
                {"content": "cancelled", "conversation_id": conversation_id},
            ).to_sse_format()
            yield wrap_event(
                "done",
                {
                    "conversation_id": conversation_id,
                    "last_emit_seconds_ago": 0.0,
                    "last_agent_event_seconds_ago": 0.0,
                },
            ).to_sse_format()
            return

        logger.info("[SSE Generator] Preparing initial status event")
        status_event = wrap_event(
            "status", {"content": "processing", "conversation_id": conversation_id}
        )
        logger.info("[SSE Generator] Yielding initial status event")
        yield status_event.to_sse_format()
        last_emit_time = time.time()
        logger.info("[SSE Generator] Initial status event yielded successfully")

        existing_messages = chat_history.get_messages()

        if not existing_messages and len(agent.memory.messages) > 0:
            logger.info(
                f"[SSE] Chat history is empty but agent.memory has {len(agent.memory.messages)} messages. "
                "Clearing agent.memory to prevent stale context."
            )
            agent.memory.messages.clear()

        if existing_messages and len(agent.memory.messages) == 0:
            logger.info(
                f"[SSE] Restoring {len(existing_messages)} history messages to agent"
            )
            for msg in existing_messages:
                role_value = (
                    msg.role.value if hasattr(msg.role, "value") else str(msg.role)
                )
                if role_value == "user":
                    agent.memory.add_message(Message.user_message(msg.content))
                elif role_value == "assistant":
                    agent.memory.add_message(
                        Message(
                            role=Role.ASSISTANT,
                            content=msg.content,
                            tool_calls=msg.tool_calls,
                        )
                    )
                elif role_value == "tool":
                    agent.memory.add_message(
                        Message.tool_message(
                            content=msg.content,
                            name=msg.name or "unknown",
                            tool_call_id=msg.tool_call_id or "",
                        )
                    )

        chat_history.add_message(Message(role=Role.USER, content=prompt), persist=False)

        stopped_externally = False
        if HEARTBEAT_V2_ENABLED:
            stream_iterator = stream_processor.start_stream(
                session_id=conversation_id,
                agent=agent,
                state_machine=state_machine,
                event_sender=lambda d: None,
                user_message=prompt,
                chat_history_manager=chat_history,
                **({"action": action} if action is not None else {}),
            ).__aiter__()
            next_event_task = asyncio.create_task(stream_iterator.__anext__())
            heartbeat_task = asyncio.create_task(
                asyncio.sleep(HEARTBEAT_INTERVAL)
            )
            stop_watch_interval = min(0.2, max(0.02, float(HEARTBEAT_INTERVAL)))
            stop_watch_task = asyncio.create_task(asyncio.sleep(stop_watch_interval))

            try:
                while True:
                    done, _ = await asyncio.wait(
                        {next_event_task, heartbeat_task, stop_watch_task},
                        return_when=asyncio.FIRST_COMPLETED,
                    )

                    if stop_watch_task in done:
                        stop_reason = runtime_state_store.get_stop_reason(
                            conversation_id,
                            stream_token=active_token,
                        )
                        if stop_reason:
                            state_machine.request_stop(reason=stop_reason)
                            stopped_externally = True
                            stop_msg = (
                                "Execution stopped due to session switch"
                                if stop_reason == "session_switch"
                                else "Execution stopped by user"
                            )
                            yield wrap_stream_event(
                                SystemEvent(
                                    message=stop_msg,
                                    level="info",
                                    session_id=conversation_id,
                                )
                            ).to_sse_format()
                            yield wrap_event(
                                "status",
                                {"content": "cancelled", "conversation_id": conversation_id},
                            ).to_sse_format()
                            yield wrap_event(
                                "done",
                                {
                                    "conversation_id": conversation_id,
                                    "last_emit_seconds_ago": round(
                                        time.time() - last_emit_time, 3
                                    ),
                                    "last_agent_event_seconds_ago": round(
                                        time.time() - last_agent_event_time, 3
                                    ),
                                },
                            ).to_sse_format()
                            break
                        stop_watch_task = asyncio.create_task(
                            asyncio.sleep(stop_watch_interval)
                        )

                    if heartbeat_task in done:
                        runtime_state_store.touch_active_stream(
                            conversation_id, active_token
                        )
                        yield HeartbeatEvent().to_sse_format()
                        last_emit_time = time.time()
                        heartbeat_task = asyncio.create_task(
                            asyncio.sleep(HEARTBEAT_INTERVAL)
                        )

                    if next_event_task in done:
                        try:
                            item = next_event_task.result()
                        except StopAsyncIteration:
                            break

                        sse_event = wrap_stream_event(item)
                        yield sse_event.to_sse_format()
                        now = time.time()
                        last_emit_time = now
                        last_agent_event_time = now
                        next_event_task = asyncio.create_task(
                            stream_iterator.__anext__()
                        )
            finally:
                for task in (next_event_task, heartbeat_task, stop_watch_task):
                    if not task.done():
                        task.cancel()
                await asyncio.gather(
                    next_event_task,
                    heartbeat_task,
                    stop_watch_task,
                    return_exceptions=True,
                )
                aclose = getattr(stream_iterator, "aclose", None)
                if callable(aclose):
                    try:
                        await aclose()
                    except BaseException as close_exc:
                        logger.debug(f"[SSE] Stream iterator close ignored: {close_exc}")
        else:
            async for event in stream_processor.start_stream(
                session_id=conversation_id,
                agent=agent,
                state_machine=state_machine,
                event_sender=lambda d: None,
                user_message=prompt,
                chat_history_manager=chat_history,
                **({"action": action} if action is not None else {}),
            ):
                sse_event = wrap_stream_event(event)
                yield sse_event.to_sse_format()
                now = time.time()
                last_emit_time = now
                last_agent_event_time = now
                await asyncio.sleep(0)

        if stopped_externally:
            return

        complete_event = wrap_event(
            "status", {"content": "complete", "conversation_id": conversation_id}
        )
        yield complete_event.to_sse_format()
        done_event = wrap_event(
            "done",
            {
                "conversation_id": conversation_id,
                "last_emit_seconds_ago": round(time.time() - last_emit_time, 3),
                "last_agent_event_seconds_ago": round(
                    time.time() - last_agent_event_time, 3
                ),
            },
        )
        yield done_event.to_sse_format()

    except asyncio.CancelledError:
        logger.info(f"[SSE] Stream cancelled for session: {conversation_id}")
        cancel_event = wrap_event(
            "status", {"content": "cancelled", "conversation_id": conversation_id}
        )
        yield cancel_event.to_sse_format()

    except PermissionDeniedError as e:
        safe_err = redact_secrets(str(e), extra_secrets)
        logger.warning(f"[SSE] Model quota/403 for session {conversation_id}: {safe_err}")
        if not using_byok and is_quota_exhausted_signal(
            status_code=getattr(e, "status_code", None),
            error_text=str(e),
        ):
            try:
                handle_upstream_quota_exception(e)
            except AiQuotaExhaustedError:
                pass
            error_payload = {
                "content": AI_QUOTA_EXHAUSTED_MESSAGE,
                "code": "AI_QUOTA_EXHAUSTED",
                "error_code": "AI_QUOTA_EXHAUSTED",
                "error_type": type(e).__name__,
                "error_details": safe_err,
            }
        else:
            error_payload = {
                "content": "模型余额不足，请充值",
                "error_type": type(e).__name__,
                "error_details": safe_err,
            }
        error_event = wrap_event("error", error_payload)
        yield error_event.to_sse_format()

    except Exception as e:
        safe_err = redact_secrets(str(e), extra_secrets)
        if extra_secrets:
            logger.error(f"[SSE] Error in stream for session {conversation_id}: {safe_err}")
        else:
            logger.exception(f"[SSE] Error in stream for session {conversation_id}: {safe_err}")

        if not using_byok and (
            isinstance(e, AiQuotaExhaustedError)
            or is_quota_exhausted_signal(
                status_code=getattr(e, "status_code", None),
                error_text=str(e),
            )
        ):
            try:
                handle_upstream_quota_exception(e)
            except AiQuotaExhaustedError:
                pass
            error_payload = {
                "content": AI_QUOTA_EXHAUSTED_MESSAGE,
                "code": "AI_QUOTA_EXHAUSTED",
                "error_code": "AI_QUOTA_EXHAUSTED",
                "error_type": type(e).__name__,
            }
        elif "proxy" in safe_err.lower() or "connection refused" in safe_err.lower():
            logger.warning(f"[SSE] Proxy connection error detected: {safe_err}")
            error_payload = {
                "content": "网络连接失败：请检查代理配置或网络连接",
                "error_type": type(e).__name__,
                "error_details": "代理连接失败可能导致 Agent 初始化失败",
            }
        elif (
            "403" in safe_err
            or "free tier" in safe_err.lower()
            or "FreeTierOnly" in safe_err
        ):
            error_payload = {
                "content": "余额不足，请充值",
                "error_type": type(e).__name__,
                "error_details": safe_err,
            }
        else:
            error_payload = {"content": safe_err, "error_type": type(e).__name__}
        error_event = wrap_event("error", error_payload)
        yield error_event.to_sse_format()

    except BaseException as base_exc:
        if isinstance(base_exc, (SystemExit, KeyboardInterrupt)):
            raise
        safe_exc = redact_secrets(str(base_exc), extra_secrets)
        logger.error(
            f"[SSE] BaseException/TaskGroup failure for session {conversation_id}: {safe_exc}"
        )
        cancel_event = wrap_event(
            "status", {"content": "cancelled", "conversation_id": conversation_id}
        )
        yield cancel_event.to_sse_format()

    finally:
        runtime_state_store.clear_active_stream(conversation_id, stream_token=active_token)
        _cleanup_session(conversation_id)


@router.post("/stream")
async def stream_events(
    payload: StreamRequest,
    request: Request,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
) -> StreamingResponse:
    """SSE streaming endpoint for agent interaction."""
    effective_user = await _resolve_effective_user(request, current_user)
    owner_key = _resolve_owner_key(effective_user, request, allow_ephemeral=True)

    conversation_id = payload.conversation_id or str(uuid.uuid4())
    prompt = payload.prompt or payload.message
    if not prompt:
        raise HTTPException(status_code=422, detail="Missing prompt/message")

    _assert_session_access(conversation_id, effective_user, owner_key=owner_key)

    byok_config = _parse_byok_config(request)
    check_agent_ai_guard(
        request,
        effective_user,
        using_byok=byok_config is not None,
    )

    user_label = effective_user.id if effective_user is not None else owner_key
    logger.info(
        f"[SSE] Starting stream for conversation: {conversation_id} owner={user_label} byok={byok_config is not None}"
    )

    has_local_active = stream_processor.has_active_stream(conversation_id)
    has_remote_active = runtime_state_store.has_active_stream(conversation_id)
    if has_local_active or has_remote_active:
        logger.info(
            f"[SSE] Active stream found for {conversation_id}, stopping it first (reason: session_switch)"
        )
        if effective_user is not None:
            try:
                from backend.agent.tool.resume_data_store import ResumeDataStore

                if ResumeDataStore.persist_data(conversation_id):
                    logger.info(
                        f"[SSE] Persisted resume before stopping stream (conv={conversation_id})"
                    )
            except Exception:
                logger.warning(
                    f"[SSE] Failed to persist before session_switch (conv={conversation_id})"
                )
        if has_local_active:
            await stream_processor.stop_stream(conversation_id, reason="session_switch")
        runtime_state_store.request_stop(conversation_id, reason="session_switch")
        await asyncio.sleep(0.3)

    if payload.resume:
        logger.info(
            f"[SSE] Resume requested for conversation: {conversation_id} cursor={payload.cursor}"
        )
    logger.info(f"[SSE] Prompt: {prompt[:100]}...")

    effective_resume_data = (
        payload.resume_data
        if effective_user is not None
        else _sanitize_anonymous_resume_data(payload.resume_data)
    )
    effective_resume_path = payload.resume_path if effective_user is not None else None

    if effective_resume_data:
        rd = effective_resume_data
        resume_id = (
            rd.get("resume_id")
            or rd.get("id")
            or (rd.get("_meta") or {}).get("resume_id")
        )
        rd_user_id = rd.get("user_id") or (rd.get("_meta") or {}).get("user_id")
        logger.info(
            f"[SSE] resume_data metadata: resume_id={resume_id}, user_id={rd_user_id}"
        )
    else:
        logger.warning("[SSE] No resume_data provided in request")

    stream_token = uuid.uuid4().hex
    runtime_state_store.register_active_stream(
        conversation_id,
        stream_token,
        owner_key=owner_key,
    )
    if owner_key:
        metrics_registry.set_owner(conversation_id, owner_key)

    return StreamingResponse(
        _stream_event_generator(
            conversation_id=conversation_id,
            prompt=prompt,
            user=effective_user,
            resume_path=effective_resume_path,
            resume_data=effective_resume_data,
            cursor=payload.cursor,
            resume=bool(payload.resume),
            model=payload.model,
            run_id=payload.run_id,
            owner_key=owner_key,
            byok_config=byok_config,
            history_messages=payload.history_messages,
            stream_token=stream_token,
            register_stream=False,
            action=payload.action,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "*",
        },
    )


@router.post("/stream/stop/{conversation_id}")
async def stop_stream(
    conversation_id: str,
    request: Request,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
) -> dict:
    """Stop an active stream (in-process or across workers)."""
    effective_user = await _resolve_effective_user(request, current_user)
    owner_key = _resolve_owner_key(effective_user, request, allow_ephemeral=False)

    client_host = request.client.host if request.client else "unknown"
    user_agent = request.headers.get("user-agent", "unknown")
    logger.info(f"[SSE] Stop request for {conversation_id} from {client_host} (UA: {user_agent})")

    _assert_session_access(conversation_id, effective_user, owner_key=owner_key)

    local_stopped = await stream_processor.stop_stream(conversation_id)
    remote_stopped = runtime_state_store.request_stop(conversation_id, reason="manual")

    if local_stopped or remote_stopped:
        logger.info(f"[SSE] Stopped stream for conversation: {conversation_id}")
        return {"status": "stopped", "conversation_id": conversation_id}
    logger.warning(f"[SSE] Stop requested for non-active stream: {conversation_id}")
    return {"status": "not_found", "conversation_id": conversation_id}


@router.get("/stream/metrics")
async def stream_metrics(
    request: Request,
    conversation_id: Optional[str] = None,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
) -> dict:
    """Return bounded Pi Core rollout metrics for operators."""
    effective_user = await _resolve_effective_user(request, current_user)
    if conversation_id:
        owner_key = _resolve_owner_key(effective_user, request, allow_ephemeral=False)
        _assert_session_access(conversation_id, effective_user, owner_key=owner_key)
        return {
            "conversation_id": conversation_id,
            "metrics": get_pi_core_metrics(conversation_id),
        }
    if not _is_admin(effective_user):
        raise HTTPException(status_code=403, detail="仅管理员可查看聚合指标")
    return {"metrics": get_pi_core_metrics()}


@router.delete("/stream/session/{conversation_id}")
async def clear_session(
    conversation_id: str,
    request: Request,
    current_user: Optional[AppUser] = Depends(get_current_user_optional),
) -> dict:
    """Clear a conversation session."""
    effective_user = await _resolve_effective_user(request, current_user)
    owner_key = _resolve_owner_key(effective_user, request, allow_ephemeral=False)

    _assert_session_access(conversation_id, effective_user, owner_key=owner_key)

    local_cleared = session_manager.discard_session(conversation_id)
    remote_cleared = runtime_state_store.clear_session_runtime_state(conversation_id)
    metrics_registry.clear_owner(conversation_id)
    if local_cleared or remote_cleared:
        logger.info(f"[SSE] Cleared session: {conversation_id}")
        return {"status": "cleared", "conversation_id": conversation_id}
    logger.info(f"[SSE] Session not found (already cleared): {conversation_id}")
    return {"status": "not_found", "conversation_id": conversation_id}
