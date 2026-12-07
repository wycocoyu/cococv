import asyncio
import sys
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from backend.agent.application.resume_diagnosis_engine import ResumeGuidanceModule
from backend.agent.llm import LLM
from backend.agent.pi_core import AssistantChunk, ModelTurn, ToolCall
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.pi_core.stream import PiCoreAgentStream
from backend.agent.tool.base import ToolResult
from backend.agent.web.streaming.state_machine import AgentStateMachine
from backend.agent.prompt.manus import SYSTEM_PROMPT
from backend.agent.schema import Message
from backend.agent.tool.cv_analyzer_agent_tool import CVAnalyzerAgentTool
from backend.agent.tool.cv_reader_agent_tool import CVReaderAgentTool
from backend.agent.tool.cv_reader_tool import ReadCVContext
from backend.agent.tool.cv_suggestions_agent_tool import CVSuggestionsAgentTool
from backend.agent.tool.show_resume_tool import ShowResumeTool
from backend.agent.tool.get_resume_detail_tool import GetResumeDetailTool
from backend.agent.tool.list_resumes_tool import ListResumesTool
from backend.agent.tool.resume_data_store import ResumeDataStore


@pytest.mark.parametrize("tool_class,kwargs", [
    (ListResumesTool, {}),
    (GetResumeDetailTool, {"resume_id": "browser-local-resume"}),
])
def test_anonymous_resume_tools_guide_local_selection_without_side_effects(
    monkeypatch, tool_class, kwargs,
):
    database_session = Mock(side_effect=AssertionError("No database access"))
    monkeypatch.setitem(
        sys.modules, "backend.database", SimpleNamespace(SessionLocal=database_session),
    )
    set_data = Mock(side_effect=AssertionError("Anonymous lookup must not load a resume"))
    monkeypatch.setattr(ResumeDataStore, "set_data", set_data)

    result = asyncio.run(tool_class(user_id=None, session_id="anonymous-resume").execute(**kwargs))

    database_session.assert_not_called()
    set_data.assert_not_called()
    assert result.error is None
    for guidance in (
        "本地免登录会话", "浏览器本地", "show_resume", "本地简历选择器",
        "粘贴", "上传", "从零创建", "严禁向用户索要本地文件路径",
    ):
        assert guidance in result.output
    if tool_class is ListResumesTool:
        assert result.structured_data == {
            "type": "resume_list", "resumes": [], "anonymous": True,
        }
    else:
        assert result.structured_data is None


def test_web_prompt_allows_anonymous_local_selection_without_requesting_paths():
    assert "禁止向用户索要文件路径" in SYSTEM_PROMPT
    assert "file_path" not in SYSTEM_PROMPT
    assert "`cv_reader_agent`" in SYSTEM_PROMPT
    assert "`output_mode=structure`" in SYSTEM_PROMPT
    read_flow = SYSTEM_PROMPT.split("### 尚未加载简历：唯一读取流程", 1)[1].split("###", 1)[0]
    assert "不代表用户没有本地简历" in read_flow
    assert "`anonymous=true`" in read_flow
    assert "`show_resume` 打开本地简历选择器" in read_flow
    assert "本地免登录会话选择" in read_flow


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
    runtime = ResumeAgentRuntime(session_id=request.node.name, llm=llm)
    ResumeDataStore.set_data({
        "resume_id": "flexible-resume",
        "basic": {"title": "后端工程师"},
        "workExperience": [{"company": "示例科技", "details": "负责订单接口。"}],
    }, runtime.domain_agent.session_id)
    return runtime


@pytest.mark.parametrize("query,tool_class,artifact_type", [
    ("帮我诊断简历", CVAnalyzerAgentTool, "resume_diagnosis"),
    ("查看修改建议", CVSuggestionsAgentTool, "resume_suggestions"),
])
@pytest.mark.parametrize("attempt_blocked_tools", [False, True])
def test_read_only_artifact_allows_model_summary_without_mutation(
    runtime, monkeypatch, query, tool_class, artifact_type, attempt_blocked_tools,
):
    tool_name = tool_class().name
    original = deepcopy(ResumeDataStore.get_data(runtime.domain_agent.session_id))
    summary = "订单接口经历体现了后端实践，但个人负责范围还不清晰。先厘清职责边界，再突出已有技术取舍。"
    artifact = {"type": artifact_type, "details": {"diagnosis_source": "llm"}}
    executed = []

    async def execute(_self, **_kwargs):
        executed.append(tool_name)
        return ToolResult(output=summary, structured_data=artifact)

    monkeypatch.setattr(tool_class, "execute", execute)
    model_calls = []
    forbidden = ("cv_editor_agent", "cv_analyzer_agent", "cv_suggestions_agent", "ask_user_question")

    async def model(_self, messages, **_kwargs):
        model_calls.append(messages)
        if len(model_calls) == 1:
            calls = (ToolCall(id="artifact", name=tool_name, arguments={"question": query}),)
            if attempt_blocked_tools:
                calls += tuple(
                    ToolCall(id=f"same-batch-{name}", name=name, arguments={})
                    for name in forbidden
                )
            yield AssistantChunk(kind="done", turn=ModelTurn(tool_calls=calls, stop_reason="tool_calls"))
            return
        if attempt_blocked_tools and len(model_calls) == 2:
            yield AssistantChunk(kind="done", turn=ModelTurn(
                tool_calls=tuple(ToolCall(id=name, name=name, arguments={}) for name in forbidden),
                stop_reason="tool_calls",
            ))
            return
        assert any(summary in m["content"] for m in messages if m["role"] == "tool")
        yield AssistantChunk(kind="text_delta", content=summary)
        yield AssistantChunk(kind="done", turn=ModelTurn(content=summary, stop_reason="stop"))

    monkeypatch.setattr(type(runtime), "stream_model_response", model)
    session_id = runtime.domain_agent.session_id

    async def collect():
        stream = PiCoreAgentStream(runtime, session_id, AgentStateMachine(session_id))
        return [event async for event in stream.execute(query)]

    events = asyncio.run(collect())
    assert len(model_calls) == (3 if attempt_blocked_tools else 2)
    assert executed == [tool_name]
    assert [
        event.data["tool"] for event in events if event.event_type.value == "tool_call"
    ] == [tool_name]
    assert events[-1].event_type.value == "agent_end"
    assert events[-1].data["success"]
    answers = [event.data for event in events if event.event_type.value == "answer"]
    assert [event["content"] for event in answers if event["is_complete"]] == [summary]
    results = [event.data for event in events if event.event_type.value == "tool_result"]
    assert sum(event["structured_data"] == artifact for event in results) == 1
    if attempt_blocked_tools:
        blocked = [event for event in events if event.event_type.value == "tool_error"]
        assert len(blocked) == 2 * len(forbidden)
    assert ResumeDataStore.get_data(session_id) == original
    assert runtime.memory.messages[-1].content == summary


@pytest.mark.parametrize("tool_class", [ShowResumeTool, CVReaderAgentTool])
def test_browser_reader_schemas_exclude_file_paths(tool_class):
    tool = tool_class()
    schema = tool.to_param()["function"]
    assert "file_path" not in schema["description"]
    for parameters in (tool.parameters, schema["parameters"]):
        assert "file_path" not in parameters["properties"]
        assert {"workExperience", "selfEvaluation"} <= set(
            parameters["properties"]["section"]["enum"]
        )


@pytest.mark.parametrize("section", ["workExperience", "selfEvaluation", "all"])
def test_reader_formats_work_and_self_evaluation(runtime, section):
    resume = ResumeDataStore.get_data(runtime.domain_agent.session_id)
    resume["selfEvaluation"] = "<p>善于梳理复杂业务，重视代码可维护性。</p>"
    reader = ReadCVContext()
    reader.set_resume_data(resume)
    assert {"workExperience", "selfEvaluation"} <= set(
        reader.parameters["properties"]["section"]["enum"]
    )
    formatted = asyncio.run(reader.execute(section))
    assert "Unknown section" not in formatted
    if section in {"workExperience", "all"}:
        assert "示例科技" in formatted
        assert "负责订单接口。" in formatted
    if section in {"selfEvaluation", "all"}:
        assert "Self Evaluation" in formatted
        assert "善于梳理复杂业务，重视代码可维护性。" in formatted
    assert "<p>" not in formatted
    for tool_class in (ShowResumeTool, CVReaderAgentTool):
        result = asyncio.run(tool_class(session_id=runtime.domain_agent.session_id).execute(section))
        assert result.error is None
        assert result.output == formatted


@pytest.mark.parametrize("tool_class", [ShowResumeTool, CVReaderAgentTool])
def test_reader_keeps_internal_file_loading(runtime, monkeypatch, tool_class):
    from backend.agent.utils import resume_parser

    parse = Mock(return_value={"selfEvaluation": "<p>内部导入的真实评价</p>"})
    monkeypatch.setattr(resume_parser, "parse_markdown_resume", parse)
    result = asyncio.run(tool_class(session_id=runtime.domain_agent.session_id).execute(
        section="selfEvaluation", file_path="internal-resume.md",
    ))
    parse.assert_called_once_with("internal-resume.md")
    assert result.error is None
    assert "内部导入的真实评价" in result.output
    assert "<p>" not in result.output


@pytest.mark.parametrize("prior", ["missing", "none", "stale", "no_shared_state"])
@pytest.mark.parametrize("explicit_context", [False, True])
def test_suggestions_auto_assess_in_one_call(runtime, monkeypatch, prior, explicit_context):
    domain = runtime.domain_agent
    state = domain._shared_state
    resume = ResumeDataStore.get_data(domain.session_id)
    original = deepcopy(resume)
    assessment = {
        "assessment_id": "fresh-assessment",
        "resume_ref": {
            "id": resume["resume_id"],
            "revision": ResumeGuidanceModule.resume_revision(resume),
        },
        "details": {"diagnosis_source": "llm", "suggestions": []},
    }
    if prior == "none":
        state.set("resume_guidance_assessment", None)
    elif prior == "stale":
        stale = deepcopy(assessment)
        stale["resume_ref"]["revision"] = "old-revision"
        stale["details"]["suggestions"] = [{"title": "过期建议"}]
        state.set("resume_guidance_assessment", stale)
    shared_state = None if prior == "no_shared_state" else state
    ResumeDataStore.set_session_jd(domain.session_id, "会话目标 JD")
    state.set("recent_user_context", "会话中的真实经历")
    kwargs = (
        {"session_jd": "本轮目标 JD", "conversation_context": "本轮真实经历"}
        if explicit_context else {}
    )
    expected_context = kwargs or {
        "session_jd": "会话目标 JD",
        "conversation_context": "会话中的真实经历" if shared_state else "",
    }
    suggestion = {
        "section": "experience", "severity": "warning", "status": "proposed",
        "title": "明确负责内容", "recommendation": "保留真实职责，精简重复表达。",
        "requires_facts": [],
    }

    async def suggest(resume_data, assessed, **context):
        if shared_state is not None:
            assert shared_state.get("resume_guidance_assessment") is assessment
        assessed["details"]["suggestions"] = [suggestion]
        return ResumeGuidanceModule.present(assessed, "suggestions")

    assess_mock = AsyncMock(return_value=assessment)
    suggest_mock = AsyncMock(side_effect=suggest)
    monkeypatch.setattr(ResumeGuidanceModule, "assess", assess_mock)
    monkeypatch.setattr(ResumeGuidanceModule, "suggest", suggest_mock)
    tool = CVSuggestionsAgentTool(
        session_id=domain.session_id, shared_state=shared_state, llm=domain.llm,
    )
    result = asyncio.run(tool.execute("查看修改建议", **kwargs))

    assess_mock.assert_awaited_once_with(resume, question="查看修改建议", **expected_context)
    suggest_mock.assert_awaited_once_with(resume, assessment, **expected_context)
    assert result.error is None
    assert result.structured_data["type"] == "resume_suggestions"
    assert result.structured_data["payload"]["suggestions"] == [suggestion]
    assert result.structured_data["resume_ref"] == assessment["resume_ref"]
    assert "本轮未修改简历" in result.output
    assert ResumeDataStore.get_data(domain.session_id) == original
    if shared_state is not None:
        cached = asyncio.run(tool.execute("再看看建议"))
        assert cached.structured_data == result.structured_data
        assert assess_mock.await_count == suggest_mock.await_count == 1


def test_suggestions_without_loaded_resume_do_not_assess(runtime, monkeypatch):
    domain = runtime.domain_agent
    ResumeDataStore.clear_data(domain.session_id)
    assess = AsyncMock()
    suggest = AsyncMock()
    monkeypatch.setattr(ResumeGuidanceModule, "assess", assess)
    monkeypatch.setattr(ResumeGuidanceModule, "suggest", suggest)
    result = asyncio.run(CVSuggestionsAgentTool(
        session_id=domain.session_id, shared_state=domain._shared_state, llm=domain.llm,
    ).execute("查看修改建议"))
    assert "No resume data loaded" in result.output
    assess.assert_not_awaited()
    suggest.assert_not_awaited()


@pytest.mark.parametrize("action", [None, {"type": "view_suggestions"}])
def test_view_suggestions_policy_without_prior_diagnosis(runtime, action):
    query = "查看这次诊断的修改建议" if action is None else "执行选定操作"
    runtime.memory.add_message(Message.user_message(query))
    asyncio.run(runtime.prepare_turn(query, action=action))
    policy = runtime.get_turn_policy()
    assert policy.view_suggestions
    assert not policy.diagnosis_only
    assert not policy.diagnosis_apply
    assert runtime.tool_block_reason("cv_suggestions_agent") is None
    for name in ("cv_editor_agent", "cv_analyzer_agent", "ask_user_question"):
        assert runtime.tool_block_reason(name)


@pytest.mark.parametrize("query,diagnosis_only", [
    ("直接帮我修改简历里的明显问题", False),
    ("诊断并直接改写工作经历", False),
    ("诊断并直接修改简历", False),
    ("直接帮我改简历", False),
    ("直接优化并改写简历", False),
    ("帮我改写工作经历", False),
    ("帮我全面诊断一下简历", True),
    ("帮我诊断", True),
    ("打个分", True),
    ("评估一下", True),
    ("帮我优化简历", True),
    ("帮我诊断简历，不要直接帮我修改", True),
    ("按照诊断建议帮我修改简历", True),
])
def test_explicit_edit_authorization_preserves_diagnosis_safety(runtime, query, diagnosis_only):
    runtime.memory.add_message(Message.user_message(query))
    asyncio.run(runtime.prepare_turn(query))
    assert runtime.get_turn_policy().diagnosis_only is diagnosis_only
    assert bool(runtime.tool_block_reason("cv_editor_agent")) is diagnosis_only
    if diagnosis_only:
        for name in ("cv_suggestions_agent", "ask_user_question", "ask_human"):
            assert runtime.tool_block_reason(name)
        assert runtime.tool_block_reason("cv_analyzer_agent") is None
