import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.agent.application.resume_diagnosis_engine import ResumeGuidanceModule
from backend.agent.llm import LLM
from backend.agent.memory import Intent
from backend.agent.pi_core import AssistantChunk, ModelTurn, ToolCall
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.pi_core.stream import PiCoreAgentStream
from backend.agent.pi_core.types import RuntimeToolResult
from backend.agent.prompt.greeting import GREETING_FAST_PATH_PROMPT
from backend.agent.prompt.manus import SYSTEM_PROMPT
from backend.agent.prompt.voice import apply_visible_action_narration_guidance
from backend.agent.schema import Message
from backend.agent.tool.get_resume_detail_tool import GetResumeDetailTool
from backend.agent.tool.list_resumes_tool import ListResumesTool
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.web.streaming.state_machine import AgentStateMachine


@pytest.fixture
def runtime(monkeypatch, request):
    for name in (
        "_data_by_session", "_shared_state_by_session", "_meta_by_session",
        "_jd_by_session", "_progress_by_session",
    ):
        monkeypatch.setattr(ResumeDataStore, name, {})
    monkeypatch.setattr(ResumeDataStore, "_data", None)
    llm = object.__new__(LLM)
    llm.model = "offline-test"
    llm.ask = AsyncMock(side_effect=AssertionError("Unexpected LLM call"))
    llm.ask_tool = AsyncMock(side_effect=AssertionError("Unexpected LLM call"))
    monkeypatch.setattr(LLM, "create_isolated", lambda **kwargs: llm)
    return ResumeAgentRuntime(session_id=request.node.name, llm=llm)


async def _collect(runtime, query):
    session_id = runtime.domain_agent.session_id
    stream = PiCoreAgentStream(runtime, session_id, AgentStateMachine(session_id))
    return [event async for event in stream.execute(query)]


@pytest.mark.parametrize("has_resume", [False, True])
def test_greeting_disables_model_tools_and_executes_none(runtime, monkeypatch, has_resume):
    if has_resume:
        ResumeDataStore.set_data(
            {"resume_id": "local-resume", "basic": {"title": "后端工程师"}},
            runtime.domain_agent.session_id,
        )
    requests = []

    async def model(_self, **kwargs):
        requests.append(kwargs)
        yield AssistantChunk(kind="text_delta", content="你好，今天想聊什么？")
        yield AssistantChunk(
            kind="done", turn=ModelTurn(content="你好，今天想聊什么？", stop_reason="stop"),
        )

    execute = AsyncMock(side_effect=AssertionError("Greeting must not execute tools"))
    monkeypatch.setattr(LLM, "stream_tool_response", model)
    monkeypatch.setattr(ResumeAgentRuntime, "execute_tool", execute)

    events = asyncio.run(_collect(runtime, "你好"))

    assert runtime.get_tool_choice() == "none"
    assert runtime.domain_agent._last_intent == Intent.GREETING
    state = "右侧简历已加载" if has_resume else "当前尚未加载简历"
    assert runtime.get_system_prompt() == f"{GREETING_FAST_PATH_PROMPT}\n当前状态：{state}"
    assert len(requests) == 1
    assert requests[0]["tools"] is None
    assert requests[0]["tool_choice"] is None
    execute.assert_not_awaited()
    assert not any(event.event_type.value == "tool_call" for event in events)
    assert events[-1].event_type.value == "agent_end"
    assert events[-1].data["success"]

    async def follow_up():
        runtime.memory.add_message(Message.user_message("选择已有简历"))
        await runtime.prepare_turn("选择已有简历")

    asyncio.run(follow_up())
    assert runtime.get_tool_choice() == "auto"
    assert runtime.domain_agent._last_intent != Intent.GREETING


@pytest.mark.parametrize("user_id", [None, "u-1"])
@pytest.mark.parametrize("legacy", [False, True])
def test_model_tool_schemas_follow_session_identity(runtime, monkeypatch, user_id, legacy):
    runtime.domain_agent.user_id = user_id
    requests = []

    async def model(_self, **kwargs):
        requests.append(kwargs)
        yield AssistantChunk(kind="done", turn=ModelTurn(content="收到", stop_reason="stop"))

    async def legacy_model(**kwargs):
        requests.append(kwargs)
        await kwargs["on_content_delta"]("收到")
        return SimpleNamespace(tool_calls=[], finish_reason="stop")

    monkeypatch.setattr(LLM, "stream_tool_response", model)
    if legacy:
        monkeypatch.setattr(runtime.llm, "ask_tool_stream", legacy_model)

    async def collect():
        return [chunk async for chunk in runtime.stream_model_response(
            [{"role": "user", "content": "选择已有简历"}],
        )]

    asyncio.run(collect())
    assert len(requests) == 1
    names = {tool["function"]["name"] for tool in requests[0]["tools"]}
    cloud_tools = {"list_resumes", "get_resume_detail"}
    assert (cloud_tools <= names) if user_id else cloud_tools.isdisjoint(names)
    assert "show_resume" in names
    assert requests[0]["tool_choice"] == "auto"
    assert cloud_tools <= {
        tool["function"]["name"] for tool in runtime.available_tools.to_params()
    }


@pytest.mark.parametrize("thinking", ["", "provider reasoning delta"])
def test_tool_content_never_becomes_reasoning(runtime, monkeypatch, thinking):
    calls = 0

    async def model(_self, **_kwargs):
        nonlocal calls
        calls += 1
        if calls == 1:
            if thinking:
                yield AssistantChunk(kind="thinking_delta", content=thinking)
            yield AssistantChunk(kind="text_delta", content="打开本地选择器")
            yield AssistantChunk(kind="done", turn=ModelTurn(
                content="打开本地选择器",
                thinking=thinking,
                tool_calls=(ToolCall(id="select", name="show_resume", arguments={}),),
                stop_reason="tool_calls",
            ))
        else:
            yield AssistantChunk(kind="text_delta", content="请选择简历。")
            yield AssistantChunk(kind="done", turn=ModelTurn(
                content="请选择简历。", stop_reason="stop",
            ))

    monkeypatch.setattr(LLM, "stream_tool_response", model)
    execute = AsyncMock(return_value=RuntimeToolResult("选择器已打开", {}))
    monkeypatch.setattr(ResumeAgentRuntime, "execute_tool", execute)

    events = asyncio.run(_collect(runtime, "选择已有简历"))

    thoughts = [event.data["content"] for event in events if event.event_type.value == "thought"]
    assert thoughts == ([thinking] if thinking else [])
    types = [event.event_type.value for event in events]
    assert types.count("answer_reset") == 1
    assert types.index("answer_reset") < types.index("tool_call") < types.index("tool_result")
    execute.assert_awaited_once()
    assert events[-1].data["success"]


def test_assessment_has_one_initial_update_without_timer_waits(monkeypatch):
    wait_for = AsyncMock(side_effect=AssertionError("Diagnosis must not use progress timers"))
    sleep = AsyncMock(side_effect=AssertionError("Diagnosis must not sleep for progress"))
    monkeypatch.setattr(asyncio, "wait_for", wait_for)
    monkeypatch.setattr(asyncio, "sleep", sleep)
    updates = []
    response = SimpleNamespace(tool_calls=[SimpleNamespace(
        function=SimpleNamespace(arguments='{"overall_evaluation":"有后端实践，需要补充职责依据。"}'),
    )])

    async def ask_tool(**_kwargs):
        assert len(updates) == 1
        assert updates[0].index == 0
        assert updates[0].total == 1
        return response

    async def on_progress(update):
        updates.append(update)

    llm = SimpleNamespace(ask_tool=AsyncMock(side_effect=ask_tool))
    payload = asyncio.run(ResumeGuidanceModule(llm=llm).assess(
        {"basic": {"title": "后端工程师"}}, "诊断简历", on_progress=on_progress,
    ))

    wait_for.assert_not_awaited()
    sleep.assert_not_awaited()
    llm.ask_tool.assert_awaited_once()
    assert len(updates) == 1
    assert updates[0].content == "正在结合简历正文做深度诊断…"
    assert payload["details"]["diagnosis_source"] == "llm"


def test_prompts_do_not_force_menus_or_pre_tool_monologues():
    assert "%%SUGGESTIONS%%" not in SYSTEM_PROMPT
    assert "建议按钮协议" not in SYSTEM_PROMPT
    assert "按钮" not in GREETING_FAST_PATH_PROMPT
    prompt = apply_visible_action_narration_guidance("system")
    assert "微判断" not in prompt
    assert "45-110" not in prompt
    assert "不要输出内部思维链" in prompt
    for tool in (ListResumesTool(), GetResumeDetailTool()):
        assert "调用前先用一句话" not in tool.description
