"""Tests for Issue #81: 25s SSE heartbeat & cross-worker stop/session/approval state."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from backend.main import app  # noqa: E402 — ensures backend/ is on sys.path before unprefixed imports

import backend.agent.approval as approval_store
import backend.agent.pi_core.stream as pi_stream
import backend.agent.web.routes.stream as stream_route
import backend.middleware.auth as backend_auth_mod
import backend.services.ai_guard as ai_guard
import backend.services.runtime_features as runtime_features
import middleware.auth as mw_auth_mod
from backend.agent.cltp.storage.conversation_storage import FileConversationStorage
from backend.agent.memory.conversation_manager import ConversationManager
from backend.agent.pi_core.metrics import metrics_registry
from backend.agent.pi_core.types import AssistantChunk, ModelTurn
from backend.agent.schema import Memory
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.web import runtime_state_store, session_manager
from backend.agent.web.streaming.agent_stream import StreamProcessor


@pytest.fixture(autouse=True)
def _isolated_multiworker_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("AGENT_RUNTIME_STATE_DIR", str(tmp_path / "shared_runtime"))
    monkeypatch.setattr(runtime_features, "ROOT_DIR", tmp_path)
    runtime_features.reset_runtime_features_cache()
    ai_guard.reset_ai_guard()
    metrics_registry.reset()
    session_manager._active_sessions.clear()
    ResumeDataStore._data_by_session.clear()
    ResumeDataStore._meta_by_session.clear()
    ResumeDataStore._jd_by_session.clear()
    ResumeDataStore._shared_state_by_session.clear()
    ResumeDataStore._progress_by_session.clear()

    conv_dir = tmp_path / "conversations"
    isolated_storage = FileConversationStorage(
        base_dir=str(conv_dir),
        durable_root=str(conv_dir / ".durable"),
    )
    monkeypatch.setattr(stream_route, "storage", isolated_storage)
    monkeypatch.setattr(
        stream_route,
        "conversation_manager",
        ConversationManager(storage=isolated_storage),
    )

    async def _anon_user():
        return None

    for mod in (mw_auth_mod, backend_auth_mod):
        app.dependency_overrides[mod.get_current_user_optional] = _anon_user

    try:
        yield tmp_path
    finally:
        app.dependency_overrides.clear()
        session_manager._active_sessions.clear()
        metrics_registry.reset()
        runtime_features.reset_runtime_features_cache()
        ai_guard.reset_ai_guard()


class _SlowAgentRuntime:
    def __init__(self, *, session_id=None, **_kwargs) -> None:
        self.session_id = session_id
        self.agent_name = "ResumeAgent"
        self.memory = Memory()
        self.system_prompt = "sys"
        self.available_tools = SimpleNamespace(to_params=lambda: [])
        self.tool_choices = "auto"
        self.llm = SimpleNamespace(model="deepseek-flash", base_url="https://api.deepseek.com", api_key="sk-srv", extra_body=None)
        self._chat_history = None
        self._conversation_state = SimpleNamespace(update_resume_loaded=lambda _f: None)

    async def prepare_turn(self, _user_message: str) -> None:
        return None


def _parse_sse(chunks: list[str]) -> list[dict]:
    events = []
    for block in "".join(chunks).split("\n\n"):
        lines = [ln for ln in block.splitlines() if ln.startswith("data:")]
        if lines:
            events.append(json.loads("\n".join(ln[5:].lstrip() for ln in lines)))
    return events


def test_heartbeat_interval_is_25_and_emits_while_idle(monkeypatch: pytest.MonkeyPatch):
    assert stream_route.HEARTBEAT_INTERVAL == 25

    monkeypatch.setattr(stream_route, "HEARTBEAT_INTERVAL", 0.04)
    monkeypatch.setattr(stream_route, "ResumeAgentRuntime", _SlowAgentRuntime)

    async def _delayed_model(_agent, _messages):
        await asyncio.sleep(0.14)
        yield AssistantChunk(kind="text_delta", content="done")
        yield AssistantChunk(
            kind="done",
            turn=ModelTurn(content="done", stop_reason="stop"),
        )

    monkeypatch.setattr(pi_stream, "stream_resume_model", _delayed_model)

    async def _run():
        gen = stream_route._stream_event_generator(
            conversation_id="conv-hb-1",
            prompt="hi",
            user=None,
            owner_key="anon:tok-hb",
        )
        return [chunk async for chunk in gen]

    chunks = asyncio.run(_run())
    events = _parse_sse(chunks)
    heartbeats = [e for e in events if e["type"] == "heartbeat"]
    answers = [e for e in events if e["type"] == "answer"]
    assert len(heartbeats) >= 2
    assert any(a["data"]["data"]["content"] == "done" for a in answers)


def test_cross_worker_stop_signaling_stops_remote_stream_without_not_found(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(stream_route, "ResumeAgentRuntime", _SlowAgentRuntime)

    async def _run_cross_worker_test():
        model_started = asyncio.Event()
        never_ends = asyncio.Event()

        async def _blocking_model(_agent, _messages):
            model_started.set()
            await never_ends.wait()
            yield AssistantChunk(
                kind="done",
                turn=ModelTurn(content="unreachable", stop_reason="stop"),
            )

        monkeypatch.setattr(pi_stream, "stream_resume_model", _blocking_model)

        conv_id = "conv-multiworker-stop-1"
        owner = "anon:tok-worker-a"
        worker1_processor = StreamProcessor()
        monkeypatch.setattr(stream_route, "stream_processor", worker1_processor)

        collected: list[str] = []

        async def _consume_worker1():
            gen = stream_route._stream_event_generator(
                conversation_id=conv_id,
                prompt="long running",
                user=None,
                owner_key=owner,
                stream_token="tok-stream-1",
            )
            async for chunk in gen:
                collected.append(chunk)

        worker1_task = asyncio.create_task(_consume_worker1())
        await asyncio.wait_for(model_started.wait(), timeout=2.0)

        # Simulate Worker 2: completely separate StreamProcessor and empty local session_manager!
        worker2_processor = StreamProcessor()
        monkeypatch.setattr(stream_route, "stream_processor", worker2_processor)
        saved_sessions = dict(session_manager._active_sessions)
        session_manager._active_sessions.clear()

        try:
            # Cross-owner stop on Worker 2 must return 403 and NOT stop Worker 1
            wrong_req = SimpleNamespace(
                headers={"X-Anon-Session-Token": "tok-intruder"},
                client=SimpleNamespace(host="127.0.0.1"),
                app=app,
            )
            with pytest.raises(Exception) as exc_info:
                await stream_route.stop_stream(conv_id, wrong_req, current_user=None)
            assert getattr(exc_info.value, "status_code", None) == 403
            assert not worker1_task.done()

            # Matching owner stop on Worker 2 must return "stopped" (NOT "not_found")
            ok_req = SimpleNamespace(
                headers={"X-Anon-Session-Token": "tok-worker-a"},
                client=SimpleNamespace(host="127.0.0.1"),
                app=app,
            )
            stop_res = await stream_route.stop_stream(conv_id, ok_req, current_user=None)
            assert stop_res == {"status": "stopped", "conversation_id": conv_id}

            await asyncio.wait_for(worker1_task, timeout=2.0)
        finally:
            session_manager._active_sessions.update(saved_sessions)
            if not worker1_task.done():
                worker1_task.cancel()
                await asyncio.gather(worker1_task, return_exceptions=True)

        events = _parse_sse(collected)
        types = [e["type"] for e in events]
        assert "system" in types
        assert "done" in types
        assert runtime_state_store.has_active_stream(conv_id) is False

        # After stream ends, subsequent stop returns not_found
        after_req = SimpleNamespace(
            headers={"X-Anon-Session-Token": "tok-worker-a"},
            client=SimpleNamespace(host="127.0.0.1"),
            app=app,
        )
        after_res = await stream_route.stop_stream(conv_id, after_req, current_user=None)
        assert after_res == {"status": "not_found", "conversation_id": conv_id}

    asyncio.run(_run_cross_worker_test())


def test_cross_worker_session_clear_and_approval_store_atomic(tmp_path: Path):
    client = TestClient(app)
    conv_id = "conv-worker-clear-1"
    runtime_state_store.register_active_stream(
        conv_id,
        "stream-tok-1",
        owner_key="anon:tok-owner",
    )

    # Simulate Worker 2 with empty local session_manager clearing Worker 1's session
    assert session_manager.get_session(conv_id) is None
    assert (
        client.delete(
            f"/api/agent/stream/session/{conv_id}",
            headers={"X-Anon-Session-Token": "tok-other"},
        ).status_code
        == 403
    )
    cleared = client.delete(
        f"/api/agent/stream/session/{conv_id}",
        headers={"X-Anon-Session-Token": "tok-owner"},
    )
    assert cleared.status_code == 200
    assert cleared.json() == {"status": "cleared", "conversation_id": conv_id}
    assert runtime_state_store.get_session_owner(conv_id) is None

    # Cross-worker file-backed approval store: create, supersede, atomic pop, replay 404
    appr_old = approval_store.create(
        session_id="conv-appr-mw",
        user_id=None,
        tool_name="send_email",
        args={"to_email": "old@example.com"},
        owner_key="anon:tok-appr",
    )
    appr_new = approval_store.create(
        session_id="conv-appr-mw",
        user_id=None,
        tool_name="send_email",
        args={"to_email": "new@example.com"},
        owner_key="anon:tok-appr",
    )
    assert approval_store.get_valid(appr_old) is None
    assert approval_store.get_valid(appr_new) is not None

    approvals_dir = tmp_path / "shared_runtime" / "approvals"
    assert list(approvals_dir.glob("*.tmp")) == []
    assert (approvals_dir / f"{appr_new}.json").is_file()

    # Worker 2 handles POST /api/agent/approval seamlessly
    res = client.post(
        "/api/agent/approval",
        headers={"X-Anon-Session-Token": "tok-appr"},
        json={"approval_id": appr_new, "action": "cancel"},
    )
    assert res.status_code == 200
    assert res.json()["ok"] is True

    # Replay from any worker returns 404
    replay = client.post(
        "/api/agent/approval",
        headers={"X-Anon-Session-Token": "tok-appr"},
        json={"approval_id": appr_new, "action": "cancel"},
    )
    assert replay.status_code == 404


def test_real_subprocess_cross_process_state_sharing(tmp_path: Path):
    """Verify two completely separate Python processes share approval & stop markers on disk."""
    import os
    import subprocess
    import sys

    repo_root = Path(__file__).resolve().parents[2]
    env = dict(os.environ)
    env["AGENT_RUNTIME_STATE_DIR"] = str(tmp_path / "shared_runtime")
    env["PYTHONPATH"] = str(repo_root)

    child_code = (
        "from backend.agent import approval\n"
        "from backend.agent.web import runtime_state_store\n"
        "appr_id = approval.create('conv-sub-1', None, 'send_email', {'x': 1}, owner_key='anon:tok-sub')\n"
        "runtime_state_store.register_active_stream('conv-sub-1', 'st-sub-1', owner_key='anon:tok-sub')\n"
        "print(appr_id)\n"
    )
    proc = subprocess.run(
        [sys.executable, "-c", child_code],
        cwd=str(repo_root),
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    child_appr_id = proc.stdout.strip().splitlines()[-1]
    assert child_appr_id.startswith("appr_")

    client = TestClient(app)
    # Parent worker stops child's stream -> "stopped" (not "not_found")
    stop_resp = client.post(
        "/api/agent/stream/stop/conv-sub-1",
        headers={"X-Anon-Session-Token": "tok-sub"},
    )
    assert stop_resp.status_code == 200
    assert stop_resp.json() == {"status": "stopped", "conversation_id": "conv-sub-1"}
    assert runtime_state_store.get_stop_reason("conv-sub-1", stream_token="st-sub-1") == "manual"

    # Parent worker processes child's approval -> 200, replay -> 404
    appr_resp = client.post(
        "/api/agent/approval",
        headers={"X-Anon-Session-Token": "tok-sub"},
        json={"approval_id": child_appr_id, "action": "cancel"},
    )
    assert appr_resp.status_code == 200
    assert (
        client.post(
            "/api/agent/approval",
            headers={"X-Anon-Session-Token": "tok-sub"},
            json={"approval_id": child_appr_id, "action": "cancel"},
        ).status_code
        == 404
    )


def test_stop_before_generator_start_and_session_switch_token_preservation(
    monkeypatch: pytest.MonkeyPatch,
):
    """Regression for stop-before-generator-start & cross-worker session_switch token preservation."""
    monkeypatch.setattr(stream_route, "ResumeAgentRuntime", _SlowAgentRuntime)
    model_called = False

    async def _fail_if_called(_agent, _messages):
        nonlocal model_called
        model_called = True
        yield AssistantChunk(
            kind="done",
            turn=ModelTurn(content="should not run", stop_reason="stop"),
        )

    monkeypatch.setattr(pi_stream, "stream_resume_model", _fail_if_called)

    # 1. Stop arrives after stream_events registers stream_token, before generator iterates
    async def _run_stop_before_start():
        conv_id = "conv-early-stop-1"
        req = SimpleNamespace(
            headers={"X-Anon-Session-Token": "tok-early"},
            client=SimpleNamespace(host="127.0.0.1"),
            app=app,
        )
        payload = stream_route.StreamRequest(
            conversation_id=conv_id,
            message="hello",
        )
        streaming_resp = await stream_route.stream_events(payload, req, current_user=None)
        stop_res = await stream_route.stop_stream(conv_id, req, current_user=None)
        assert stop_res == {"status": "stopped", "conversation_id": conv_id}

        chunks = [chunk async for chunk in streaming_resp.body_iterator]
        text = "".join(c.decode("utf-8") if isinstance(c, bytes) else c for c in chunks)
        events = _parse_sse([text])
        types = [e["type"] for e in events]
        assert "system" in types
        assert "done" in types
        assert model_called is False
        assert runtime_state_store.has_active_stream(conv_id) is False

    asyncio.run(_run_stop_before_start())

    # 2. session_switch registering new_token preserves old_token's stop signal without stopping new_token
    conv_sw = "conv-switch-preserve-1"
    runtime_state_store.register_active_stream(
        conv_sw, "tok-old", owner_key="anon:tok-sw"
    )
    assert (
        runtime_state_store.request_stop(conv_sw, reason="session_switch") is True
    )
    runtime_state_store.register_active_stream(
        conv_sw, "tok-new", owner_key="anon:tok-sw"
    )
    assert (
        runtime_state_store.get_stop_reason(conv_sw, stream_token="tok-old")
        == "session_switch"
    )
    assert (
        runtime_state_store.get_stop_reason(conv_sw, stream_token="tok-new")
        is None
    )

    # Old stream cleanup must not erase new stream, and cleans up old stop file
    assert (
        runtime_state_store.clear_active_stream(conv_sw, stream_token="tok-old")
        is False
    )
    active = runtime_state_store.get_active_stream(conv_sw)
    assert active is not None and active["stream_token"] == "tok-new"
    assert (
        runtime_state_store.get_stop_reason(conv_sw, stream_token="tok-old")
        is None
    )
