import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from pydantic import ValidationError

from backend.agent.llm import LLM
from backend.agent.pi_core import stream as pi_stream
from backend.agent.pi_core.loop import AgentHooks, run_agent_loop
from backend.agent.pi_core.resume_adapter import stream_resume_tool
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.pi_core.types import AssistantChunk, FinishDecision, ModelTurn, ToolCall, ToolResult
from backend.agent.schema import Memory, Message
from backend.agent.tool.base import ToolProgress, ToolResult as DomainToolResult
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.web.schemas.stream import StreamRequest
from backend.agent.web.streaming.agent_stream import StreamProcessor
from backend.agent.web.streaming.state_machine import AgentStateMachine


@pytest.fixture
def runtime(monkeypatch, request):
    for name in ("_data_by_session", "_shared_state_by_session", "_meta_by_session", "_jd_by_session", "_progress_by_session"):
        monkeypatch.setattr(ResumeDataStore, name, {})
    monkeypatch.setattr(ResumeDataStore, "_data", None)
    monkeypatch.setenv("AGENT_ASKING_MODE_ENABLED", "true")

    def offline_llm(*args, **kwargs):
        llm = object.__new__(LLM)
        llm.model = "test"
        llm.ask = AsyncMock(side_effect=AssertionError("Unexpected LLM classification"))
        return llm

    monkeypatch.setattr(LLM, "create_isolated", offline_llm)
    agent = ResumeAgentRuntime(session_id=request.node.name, llm=offline_llm())
    domain = agent.domain_agent
    domain._intent_router.decide = AsyncMock(side_effect=AssertionError("Retired intent router called"))
    domain._conversation_state.process_input = AsyncMock(side_effect=AssertionError("Retired classification called"))
    ResumeDataStore.set_data({"resume_id": "r1", "basic": {"name": "Example"}}, domain.session_id)
    domain._shared_state.update({
        "resume_diagnosis_completed_for": "r1",
        "resume_guidance_assessment": {"details": {"suggestions": [
            {"section": "experience", "title": "Clarify impact", "status": "proposed", "proposed": "Clear impact"},
            {"section": "projects", "title": "Add metrics", "status": "needs_fact", "requires_facts": ["Project size"]},
        ]}},
    })
    return agent


@pytest.mark.parametrize("text", ["Please do the selected operation", "查看简历内容"])
@pytest.mark.parametrize("action,flag,index,pending", [
    ({"type": "view_suggestions"}, "view_suggestions", None, None),
    ({"type": "apply_suggestion", "index": 1}, "diagnosis_apply", 1, None),
    ({"type": "apply_all"}, "diagnosis_gap_collect", None, {"mode": "all"}),
    ({"type": "collect_facts", "index": 2}, "diagnosis_gap_collect", None, {"mode": "single", "index": 2}),
    ({"type": "submit_facts"}, "diagnosis_apply", 2, None),
])
def test_card_actions_reach_domain_without_text_matching(runtime, monkeypatch, text, action, flag, index, pending):
    domain = runtime.domain_agent
    if action["type"] == "submit_facts":
        domain._shared_state.set("diagnosis_apply_pending", {"mode": "single", "index": 2})

    async def model(_agent, _messages):
        yield AssistantChunk("done", turn=ModelTurn(content="Done"))

    monkeypatch.setattr(pi_stream, "stream_resume_model", model)
    payload = StreamRequest(prompt=text, action=action)

    async def run():
        processor = StreamProcessor()
        events = [event async for event in processor.start_stream(
            "actions", runtime, AgentStateMachine("actions"), None,
            payload.prompt, action=payload.action,
        )]
        assert not processor.has_active_stream("actions")
        return events

    events = asyncio.run(run())
    assert events[-1].event_type.value == "agent_end"
    assert getattr(runtime.get_turn_policy(), flag)
    assert not runtime.get_turn_policy().read_only
    assert not runtime.get_turn_policy().diagnosis_only
    assert domain._turn.diagnosis_apply_single == index
    assert domain._shared_state.get("diagnosis_apply_pending") == pending
    domain._intent_router.decide.assert_not_awaited()
    domain._conversation_state.process_input.assert_not_awaited()


@pytest.mark.parametrize("heartbeat", [False, True])
def test_sse_route_forwards_actions_on_both_stream_paths(runtime, monkeypatch, tmp_path, heartbeat):
    from backend.agent.web.routes import stream as route

    history = SimpleNamespace(
        get_messages=lambda: [], add_message=Mock(), _persist_if_needed=Mock(),
    )
    monkeypatch.setenv("AGENT_RUNTIME_STATE_DIR", str(tmp_path))
    monkeypatch.setattr(route, "HEARTBEAT_V2_ENABLED", heartbeat)
    monkeypatch.setattr(route, "_get_or_create_session", lambda *args, **kwargs: {
        "agent": runtime, "chat_history": history,
    })
    monkeypatch.setattr(route, "_configure_session_llm", Mock())
    monkeypatch.setattr(route, "_collect_extra_secrets", lambda *args: ())
    monkeypatch.setattr(route, "_cleanup_session", Mock())
    monkeypatch.setattr(route, "stream_processor", StreamProcessor())

    async def model(_agent, _messages):
        yield AssistantChunk("done", turn=ModelTurn(content="Done"))

    monkeypatch.setattr(pi_stream, "stream_resume_model", model)

    async def run():
        return [chunk async for chunk in route._stream_event_generator(
            "route-action", "Selected card", None,
            action={"type": "apply_suggestion", "index": 1},
        )]

    chunks = asyncio.run(run())
    assert any('"type": "agent_end"' in chunk for chunk in chunks)
    assert runtime.get_turn_policy().diagnosis_apply
    assert runtime.domain_agent._turn.diagnosis_apply_single == 1


@pytest.mark.parametrize("action", [{"type": "apply_all"}, {"type": "collect_facts", "index": 2}])
def test_card_apply_respects_disabled_asking(runtime, monkeypatch, action):
    monkeypatch.setenv("AGENT_ASKING_MODE_ENABLED", "false")
    runtime.memory.add_message(Message.user_message("Proceed"))
    asyncio.run(runtime.prepare_turn("Proceed", action=action))
    assert runtime.get_turn_policy().diagnosis_apply
    assert not runtime.get_turn_policy().diagnosis_gap_collect
    assert runtime.domain_agent._turn.diagnosis_apply_single == action.get("index")


def test_apply_all_without_fact_gaps_applies_immediately(runtime):
    runtime.domain_agent._shared_state.get("resume_guidance_assessment")["details"]["suggestions"].pop()
    runtime.memory.add_message(Message.user_message("Proceed"))
    asyncio.run(runtime.prepare_turn("Proceed", action={"type": "apply_all"}))
    assert runtime.get_turn_policy().diagnosis_apply
    assert runtime.domain_agent._turn.diagnosis_apply_single is None


@pytest.mark.parametrize("action", [{"type": "view_suggestions"}, {"type": "apply_all"}, {"type": "apply_suggestion", "index": 1}])
def test_explicit_actions_without_diagnosis_remain_read_only(runtime, action):
    runtime.domain_agent._shared_state.set("resume_diagnosis_completed_for", "other-resume")
    runtime.memory.add_message(Message.user_message("Proceed"))
    asyncio.run(runtime.prepare_turn("Proceed", action=action))
    assert runtime.get_turn_policy().diagnosis_only is (action["type"] != "view_suggestions")
    assert runtime.get_turn_policy().view_suggestions is (action["type"] == "view_suggestions")
    assert runtime.tool_block_reason("cv_editor_agent")


def test_out_of_range_single_action_does_not_apply_all(runtime):
    runtime.memory.add_message(Message.user_message("Proceed"))
    asyncio.run(runtime.prepare_turn("Proceed", action={"type": "apply_suggestion", "index": 99}))
    assert not runtime.get_turn_policy().diagnosis_apply
    assert runtime.tool_block_reason("cv_editor_agent")


@pytest.mark.parametrize("action", [
    {"type": "unknown"}, {"type": "apply_suggestion"},
    {"type": "collect_facts", "index": "2"}, {"type": "apply_suggestion", "index": 0},
])
def test_request_rejects_invalid_card_actions(action):
    with pytest.raises(ValidationError):
        StreamRequest(prompt="Proceed", action=action)
    assert StreamRequest(prompt="Legacy client").action is None


@pytest.mark.parametrize("max_steps,limit", [(None, 20), (0, 20), (4, 10), (25, 25)])
def test_stream_respects_runtime_turn_budget(monkeypatch, max_steps, limit):
    agent = SimpleNamespace(memory=Memory(), prepare_turn=AsyncMock(), llm=object())
    if max_steps is not None:
        agent.max_steps = max_steps
    turns = 0

    async def model(_agent, _messages):
        nonlocal turns
        turns += 1
        yield AssistantChunk("done", turn=ModelTurn(
            content="Done" if turns == limit else "",
            tool_calls=() if turns == limit else (ToolCall(str(turns), "read", {}),),
        ))

    async def tool(_agent, _call, _messages):
        return ToolResult(output="Read")

    monkeypatch.setattr(pi_stream, "stream_resume_model", model)
    monkeypatch.setattr(pi_stream, "stream_resume_tool", tool)

    async def run():
        stream = pi_stream.PiCoreAgentStream(agent, "budget", AgentStateMachine("budget"))
        return [event async for event in stream.execute("Go")]

    events = asyncio.run(run())
    assert turns == limit
    assert events[-1].event_type.value == "agent_end"


@pytest.mark.parametrize("pieces,visible,suggestions", [
    (["Hello", " world"], "Hello world", False),
    (["Hello ", "%", "%SUG", "GESTIONS", "%%", '[{"text":"Next"}]', "%%END%%"], "Hello ", True),
    (list('Hi%%SUGGESTIONS%%[{"text":"Next"}]%%END%%'), "Hi", True),
    (["Score 30", "%"], "Score 30%", False),
    (["Score 30%", " better"], "Score 30% better", False),
])
def test_text_deltas_are_live_and_suggestion_markers_never_leak(monkeypatch, pieces, visible, suggestions):
    agent = SimpleNamespace(memory=Memory(), prepare_turn=AsyncMock(), llm=object())
    received = []
    completed = False

    async def model(_agent, _messages):
        nonlocal completed
        for index, piece in enumerate(pieces):
            yield AssistantChunk("text_delta", content=piece)
            if index == 0:
                assert received, "First text delta must be delivered before model resumes"
                assert not completed
        completed = True
        yield AssistantChunk("done", turn=ModelTurn(content="".join(pieces)))

    monkeypatch.setattr(pi_stream, "stream_resume_model", model)

    async def run():
        events = []
        stream = pi_stream.PiCoreAgentStream(agent, "text", AgentStateMachine("text"))
        async for event in stream.execute("Go"):
            events.append(event)
            if event.event_type.value == "answer" and not event.data["is_complete"]:
                received.append(event.data["delta"])
        return events

    events = asyncio.run(run())
    assert events[-1].event_type.value == "agent_end"
    assert "".join(received) == visible
    assert completed
    assert sum(event.event_type.value == "suggestions" for event in events) == int(suggestions)


def test_native_tool_progress_is_delivered_before_tool_returns(runtime, monkeypatch):
    tool = runtime.available_tools.tool_map["cv_analyzer_agent"]

    async def run():
        gates = [asyncio.Event() for _ in range(4)]
        finished = False

        async def execute(self, **kwargs):
            nonlocal finished
            for index, gate in enumerate(gates):
                await self.emit_progress(ToolProgress(
                    content=f"Stage {index + 1}", node_id=f"stage-{index + 1}",
                    current=index + 1, total=4, label="Diagnosis", stages=("A", "B", "C", "D"),
                ))
                await gate.wait()
            finished = True
            return DomainToolResult(output="Diagnosis done")

        monkeypatch.setattr(type(tool), "execute", execute)

        async def model(_messages):
            yield AssistantChunk("done", turn=ModelTurn(tool_calls=(ToolCall("diagnose", tool.name, {}),)))

        events = []
        async for event in run_agent_loop(
            [], model, lambda call, messages: stream_resume_tool(runtime, call, messages),
            hooks=AgentHooks(finish_turn=lambda *_: FinishDecision(action="end")),
        ):
            events.append(event)
            if event.kind == "tool_execution_update":
                assert not finished
                assert event.data["tool_call_id"] == "diagnose"
                assert event.data["stages"] == ["A", "B", "C", "D"]
                assert event.data["total"] == 4
                assert event.data["label"] == "Diagnosis"
                gates[event.data["current"] - 1].set()
            elif event.kind == "tool_execution_end":
                assert finished
        assert [event.data["stage_id"] for event in events if event.kind == "tool_execution_update"] == [f"stage-{i}" for i in range(1, 5)]
        assert events[-1].kind == "tool_execution_end"

    asyncio.run(asyncio.wait_for(run(), timeout=5))


@pytest.mark.parametrize("mode", ["sync", "async", "iterator"])
def test_tool_executor_contracts_remain_compatible(mode):
    result = ToolResult(output="Done", progress_updates=({"summary": "Buffered", "current": 2},))

    async def model(_messages):
        yield AssistantChunk("done", turn=ModelTurn(tool_calls=(ToolCall("call", "test", {}),)))

    async def execute_async(*args):
        return result

    async def execute_iterator(*args):
        yield "Live"
        yield result

    executor = {"sync": lambda *args: result, "async": execute_async, "iterator": execute_iterator}[mode]

    async def run():
        return [event async for event in run_agent_loop(
            [], model, executor,
            hooks=AgentHooks(finish_turn=lambda *_: FinishDecision(action="end")),
        )]

    events = asyncio.run(run())
    assert events[-1].kind == "tool_execution_end"
    assert events[-1].data["output"] == "Done"
    updates = [event.data["text"] for event in events if event.kind == "tool_execution_update"]
    assert updates == (["Live", "Buffered"] if mode == "iterator" else ["Buffered"])


def test_streamed_tool_exception_keeps_progress_and_propagates():
    async def execute(call, *, progress_sink):
        progress_sink({"summary": "Started"})
        raise RuntimeError("Tool failed")

    async def run():
        stream = stream_resume_tool(SimpleNamespace(execute_tool=execute), ToolCall("call", "test", {}), [])
        assert await anext(stream) == {"summary": "Started"}
        with pytest.raises(RuntimeError, match="Tool failed"):
            await anext(stream)
        await stream.aclose()

    asyncio.run(asyncio.wait_for(run(), timeout=5))


@pytest.mark.parametrize("close_mode", ["close", "cancel"])
def test_closing_stream_cancels_running_tool(runtime, monkeypatch, close_mode):
    tool = runtime.available_tools.tool_map["cv_analyzer_agent"]

    async def run():
        exited = asyncio.Event()

        async def execute(self, **kwargs):
            try:
                await self.emit_progress(ToolProgress(content="Running", current=1, total=4))
                await asyncio.Event().wait()
            finally:
                exited.set()

        async def model(_agent, _messages):
            yield AssistantChunk("done", turn=ModelTurn(tool_calls=(ToolCall("live", tool.name, {}),)))

        monkeypatch.setattr(type(tool), "execute", execute)
        monkeypatch.setattr(pi_stream, "stream_resume_model", model)
        state = AgentStateMachine("cancel-tool")
        processor = StreamProcessor()
        stream = processor.start_stream("cancel-tool", runtime, state, None, "Proceed")
        async for event in stream:
            if event.event_type.value == "tool_progress":
                break
        assert not exited.is_set()
        if close_mode == "cancel":
            waiting = asyncio.Event()

            async def consume_next():
                waiting.set()
                return await anext(stream)

            task = asyncio.create_task(consume_next())
            await waiting.wait()
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        await stream.aclose()
        assert exited.is_set()

    asyncio.run(asyncio.wait_for(run(), timeout=5))
