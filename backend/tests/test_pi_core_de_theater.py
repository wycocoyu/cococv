import asyncio
import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.agent.application.resume_diagnosis import build_resume_diagnosis
from backend.agent.application.resume_diagnosis_engine import (
    ResumeGuidanceModule,
    _loads_tool_json,
    format_diagnosis_markdown,
    format_suggestions_markdown,
)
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
from backend.agent.tool.cv_analyzer_agent_tool import CVAnalyzerAgentTool
from backend.agent.tool.cv_editor_agent_tool import CVEditorAgentTool
from backend.agent.tool.cv_suggestions_agent_tool import CVSuggestionsAgentTool
from backend.agent.tool.get_resume_detail_tool import GetResumeDetailTool
from backend.agent.tool.list_resumes_tool import ListResumesTool
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.web.streaming.state_machine import AgentStateMachine
from backend.latex_utils import xelatex_install_hint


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


@pytest.fixture
def report_guidance():
    resume = {
        "resume_id": "paper-report",
        "basic": {"title": "后端工程师"},
        "experience": [{"details": "使用 Go 和 Redis 重构订单接口，耗时降低 35%。"}],
        "skillContent": "Go、Redis、MySQL",
    }
    diagnosis = {
        "overall_evaluation": "订单接口已有 **35%** 的耗时改善，但教育经历缺失。",
        "strengths": ["Go 接口耗时降低 35%，结果明确。"],
        "must_fix": ["教育经历为空，无法核验学历和毕业时间。"],
        "should_fix": ["Redis 缓存选型依据未说明。"],
        "optional": ["技能栏可按实际使用场景分组。"],
        "dimension_descriptions": {
            "content": "教育模块为空，主体经历已有具体成果。",
            "interview": "需要解释 Redis 的选型依据。",
            "matching": "Go 和 Redis 与后端岗位相关。",
        },
    }
    suggestions = {"suggestions": [
        {
            "title": "补全教育经历", "section": "education", "severity": "critical",
            "original": "", "recommendation": "补充真实的院校和在读时间。",
            "proposed": "示例大学，GPA 4.0", "evidence": "教育模块为空。",
            "requires_facts": ["院校", "在读时间"],
        },
        {
            "title": "突出接口优化结果", "section": "experience", "severity": "warning",
            "original": resume["experience"][0]["details"],
            "recommendation": "保留已有结果，先交代个人动作。",
            "proposed": "使用 Go 和 Redis 优化订单接口，耗时降低 35%。",
            "evidence": "原文已有 35% 的结果依据。", "requires_facts": [],
        },
        {
            "title": "整理技能分组", "section": "skills", "severity": "suggestion",
            "original": "Go、Redis、MySQL", "recommendation": "按语言、缓存和数据库分组。",
            "evidence": "技能栏当前为并列技术词。", "requires_facts": [],
        },
    ]}
    responses = [SimpleNamespace(tool_calls=[SimpleNamespace(
        function=SimpleNamespace(arguments=json.dumps(arguments, ensure_ascii=False)),
    )]) for arguments in (diagnosis, suggestions)]
    llm = SimpleNamespace(ask_tool=AsyncMock(side_effect=responses))
    return ResumeGuidanceModule(llm=llm), resume


def assert_paper_report(payload, title):
    assert payload["report_title"] == title
    assert payload["report_markdown"].startswith(f"# {title}\n")
    assert 1 <= len(payload["preview_lines"]) <= 4
    for line in payload["preview_lines"]:
        assert line == line.strip()
        assert 1 <= len(line) <= 60
        assert not line.startswith(("#", "-", "*"))
        assert "**" not in line


@pytest.mark.parametrize("fail", [False, True])
def test_assessment_report_preserves_legacy_data_and_replays(report_guidance, fail):
    guidance, resume = report_guidance
    if fail:
        guidance.llm.ask_tool.side_effect = RuntimeError("Provider unavailable")
    assessment = asyncio.run(guidance.assess(resume, "诊断"))
    baseline = build_resume_diagnosis(resume)
    assert baseline.keys() <= assessment.keys()
    assert baseline["details"].keys() <= assessment["details"].keys()
    for key in ("type", "status", "tool", "resume", "summary"):
        assert assessment[key] == baseline[key]
    assert assessment["details"]["actions"] == []
    assert assessment["details"]["suggestions"] == []
    assert assessment["details"]["diagnosis_source"] == ("heuristic_fallback" if fail else "llm")
    assert_paper_report(assessment, "简历深度诊断报告")
    markdown = assessment["report_markdown"]
    for heading in ("整体判断", "核心短板与优先改进项", "已立住的优势", "分维度审视"):
        assert f"\n## {heading}\n" in markdown
    assert assessment["details"]["overall_evaluation"] in markdown
    for key, severity in (("must_fix", "必须修改"), ("should_fix", "建议修改"), ("optional", "可选优化")):
        for issue in assessment["details"]["issues"][key]:
            assert f"- **[{severity}]** {issue}" in markdown
    for strength in assessment["details"]["strengths"]:
        assert f"- {strength}" in markdown
    for key, label in (("content", "结构与内容"), ("interview", "面试风险"), ("matching", "岗位匹配")):
        assert f"### {label}\n\n{assessment['details']['dimensions'][key]['description']}" in markdown

    before = deepcopy(assessment)
    envelope = guidance.present(assessment, "diagnosis")
    assert assessment == before
    assert envelope["payload"] == assessment
    assert_paper_report(envelope, "简历深度诊断报告")
    for key in ("schema_version", "artifact_id", "kind", "resume_ref", "source"):
        assert envelope[key] == assessment[key]
    legacy = {key: value for key, value in assessment.items()
              if key not in {"report_title", "report_markdown", "preview_lines"}}
    assert guidance.present(legacy, "diagnosis") == envelope
    assert "report_markdown" not in legacy


@pytest.mark.parametrize("fail", [False, True])
def test_suggestions_report_preserves_items_and_fact_boundaries(report_guidance, fail):
    guidance, resume = report_guidance
    assessment = asyncio.run(guidance.assess(resume, "诊断"))
    before = deepcopy(assessment)
    if fail:
        guidance.llm.ask_tool.side_effect = RuntimeError("Provider unavailable")
    envelope = asyncio.run(guidance.suggest(resume, assessment))
    payload = envelope["payload"]
    assert envelope["kind"] == "resume_suggestions"
    assert envelope["schema_version"] == assessment["schema_version"]
    assert envelope["artifact_id"] == f"suggestions_{assessment['assessment_id']}"
    assert envelope["resume_ref"] == assessment["resume_ref"]
    assert envelope["source"] == {"skill": "resume-suggest", "assessment_id": assessment["assessment_id"]}
    assert payload["assessment_id"] == assessment["assessment_id"]
    assert payload["suggestions"] == assessment["details"]["suggestions"]
    before["details"]["suggestions"] = payload["suggestions"]
    assert assessment == before
    assert guidance.present(assessment, "suggestions") == envelope
    for report in (envelope, payload):
        assert_paper_report(report, "简历修改建议清单")
    for key in ("report_title", "report_markdown", "preview_lines"):
        assert envelope[key] == payload[key]
    sections = payload["report_markdown"].split("\n## ")[1:]
    assert len(sections) == len(payload["suggestions"])
    for index, (item, section) in enumerate(zip(payload["suggestions"], sections), start=1):
        assert {"suggestion_id", "assessment_id", "section", "severity", "title", "original",
                "recommendation", "evidence", "requires_facts", "status", "resume_ref"} <= item.keys()
        assert item["assessment_id"] == assessment["assessment_id"]
        assert item["resume_ref"] == assessment["resume_ref"]
        assert section.startswith(f"{index}. {item['title']}（")
        assert f"- **现状与缺口**：{item['original'] or item['evidence']}" in section
        assert f"- **判断依据**：{item['evidence']}" in section
        if item["requires_facts"]:
            assert f"- **需补充真实细节**：{'、'.join(item['requires_facts'])}（不编造占位数字）" in section
            assert "**修改方案**" not in section
        else:
            assert f"- **修改方案**：{item.get('proposed') or item['recommendation']}" in section
    if not fail:
        assert "示例大学" not in payload["report_markdown"]
        assert "GPA 4.0" not in payload["report_markdown"]
        assert "## 1. 补全教育经历（教育经历）" in payload["report_markdown"]
        assert payload["preview_lines"] == [
            "补全教育经历（教育经历）", "突出接口优化结果（工作与实习经历）", "整理技能分组（技能）",
        ]


def test_report_formatters_keep_previews_plain_bounded_and_deterministic():
    assessment = build_resume_diagnosis({})
    assessment["details"]["overall_evaluation"] = "**已有证据**" + "具体内容" * 30
    assessment["details"]["strengths"] = []
    title, markdown, preview = format_diagnosis_markdown(assessment)
    assert "## 已立住的优势" not in markdown
    assert preview[0] == ("已有证据" + "具体内容" * 30)[:60]
    assert len(preview) == 4
    assert (title, markdown, preview) == format_diagnosis_markdown(assessment)

    item = {
        "title": "**补充依据**" + "具体内容" * 30, "section": "projects",
        "original": "结果缺少依据", "recommendation": "提供实际测量方法",
        "proposed": "凭空编造的成果", "evidence": "原文没有测量方法",
        "status": "needs_fact", "requires_facts": [],
    }
    before = deepcopy(item)
    title, markdown, preview = format_suggestions_markdown([item] * 6)
    assert len(preview) == 4
    assert all(line == ("补充依据" + "具体内容" * 30)[:60] for line in preview)
    assert "凭空编造的成果" not in markdown
    assert "- **需补充真实细节**：提供实际测量方法（不编造占位数字）" in markdown
    assert (title, markdown, preview) == format_suggestions_markdown([item] * 6)
    assert item == before
    assert format_suggestions_markdown([]) == (
        "简历修改建议清单", "# 简历修改建议清单\n\n当前没有需要修改的建议。", ["当前没有需要修改的建议。"],
    )


def test_report_fields_pass_through_tools_and_cached_suggestions(runtime, report_guidance):
    guidance, resume = report_guidance
    session = runtime.domain_agent.session_id
    state = runtime.domain_agent._shared_state
    ResumeDataStore.set_data(resume, session)
    analyzer = CVAnalyzerAgentTool(session_id=session, shared_state=state, llm=guidance.llm)
    suggestions = CVSuggestionsAgentTool(session_id=session, shared_state=state, llm=guidance.llm)
    diagnosis = asyncio.run(analyzer.execute("诊断"))
    assert diagnosis.structured_data == state.get("resume_guidance_assessment")
    assert_paper_report(diagnosis.structured_data, "简历深度诊断报告")
    result = asyncio.run(suggestions.execute("查看修改建议"))
    cached = asyncio.run(suggestions.execute("再次查看修改建议"))
    expected = guidance.present(state.get("resume_guidance_assessment"), "suggestions")
    assert result.structured_data == {"type": "resume_suggestions", **expected}
    assert cached.structured_data == result.structured_data
    assert_paper_report(result.structured_data, "简历修改建议清单")
    assert_paper_report(result.structured_data["payload"], "简历修改建议清单")
    assert guidance.llm.ask_tool.await_count == 2


# ---- 工具参数解析韧性：线上 DeepSeek 返回围栏/原始换行/尾随逗号 ----


@pytest.mark.parametrize("raw", [
    '{"a": 1}',
    '```json\n{"a": 1}\n```',
    'Here you go: {"a": 1} — done.',
    '{"a": "第一行\n第二行"}',
    '{"a": [1, 2,], "b": {"c": 1,},}',
])
def test_loads_tool_json_tolerates_fences_control_chars_and_trailing_commas(raw):
    parsed = _loads_tool_json(raw)

    assert isinstance(parsed, dict)
    assert "a" in parsed


def test_loads_tool_json_rejects_non_objects_and_garbage():
    for raw in ("[1, 2]", "", "not json at all"):
        with pytest.raises(ValueError):
            _loads_tool_json(raw)


def test_diagnosis_retries_once_when_tool_payload_is_unusable():
    valid = json.dumps({"overall_evaluation": "有后端实践，需要补充职责依据。"}, ensure_ascii=False)
    responses = [
        SimpleNamespace(tool_calls=[SimpleNamespace(
            function=SimpleNamespace(arguments='{"overall_evaluation": "被截断'),
        )]),
        SimpleNamespace(tool_calls=[SimpleNamespace(
            function=SimpleNamespace(arguments=valid),
        )]),
    ]
    llm = SimpleNamespace(ask_tool=AsyncMock(side_effect=responses))

    payload = asyncio.run(ResumeGuidanceModule(llm=llm).assess(
        {"basic": {"title": "后端工程师"}}, "诊断简历",
    ))

    assert llm.ask_tool.await_count == 2
    assert payload["details"]["diagnosis_source"] == "llm"


def test_diagnosis_does_not_retry_when_provider_is_down():
    llm = SimpleNamespace(ask_tool=AsyncMock(side_effect=RuntimeError("upstream unavailable")))

    payload = asyncio.run(ResumeGuidanceModule(llm=llm).assess(
        {"basic": {"title": "后端工程师"}}, "诊断简历",
    ))

    assert llm.ask_tool.await_count == 1
    assert payload["details"]["diagnosis_source"] == "heuristic_fallback"


def test_suggestions_retry_once_when_tool_payload_is_unusable():
    assessment = asyncio.run(ResumeGuidanceModule(
        llm=SimpleNamespace(ask_tool=AsyncMock(side_effect=RuntimeError("offline")))
    ).assess({"basic": {"title": "后端工程师"}}, "诊断"))
    suggestion = {
        "title": "补全教育经历", "section": "education", "severity": "critical",
        "original": "教育经历为空", "recommendation": "补充真实院校与学历。",
        "evidence": "无可核验教育背景。", "requires_facts": ["院校"],
    }
    responses = [
        SimpleNamespace(tool_calls=[SimpleNamespace(
            function=SimpleNamespace(arguments='{"suggestions": ['),
        )]),
        SimpleNamespace(tool_calls=[SimpleNamespace(
            function=SimpleNamespace(
                arguments=json.dumps({"suggestions": [suggestion]}, ensure_ascii=False)
            ),
        )]),
    ]
    llm = SimpleNamespace(ask_tool=AsyncMock(side_effect=responses))

    envelope = asyncio.run(ResumeGuidanceModule(llm=llm).suggest(
        {"basic": {"title": "后端工程师"}}, assessment,
    ))

    assert llm.ask_tool.await_count == 2
    assert envelope["payload"]["suggestions"][0]["title"] == "补全教育经历"


# ---- 诊断误报：GPA 写在描述里、实习岗没有工作经历 ----


def _intern_resume(target: str):
    return {
        "resume_id": "intern-target",
        "basic": {"title": target},
        "education": [{
            "school": "示例大学", "major": "计算机科学与技术", "degree": "本科",
            "startDate": "2022.09", "endDate": "2026.06",
            "description": "GPA 3.8/4.0，专业排名前 5%",
        }],
        "experience": [],
        "projects": [{
            "name": "订单服务重构", "role": "核心开发", "date": "2025.03 - 2025.07",
            "description": (
                "使用 Go 与 Redis 重构后端订单接口，接口耗时降低 35%，"
                "核心接口 QPS 提升 2 倍，并补充了压测与回滚方案。"
            ),
        }],
        "skillContent": "Go、Redis、MySQL",
    }


def test_gpa_written_inside_education_description_is_not_flagged_as_missing():
    payload = build_resume_diagnosis(_intern_resume("后端开发工程师"))

    issues = payload["details"]["issues"]
    assert not any("未提供 GPA 或专业排名" in issue for issue in issues["optional"])
    assert not any("未提供 GPA 或专业排名" in issue for issue in issues["should_fix"])


def test_intern_target_with_projects_is_not_told_work_experience_is_empty():
    payload = build_resume_diagnosis(_intern_resume("后端开发实习生"))

    issues = payload["details"]["issues"]
    assert not any("工作或实习经历为空" in issue for issue in issues["must_fix"])
    assert any("暂无工作或实习经历" in issue for issue in issues["optional"])


def test_intern_target_with_projects_gets_partial_credit():
    intern = build_resume_diagnosis(_intern_resume("后端开发实习生"))["summary"]
    social = build_resume_diagnosis(_intern_resume("后端开发工程师"))["summary"]

    assert intern["content_score"] - social["content_score"] == 8
    assert intern["interview_score"] - social["interview_score"] == 6
    assert intern["matching_score"] - social["matching_score"] == 4


def test_social_target_without_work_experience_still_gets_must_fix():
    payload = build_resume_diagnosis(_intern_resume("后端开发工程师"))

    assert any(
        "工作或实习经历为空" in issue
        for issue in payload["details"]["issues"]["must_fix"]
    )


# ---- patch 卡标题人话化 ----


@pytest.mark.parametrize("path, expected", [
    ("basic.summary", "个人总结"),
    ("summary", "个人总结"),
    ("selfEvaluation", "个人总结"),
    ("basic.city", "所在城市"),
    ("basic.location", "所在城市"),
    ("basic.title", "求职意向"),
    ("objective", "求职意向"),
    ("basic.email", "联系邮箱"),
    ("basic.phone", "联系电话"),
    ("basic.name", "姓名"),
    ("skillContent", "专业技能"),
    ("skills", "专业技能"),
    ("workExperience", "工作经历"),
    ("openSource", "开源经历"),
    ("open_source", "开源经历"),
    ("awards", "荣誉奖项"),
])
def test_humanize_path_never_leaks_raw_field_paths(path, expected):
    assert CVEditorAgentTool()._humanize_path(path) == expected


# ---- XeLaTeX 安装提示按真实平台分支 ----


def test_xelatex_install_hint_is_macos_specific(monkeypatch):
    monkeypatch.setattr("sys.platform", "darwin")

    hint = xelatex_install_hint()

    assert "brew install --cask basictex" in hint
    assert "winget install" not in hint


def test_xelatex_install_hint_is_linux_specific(monkeypatch):
    monkeypatch.setattr("sys.platform", "linux")
    monkeypatch.setattr("os.name", "posix")

    hint = xelatex_install_hint()

    assert "texlive-xetex" in hint
    assert "brew install" not in hint

