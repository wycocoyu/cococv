"""Deterministic regressions for Pi-Core turn, context and persistence boundaries."""

import asyncio
import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from backend.agent.llm import LLM
from backend.agent.memory import Intent
from backend.agent.pi_core import stream as pi_stream
from backend.agent.pi_core.context import CompactionPolicy, transform_context
from backend.agent.pi_core.loop import run_agent_loop
from backend.agent.pi_core.resume_adapter import (
    append_core_messages_to_memory,
    build_resume_hooks,
    execute_resume_tool,
    stream_resume_model,
    to_core_messages,
)
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.pi_core.types import (
    AgentMessage,
    AssistantChunk,
    ModelTurn,
    RuntimeToolResult,
    ToolCall,
)
from backend.agent.schema import Memory, Message, Role, ToolCall as LegacyToolCall
from backend.agent.tool.base import ToolResult as DomainToolResult
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.web.streaming.state_machine import AgentStateMachine


@pytest.fixture(autouse=True)
def isolated_store(monkeypatch):
    for name in (
        "_data_by_session",
        "_shared_state_by_session",
        "_meta_by_session",
        "_jd_by_session",
        "_progress_by_session",
    ):
        monkeypatch.setattr(ResumeDataStore, name, {})
    monkeypatch.setattr(ResumeDataStore, "_data", None)


@pytest.fixture
def runtime_factory(monkeypatch, request):
    def offline_llm(*args, **kwargs):
        # A real LLM type satisfies domain validation without constructing clients.
        llm = object.__new__(LLM)
        llm.model = "deepseek-test"
        llm.extra_body = {"thinking": {"type": "enabled"}, "custom": True}
        llm._is_byok = False
        llm.ask = AsyncMock(side_effect=AssertionError("No external LLM calls"))
        llm.ask_tool_stream = AsyncMock(
            side_effect=AssertionError("No external LLM calls")
        )
        return llm

    monkeypatch.setattr(LLM, "create_isolated", offline_llm)

    def make(*, compound_hint=False):
        runtime = ResumeAgentRuntime(session_id=request.node.name, llm=offline_llm())
        domain = runtime.domain_agent
        domain._intent_router.decide = AsyncMock(
            return_value=SimpleNamespace(
                intent=Intent.UNKNOWN,
                intent_source="test",
                compound_hint=compound_hint,
            )
        )
        return runtime

    return make


def _resume(name="Alpha", resume_id="resume-a"):
    return {
        "resume_id": resume_id,
        "basic": {"name": name},
        "experience": [{"company": "Example", "details": "Original achievement"}],
    }


@pytest.mark.parametrize("next_query", ["谢谢", "查看简历内容"])
def test_single_apply_resets_only_on_new_real_user_turn(runtime_factory, next_query):
    runtime = runtime_factory()
    domain = runtime.domain_agent
    ResumeDataStore.set_data(_resume(), domain.session_id)
    domain._shared_state.update(
        {
            "resume_diagnosis_completed_for": "resume-a",
            "resume_guidance_assessment": {
                "details": {
                    "suggestions": [
                        {
                            "section": "experience",
                            "title": "Clarify achievement",
                            "status": "proposed",
                            "proposed": "A clearer achievement",
                        }
                    ]
                }
            },
        }
    )
    # Card action sets single-apply state for the current user turn.
    query = "按建议第1条修改：Clarify achievement"
    card_action = {"type": "apply_suggestion", "index": 1}
    domain.memory.add_message(Message.user_message(query))
    asyncio.run(runtime.prepare_turn(query, action=card_action))
    assert domain._turn.diagnosis_apply_single == 1
    assert "只改这一条建议" in runtime.get_system_prompt()

    pending = {"path": "basic.name", "value": "Pending"}
    patch = {"patch_id": "queued"}
    domain._turn.pending_edit_tool_call = pending
    domain._turn.finish_after_load_resume_tool = True
    domain.queue_resume_patch(patch)
    domain.memory.add_message(Message.assistant_message("处理中"))
    domain.memory.add_message(Message.user_message("## 用户输入\n意图识别结果"))
    domain._sync_turn_read_only_flag(query, action=card_action)
    assert domain._turn.diagnosis_apply_single == 1
    assert domain._turn.pending_edit_tool_call is pending
    assert domain._turn.finish_after_load_resume_tool is True
    assert domain._turn.pending_resume_patches == [patch]

    domain.memory.add_message(Message.user_message(next_query))
    asyncio.run(runtime.prepare_turn(next_query))
    assert domain._turn.diagnosis_apply_single is None
    assert domain._turn.diagnosis_apply is False
    assert domain._turn.pending_edit_tool_call is None
    assert domain._turn.finish_after_load_resume_tool is False
    assert domain._turn.read_only is (next_query == "查看简历内容")
    assert "只改这一条建议" not in runtime.get_system_prompt()
    assert domain.drain_resume_patches() == [patch]


@pytest.mark.parametrize("byok", [False, True])
def test_request_refresh_tracks_content_without_rerouting(runtime_factory, monkeypatch, byok):
    runtime = runtime_factory()
    domain = runtime.domain_agent
    runtime.llm._is_byok = byok
    original_options = deepcopy(runtime.llm.extra_body)
    generate = AsyncMock(wraps=domain._prompt_builder.generate)
    monkeypatch.setattr(domain._prompt_builder, "generate", generate)
    coordinator_refresh = AsyncMock(wraps=runtime._coordinator.refresh_resume_context)
    monkeypatch.setattr(runtime._coordinator, "refresh_resume_context", coordinator_refresh)
    domain_refresh = AsyncMock(wraps=domain.refresh_resume_context)
    monkeypatch.setattr(domain, "refresh_resume_context", domain_refresh)
    domain.memory.add_message(Message.user_message("查看简历内容"))
    asyncio.run(runtime.prepare_turn("查看简历内容"))
    assert generate.await_count == 1
    assert "简历未加载" in runtime.get_system_prompt()
    policy = runtime.get_turn_policy()
    intent_info = deepcopy(domain._last_intent_info)
    pending = {"path": "basic.name"}
    domain._turn.pending_edit_tool_call = pending
    domain._turn.finish_after_load_resume_tool = True
    domain.queue_resume_patch({"patch_id": "keep"})
    domain.next_step_prompt = ""

    async def refresh():
        messages = [object()]
        assert await runtime.prepare_model_request(messages) is messages
        assert domain._intent_router.decide.await_count == 0
        assert domain._last_intent == Intent.UNKNOWN
        assert domain._last_intent_info == intent_info
        assert runtime.get_turn_policy() is policy
        assert domain._turn.pending_edit_tool_call is pending
        assert domain._turn.finish_after_load_resume_tool is True
        assert domain._turn.pending_resume_patches == [{"patch_id": "keep"}]
        assert domain.next_step_prompt == ""
        return runtime.get_system_prompt()

    before = asyncio.run(refresh())
    assert generate.await_count == 1
    data = _resume()
    ResumeDataStore.set_data(data, domain.session_id)
    loaded = asyncio.run(refresh())
    assert loaded != before
    assert "# CV/Resume Context" in loaded and "Alpha" in loaded
    assert "✅ 简历已加载" in loaded
    assert domain._conversation_state.context.resume_loaded is True
    assert generate.await_count == 2

    # Content equality, rather than object identity, controls regeneration.
    ResumeDataStore.set_data(deepcopy(data), domain.session_id)
    assert asyncio.run(refresh()) == loaded
    assert generate.await_count == 2
    same_object = ResumeDataStore.get_data(domain.session_id)
    same_object["experience"][0]["details"] = "Nested edit visible now"
    edited = asyncio.run(refresh())
    assert ResumeDataStore.get_data(domain.session_id) is same_object
    assert "Nested edit visible now" in edited
    assert "Original achievement" not in edited
    assert generate.await_count == 3

    ResumeDataStore.set_data(_resume("Beta", "resume-b"), domain.session_id)
    switched = asyncio.run(refresh())
    assert "Beta" in switched and "Alpha" not in switched
    assert generate.await_count == 4
    ResumeDataStore.clear_data(domain.session_id)
    removed = asyncio.run(refresh())
    assert "✅ 简历已加载" not in removed
    assert "简历未加载" in removed
    assert "\n\n# CV/Resume Context\n" not in removed
    assert domain._conversation_state.context.resume_loaded is False
    assert generate.await_count == 5
    assert asyncio.run(refresh()) == removed
    assert generate.await_count == 5
    assert coordinator_refresh.await_count == domain_refresh.await_count == 7
    if byok:
        assert runtime.llm.extra_body == original_options
    else:
        assert runtime.llm.extra_body == {
            **original_options,
            "thinking": {"type": "disabled"},
        }


@pytest.mark.parametrize("compound_hint", [False, True])
def test_real_loop_model_calls_see_load_and_nested_edit(
    runtime_factory, monkeypatch, compound_hint
):
    runtime = runtime_factory(compound_hint=compound_hint)
    domain = runtime.domain_agent
    observed = []
    plans = [
        ToolCall("load", "get_resume_detail", {"resume_id": "resume-a"}),
        ToolCall("edit", "cv_editor_agent", {"path": "experience[0].details"}),
    ]

    async def model(**kwargs):
        observed.append(
            (kwargs["system_msgs"][0]["content"], domain._conversation_state.context.resume_loaded)
        )
        assert all(message["role"] != "system" for message in kwargs["messages"])
        index = len(observed) - 1
        yield AssistantChunk(
            kind="done",
            turn=ModelTurn(
                content="处理中" if index < len(plans) else "完成",
                tool_calls=(plans[index],) if index < len(plans) else (),
            ),
        )

    async def load_tool(self, **kwargs):
        ResumeDataStore.set_data(_resume(), self.session_id)
        return DomainToolResult(output="Loaded")

    async def edit_tool(self, **kwargs):
        data = ResumeDataStore.get_data(self.session_id)
        data["experience"][0]["details"] = "Edited by tool"
        return DomainToolResult(output="Edited")

    # Override only the native provider and actual registered tool entrypoints.
    del runtime.llm.ask_tool_stream
    runtime.llm.stream_tool_response = model
    monkeypatch.setattr(type(runtime.available_tools.tool_map["get_resume_detail"]), "execute", load_tool)
    monkeypatch.setattr(type(runtime.available_tools.tool_map["cv_editor_agent"]), "execute", edit_tool)

    async def run():
        query = "优化项目经历，然后翻译成英文" if compound_hint else "修改项目经历"
        domain.memory.add_message(Message.user_message(query))
        await runtime.prepare_turn(query)
        messages = to_core_messages(domain.memory.messages)
        return [
            event
            async for event in run_agent_loop(
                messages,
                lambda current: stream_resume_model(runtime, current),
                lambda call, current: execute_resume_tool(runtime, call, current),
                hooks=build_resume_hooks(runtime),
                max_turns=3,
            )
        ]

    asyncio.run(run())
    assert [loaded for _, loaded in observed] == [False, True, True]
    assert "简历未加载" in observed[0][0]
    assert "Alpha" in observed[1][0] and "Original achievement" in observed[1][0]
    assert "Edited by tool" in observed[2][0]
    assert "Original achievement" not in observed[2][0]
    compound = "用户这条请求包含多个子任务，请逐个完成全部子任务"
    assert all((compound in prompt) is compound_hint for prompt, _ in observed)
    assert all(message.role != Role.SYSTEM for message in domain.memory.messages)
    assert domain._intent_router.decide.await_count == 0


class _OutputRuntime:
    def __init__(self, output, progress=()):
        self.output = output
        self.progress = progress

    async def execute_tool(self, call):
        return RuntimeToolResult(self.output, {}, self.progress)


def _historical_exchange(call, output, raw_arguments=None):
    legacy_call = LegacyToolCall(
        id=call.id,
        function={
            "name": call.name,
            "arguments": json.dumps(call.arguments) if raw_arguments is None else raw_arguments,
        },
    )
    return [
        Message(role=Role.ASSISTANT, tool_calls=[legacy_call]),
        # Old histories may omit the result name, so the assistant is authoritative.
        Message(role=Role.TOOL, content=output, tool_call_id=call.id),
    ]


def test_tool_keys_are_path_specific_and_survive_memory_round_trip():
    rows = [
        ("edit-old", "cv_editor_agent", {"path": "basic.name"}, "resume_edit:basic.name"),
        ("independent", "cv_editor_agent", {"path": "experience[0].details"}, "resume_edit:experience[0].details"),
        ("generate", "generate_resume", {}, "resume_generate"),
        ("read-old", "cv_reader_agent", {}, "resume_read"),
        ("list", "list_resumes", {}, "resume_list"),
        ("edit-new", "cv_editor_agent", {"path": "basic.name"}, "resume_edit:basic.name"),
        ("read-new", "get_resume_detail", {"resume_id": "b"}, "resume_read"),
    ]
    memory = Memory()
    expected_keys = {}
    for call_id, name, arguments, expected in rows:
        call = ToolCall(call_id, name, arguments)
        result = asyncio.run(execute_resume_tool(_OutputRuntime(call_id), call, []))
        assert result.supersede_key == expected
        expected_keys[call_id] = expected
        append_core_messages_to_memory(
            memory,
            [
                AgentMessage(role="assistant", tool_calls=(call,)),
                AgentMessage(role="tool", content=result.output, tool_call_id=call.id, name=call.name, supersede_key=result.supersede_key),
            ],
            0,
        )
    for message in memory.messages:
        if message.role == Role.TOOL:
            message.name = None
    core = to_core_messages(memory.messages)
    assert {m.tool_call_id: m.supersede_key for m in core if m.role == "tool"} == expected_keys
    transformed = transform_context(core, CompactionPolicy(max_chars=0))
    tools = {m.tool_call_id: m for m in transformed if m.role == "tool"}
    assert tools["edit-old"].metadata.get("superseded") is True
    assert tools["read-old"].metadata.get("superseded") is True
    for call_id in ("independent", "generate", "list", "edit-new", "read-new"):
        assert tools[call_id].content == call_id
    assert next(m for m in core if m.tool_call_id == "edit-old").content == "edit-old"


@pytest.mark.parametrize(
    "output",
    [
        "Error: edit failed",
        "Observed output: saved text\n⚠️ 覆盖校验 did not pass",
        "Observed output: saved text\n⚠️ 疑似编造 detected",
        "Observed output: saved text\n持久化失败, retry needed",
    ],
)
def test_failed_edit_never_superseded_even_when_marker_is_embedded(output):
    failed = ToolCall("failed", "cv_editor_agent", {"path": "basic.name"})
    success = ToolCall("success", "cv_editor_agent", {"path": "basic.name"})
    result = asyncio.run(execute_resume_tool(_OutputRuntime(output), failed, []))
    assert result.supersede_key is None
    history = _historical_exchange(failed, output) + _historical_exchange(success, "Saved")
    core = to_core_messages(history)
    assert core[1].supersede_key is None
    assert core[3].supersede_key == "resume_edit:basic.name"
    assert transform_context(core, CompactionPolicy(max_chars=0))[1].content == output


def test_native_error_result_has_no_key_and_survives_later_edit(runtime_factory, monkeypatch):
    runtime = runtime_factory()
    editor = runtime.available_tools.tool_map["cv_editor_agent"]

    async def fail(self, **kwargs):
        return DomainToolResult(error="deterministic edit failure")

    monkeypatch.setattr(type(editor), "execute", fail)
    failed = ToolCall("native-error", "cv_editor_agent", {"path": "basic.name"})
    result = asyncio.run(execute_resume_tool(runtime, failed, []))
    assert "Error: deterministic edit failure" in result.output
    assert result.error == result.output
    assert result.supersede_key is None
    success = ToolCall("later-success", "cv_editor_agent", {"path": "basic.name"})
    history = _historical_exchange(failed, result.output) + _historical_exchange(success, "Saved")
    core = to_core_messages(history)
    assert core[1].supersede_key is None
    assert transform_context(core, CompactionPolicy(max_chars=0))[1].content == result.output


@pytest.mark.parametrize("raw_arguments", ["{broken", "[]", "null"])
def test_malformed_historical_arguments_are_safe(raw_arguments):
    call = ToolCall("old", "cv_editor_agent", {})
    core = to_core_messages(_historical_exchange(call, "Historical output", raw_arguments))
    assert isinstance(core[0].tool_calls[0].arguments, dict)
    assert core[1].supersede_key == "resume_edit"
    assert transform_context(core, CompactionPolicy(max_chars=0))[1].content == "Historical output"


@pytest.mark.parametrize("native_first", [True, False])
def test_lazy_construction_keeps_empty_memory_and_authoritative_shared_state(
    monkeypatch, native_first
):
    llm = object.__new__(LLM)
    monkeypatch.setattr(LLM, "create_isolated", lambda **kwargs: llm)
    runtime = ResumeAgentRuntime(session_id="lazy-identity", llm=llm)
    if native_first:
        memory = runtime.memory
        assert memory.messages == []
        runtime.available_tools
        shared = runtime._native_shared_state
    else:
        domain = runtime.domain_agent
        memory = domain.memory
        shared = domain._shared_state
    ResumeDataStore.set_data(_resume("Stale"), "lazy-identity")
    fresh = _resume("Shared-only edit")
    shared.set("resume_data", fresh)
    shared.set("diagnosis_apply_pending", {"mode": "single", "index": 1})
    domain = runtime.domain_agent
    assert runtime.memory is memory
    assert domain.memory is memory
    assert domain._shared_state is shared
    assert runtime._native_shared_state is shared
    assert ResumeDataStore._shared_state_by_session["lazy-identity"] is shared
    assert ResumeDataStore.get_data("lazy-identity") is fresh
    assert shared.get("diagnosis_apply_pending") == {"mode": "single", "index": 1}
    replacement_llm = object.__new__(LLM)
    runtime.llm = replacement_llm
    for tool in runtime.available_tools.tools:
        if hasattr(tool, "shared_state"):
            assert tool.shared_state is shared
        if hasattr(tool, "llm"):
            assert tool.llm is replacement_llm
    for tool in domain.available_tools.tools:
        if hasattr(tool, "shared_state"):
            assert tool.shared_state is shared
    assert ResumeDataStore.get_data("lazy-identity") is fresh


@pytest.mark.parametrize(
    "outcome", ["success", "max_turns", "model_error", "stop", "stop_progress", "cancel", "close"]
)
def test_stream_persists_completed_messages_once_on_every_exit(monkeypatch, outcome):
    memory = Memory(messages=[Message.assistant_message("Previous history")])
    agent = SimpleNamespace(
        memory=memory,
        system_prompt="system",
        available_tools=SimpleNamespace(to_params=lambda: []),
        llm=object(),
        prepare_turn=AsyncMock(),
    )
    history = SimpleNamespace(items=[], _persist_if_needed=Mock())
    history.add_message = Mock(side_effect=lambda message, persist=False: history.items.append(message))
    state = AgentStateMachine("persistence-" + outcome)
    state.set_using_byok(True)
    cleanups = []
    original_cleanup = Memory.cleanup_incomplete_sequences

    def cleanup(self):
        cleanups.append(list(self.messages))
        original_cleanup(self)

    monkeypatch.setattr(Memory, "cleanup_incomplete_sequences", cleanup)
    entered_second_model = None
    model_calls = 0

    async def model(_agent, _messages):
        nonlocal model_calls
        model_calls += 1
        if model_calls == 1:
            yield AssistantChunk(
                kind="done",
                turn=ModelTurn(
                    content="Reading resume",
                    tool_calls=(ToolCall("completed-tool", "get_resume_detail", {}),),
                ),
            )
        elif outcome in {"model_error", "cancel"}:
            yield AssistantChunk(kind="text_delta", content="Unfinished model text")
            if outcome == "model_error":
                raise RuntimeError("deterministic provider failure")
            entered_second_model.set()
            await asyncio.Event().wait()
        else:
            yield AssistantChunk(kind="done", turn=ModelTurn(content="Done"))

    async def tool(_agent, call, _messages):
        if outcome in {"stop", "stop_progress"}:
            state.request_stop()
        progress = ({"summary": "Loaded"},) if outcome == "stop_progress" else ()
        return await execute_resume_tool(_OutputRuntime("Loaded resume", progress), call, [])

    async def bounded_loop(messages, model_fn, tool_fn, **kwargs):
        kwargs["max_turns"] = 1 if outcome == "max_turns" else 3
        async for event in run_agent_loop(messages, model_fn, tool_fn, **kwargs):
            yield event

    monkeypatch.setattr(pi_stream, "stream_resume_model", model)
    monkeypatch.setattr(pi_stream, "stream_resume_tool", tool)
    monkeypatch.setattr(pi_stream, "run_agent_loop", bounded_loop)
    stream = pi_stream.PiCoreAgentStream(agent, "persistence-" + outcome, state, history)

    async def run():
        nonlocal entered_second_model
        entered_second_model = asyncio.Event()
        generator = stream.execute("Read resume")
        events = []

        async def consume():
            async for event in generator:
                events.append(event)
                if outcome == "close" and event.event_type.value == "tool_result":
                    break

        if outcome == "cancel":
            task = asyncio.create_task(consume())
            await asyncio.wait_for(entered_second_model.wait(), timeout=5)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        else:
            await consume()
        await generator.aclose()
        return events

    events = asyncio.run(run())
    expected = ["Reading resume", "Loaded resume"]
    if outcome == "success":
        expected.append("Done")
    assert [message.content for message in history.items] == expected
    assert [message.content for message in memory.messages] == [
        "Previous history", "Read resume", *expected
    ]
    history._persist_if_needed.assert_called_once_with()
    assert history.add_message.call_count == len(expected)
    assert all(call.kwargs == {"persist": False} for call in history.add_message.call_args_list)
    assert len(cleanups) == (1 if outcome == "success" else 2)
    assert cleanups[0][0].content == "Previous history"
    assert memory.messages[2].tool_calls[0].id == memory.messages[3].tool_call_id
    types = [event.event_type.value for event in events]
    if outcome == "success":
        assert types[-1] == "agent_end"
    elif outcome in {"max_turns", "model_error"}:
        assert types[-1] == "agent_error"
    elif outcome in {"stop", "stop_progress"}:
        assert state.stop_requested is True
        assert types[-1] == "system"
