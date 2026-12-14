import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.agent.application import resume_diagnosis_engine as engine
from backend.agent.application.resume_diagnosis import build_resume_diagnosis
from backend.agent.prompt.manus import SYSTEM_PROMPT
from backend.agent.tool.ask_user_question_tool import AskUserQuestionTool


RESUME = {
    "resume_id": "issue-120",
    "basic": {"title": "后端开发工程师"},
    "experience": [{"details": "使用 Go 和 Redis 重构订单接口，耗时降低 35%。"}],
    "skillContent": "Go、Redis、MySQL",
}


@pytest.fixture
def diagnosis():
    return {
        "public_trace": ["核对结构", "核对成果", "核对面试证据", "核对岗位匹配"],
        "overall_evaluation": "订单接口有成果证据，仍需说明技术取舍。",
        "strengths": ["订单接口耗时降低 35%。"],
        "must_fix": [],
        "should_fix": ["Redis 的技术取舍未说明。"],
        "optional": [],
        "dimension_descriptions": {
            "content": "有明确的个人贡献。",
            "interview": "尚未说明技术取舍。",
            "matching": "Go 和 Redis 与后端岗位相关。",
        },
    }


def fake_llm(arguments):
    return SimpleNamespace(
        ask_tool=AsyncMock(return_value=SimpleNamespace(tool_calls=[
            SimpleNamespace(function=SimpleNamespace(arguments=json.dumps(arguments)))
        ]))
    )


def suggestion(index=0):
    return {
        "title": f"说明 Redis 技术取舍 {index}",
        "section": "experience",
        "severity": "warning",
        "original": RESUME["experience"][0]["details"],
        "recommendation": "说明 Redis 解决的瓶颈，保留已提供的 35% 结果。",
        "evidence": "原文有结果，但未说明缓存选型依据。",
        "requires_facts": [],
    }


def test_system_prompt_removes_conflicts_and_preserves_contracts():
    assert len(SYSTEM_PROMPT) < 7000
    for obsolete in (
        "## 整份优化规则", "技能模块 AI Native 润色专项规则", "按需补 AI Native",
        "立即调用 show_resume", "均按 STAR 重构", "（STAR）把每段重写",
        "同一次工具结果依次承载", "每问只给", "单句思考",
        "%%SUGGESTIONS%%", "%%END%%", "## 建议按钮协议",
    ):
        assert obsolete not in SYSTEM_PROMPT
    for required in (
        "真实是底线", "绝不编造", "不写公式化的 STAR", "list_resumes",
        "get_resume_detail", "show_resume", "generate_resume", "cv_suggestions_agent",
        "workExperience[N].details", "experience[N].details", "projects[N].description",
        "openSource[N].description", "skillContent", "education[N].description",
        "basic.summary", "selfEvaluation", 'class="custom-list"', "<strong>",
        "覆盖校验[漏删]", "疑似编造[新增数字]", "完整 URL", "不要用 `period`",
        "{directory}", "{context}",
    ):
        assert required in SYSTEM_PROMPT
    assert "目标岗位缺失且会影响当前任务时" in SYSTEM_PROMPT
    assert "本轮都只调用 `cv_analyzer_agent`" in SYSTEM_PROMPT


def test_diagnosis_and_suggestions_load_only_their_own_cached_skill(diagnosis):
    diagnosis_llm = fake_llm(diagnosis)
    assessment = asyncio.run(engine.ResumeGuidanceModule(llm=diagnosis_llm).assess(RESUME, "诊断"))
    diagnosis_prompt = diagnosis_llm.ask_tool.call_args.kwargs["system_msgs"][0]["content"]
    assert "[Skill: resume-diagnosis]" in diagnosis_prompt
    assert "[Skill: resume-suggest]" not in diagnosis_prompt
    assert "一次诊断同时产出" not in diagnosis_prompt
    assert assessment["details"]["suggestions"] == []

    suggestions_llm = fake_llm({"suggestions": [suggestion()]})
    envelope = asyncio.run(engine.ResumeGuidanceModule(llm=suggestions_llm).suggest(RESUME, assessment))
    diagnosis_llm.ask_tool.assert_awaited_once()
    suggestions_llm.ask_tool.assert_awaited_once()
    assert envelope["resume_ref"] == assessment["resume_ref"]
    suggestions_prompt = suggestions_llm.ask_tool.call_args.kwargs["system_msgs"][0]["content"]
    assert "[Skill: resume-suggest]" in suggestions_prompt
    assert "[Skill: resume-diagnosis]" not in suggestions_prompt
    assert "3-5" not in suggestions_prompt
    assert "同一次 cv_analyzer_agent 结果产生" not in suggestions_prompt
    assert envelope["source"]["assessment_id"] == assessment["assessment_id"]
    assert "submit_resume_diagnosis" in diagnosis_prompt
    assert "submit_resume_suggestions" in suggestions_prompt
    for loader, prompt in (
        (engine._guidance_system_prompt, diagnosis_prompt),
        (engine._suggestions_system_prompt, suggestions_prompt),
    ):
        hits = loader.cache_info().hits
        assert loader() == prompt
        assert loader.cache_info().hits == hits + 1


def test_optional_score_and_suggestion_tool_schemas():
    schema = engine._SUBMIT_DIAGNOSIS_TOOL["function"]["parameters"]
    assert "scores" not in schema["required"]
    scores = schema["properties"]["scores"]
    assert set(scores["required"]) == {"content", "interview", "matching"}
    for value in scores["properties"].values():
        assert value == {"type": "integer", "minimum": 0, "maximum": 100}
    suggestions = engine._SUBMIT_SUGGESTIONS_TOOL["function"]["parameters"]["properties"]["suggestions"]
    assert (suggestions["minItems"], suggestions["maxItems"]) == (0, 6)


@pytest.mark.parametrize("scores, expected, overall, screening", [
    ({"content": 88, "interview": 73, "matching": 94}, (88, 73, 94), 85, 84),
    ({"content": -10, "interview": 110, "matching": 50}, (0, 100, 50), 45, 45),
    ({"content": 0, "interview": 0, "matching": 0}, (0, 0, 0), 0, 0),
])
def test_llm_scores_update_all_card_fields(diagnosis, scores, expected, overall, screening):
    diagnosis["scores"] = scores
    payload = asyncio.run(engine.ResumeGuidanceModule(llm=fake_llm(diagnosis)).assess(RESUME, "诊断"))
    content, interview, matching = expected
    assert payload["summary"] == {
        "content_score": content, "quality_score": content,
        "interview_score": interview, "competitiveness_score": interview,
        "matching_score": matching, "overall_score": overall, "screening_score": screening,
    }
    assert tuple(payload["details"]["dimensions"][key]["score"] for key in scores) == expected
    assert payload["details"]["diagnosis_source"] == "llm"


@pytest.mark.parametrize("scores", [
    None, [], {}, {"content": 90},
    {"content": "90", "interview": 80, "matching": 70},
    {"content": True, "interview": 80, "matching": 70},
    {"content": 90.5, "interview": 80, "matching": 70},
])
def test_absent_or_invalid_scores_preserve_baseline(diagnosis, scores):
    if scores is not None:
        diagnosis["scores"] = scores
    baseline = build_resume_diagnosis(RESUME)
    payload = asyncio.run(engine.ResumeGuidanceModule(llm=fake_llm(diagnosis)).assess(RESUME, "诊断"))
    assert payload["summary"] == baseline["summary"]
    for key in ("content", "interview", "matching"):
        assert payload["details"]["dimensions"][key]["score"] == baseline["details"]["dimensions"][key]["score"]
    assert payload["details"]["overall_evaluation"] == diagnosis["overall_evaluation"]


def test_llm_findings_keep_up_to_six_per_category(diagnosis):
    findings = [f"具体证据 {index}" for index in range(8)]
    for key in ("strengths", "must_fix", "should_fix", "optional"):
        diagnosis[key] = findings
    payload = asyncio.run(engine.ResumeGuidanceModule(llm=fake_llm(diagnosis)).assess(RESUME, "诊断"))
    assert payload["details"]["strengths"] == findings[:6]
    assert all(items == findings[:6] for items in payload["details"]["issues"].values())


@pytest.mark.parametrize("count", [1, 2, 6, 7])
def test_real_suggestions_are_not_replaced_or_padded(count):
    raw = [suggestion(index) for index in range(count)]
    raw[0]["requires_facts"] = ["缓存选型依据"]
    raw[0]["proposed"] = "未经确认的改写"
    assessment = build_resume_diagnosis(RESUME)
    assessment["assessment_id"] = "assessment_120"
    envelope = asyncio.run(engine.ResumeGuidanceModule(
        llm=fake_llm({"suggestions": [None, {}, *raw]}),
    ).suggest(RESUME, assessment))
    normalized = envelope["payload"]["suggestions"]
    assert [item["title"] for item in normalized] == [item["title"] for item in raw[:6]]
    assert normalized[0]["status"] == "needs_fact"
    assert "proposed" not in normalized[0]
    assert all(item["assessment_id"] == "assessment_120" for item in normalized)
    assert all(item["resume_ref"]["revision"] for item in normalized)
    assert len({item["suggestion_id"] for item in normalized}) == min(count, 6)
    assert assessment["details"]["suggestions"] == normalized


@pytest.mark.parametrize("raw", [None, [], "invalid", [None, {}, {"title": "没有证据"}]])
def test_unusable_suggestions_use_baseline(raw):
    assessment = build_resume_diagnosis(RESUME)
    expected = engine._baseline_suggestions(assessment)
    envelope = asyncio.run(engine.ResumeGuidanceModule(
        llm=fake_llm({"suggestions": raw}),
    ).suggest(RESUME, assessment))
    assert [item["title"] for item in envelope["payload"]["suggestions"]] == [item["title"] for item in expected]


@pytest.mark.parametrize("count, multi_select", [(2, False), (3, None), (5, True)])
def test_question_tool_preserves_custom_options(count, multi_select):
    options = [{"label": f"方向 {index}", "description": f"方向说明 {index}"} for index in range(count)]
    raw = {"question": "你考虑哪些方向？", "header": "方向", "options": options}
    if multi_select is not None:
        raw["multiSelect"] = multi_select
    result = asyncio.run(AskUserQuestionTool().execute(questions=[raw]))
    question = result.structured_data["questions"][0]
    assert question["options"] == options
    assert question["multiSelect"] is (multi_select is True)
    schema = AskUserQuestionTool().parameters["properties"]["questions"]["items"]
    assert schema["required"] == ["question", "header"]
    assert schema["properties"]["options"]["minItems"] == 2
    assert schema["properties"]["options"]["maxItems"] == 5
    assert schema["properties"]["multiSelect"] == {"type": "boolean", "default": False}


@pytest.mark.parametrize("options", [
    None, [], "invalid", [{"label": "仅一个", "description": ""}],
    [{"label": "过多", "description": ""}] * 6,
    [{"label": "缺说明"}, {"label": "正常", "description": "说明"}],
    [{"label": 123, "description": "说明"}, {"label": "正常", "description": "说明"}],
    [{"label": " ", "description": "说明"}, {"label": "正常", "description": "说明"}],
])
def test_question_tool_invalid_or_missing_options_keep_legacy_defaults(options):
    question = {"question": "补充项目背景？", "header": "项目"}
    if options is not None:
        question["options"] = options
    result = asyncio.run(AskUserQuestionTool().execute(questions=[question]))
    assert result.structured_data == {"type": "ask_question", "questions": [{
        **{key: question[key] for key in ("question", "header")},
        "options": [
            {"label": "直接填写", "description": "点此后在输入框里填写"},
            {"label": "直接跳过", "description": "没有或不想加,该项保持原样"},
        ],
        "multiSelect": False,
    }]}
