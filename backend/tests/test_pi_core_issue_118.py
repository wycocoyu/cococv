import asyncio
import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.agent.agent.shared_state import AgentSharedState
from backend.agent.application.resume_diagnosis_engine import ResumeGuidanceModule
from backend.agent.cltp.storage.conversation_storage import FileConversationStorage
from backend.agent.llm import LLM
from backend.agent.memory import Intent
from backend.agent.pi_core.context import CompactionPolicy, compact_context
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.pi_core.types import AgentMessage, ToolCall
from backend.agent.schema import Message
from backend.agent.tool.cv_analyzer_agent_tool import CVAnalyzerAgentTool
from backend.agent.tool.cv_suggestions_agent_tool import CVSuggestionsAgentTool
from backend.agent.tool.resume_data_store import ResumeDataStore


RESUME = {
    "resume_id": "resume-118",
    "basic": {
        "name": "测试用户",
        "title": "后端工程师",
        "email": "private@example.com",
        "phone": "13800000000",
        "location": "科苑路88号",
    },
    "experience": [{"company": "示例科技", "details": "Go 接口耗时降低35%。"}],
    "education": [],
    "projects": [],
}
JD = "招聘后端工程师，要求熟悉 Go、Redis、MySQL，负责高并发接口设计并能说明性能优化的技术取舍。"
CONTEXT = "希望投递后端岗位，接口耗时降低35%，不要编造项目事实。"
STATE_KEYS = (
    "resume_diagnosis_completed_for",
    "resume_guidance_assessment",
    "diagnosis_apply_pending",
    "recent_user_context",
)


@pytest.fixture(autouse=True)
def isolated_store(monkeypatch):
    for name in ("_data_by_session", "_shared_state_by_session", "_meta_by_session", "_jd_by_session", "_progress_by_session"):
        monkeypatch.setattr(ResumeDataStore, name, {})
    monkeypatch.setattr(ResumeDataStore, "_data", None)


@pytest.fixture
def runtime(monkeypatch):
    llm = object.__new__(LLM)
    llm.model = "offline-test"
    llm.ask = AsyncMock(side_effect=AssertionError("No external LLM calls"))
    monkeypatch.setattr(LLM, "create_isolated", lambda **kwargs: llm)
    runtime = ResumeAgentRuntime(session_id="issue-118", llm=llm)
    runtime.domain_agent._intent_router.decide = AsyncMock(return_value=SimpleNamespace(
        intent=Intent.UNKNOWN, intent_source="test", compound_hint=False,
    ))
    return runtime


class RecordingGuidanceLLM:
    def __init__(self, fail=False):
        self.calls = []
        self.fail = fail

    async def ask_tool(self, **kwargs):
        self.calls.append(kwargs)
        if self.fail:
            raise RuntimeError("Provider unavailable")
        if kwargs["tools"][0]["function"]["name"] == "submit_resume_diagnosis":
            arguments = {
                "public_trace": ["结构有缺口", "成果降低35%", "检查技术取舍", "后端方向匹配"],
                "overall_evaluation": "测试用户已有后端成果，科苑路88号不应复述。",
                "strengths": ["接口耗时降低35%"],
                "must_fix": ["补全教育背景"],
                "should_fix": ["说明 Redis 技术取舍"],
                "optional": ["按熟练度分组技能"],
                "dimension_descriptions": {
                    "content": "教育背景缺失",
                    "interview": "Redis 技术取舍是面试风险",
                    "matching": "可投递 Go 后端岗位",
                },
            }
        else:
            arguments = {"suggestions": [
                {"title": title, "section": section, "severity": severity,
                 "original": "已有简历证据", "recommendation": recommendation,
                 "evidence": "缺少技术取舍或背景", "requires_facts": facts}
                for title, section, severity, recommendation, facts in (
                    ("补全教育背景", "education", "critical", "补充真实院校", ["院校"]),
                    ("说明 Redis 技术取舍", "experience", "warning", "保留35%的成果", []),
                    ("聚焦后端", "basic", "suggestion", "测试用户不要复述科苑路88号", []),
                )
            ]}
        return SimpleNamespace(tool_calls=[SimpleNamespace(
            function=SimpleNamespace(arguments=json.dumps(arguments, ensure_ascii=False)),
        )])


@pytest.mark.parametrize("fail", [False, True])
def test_diagnosis_output_exposes_facts_without_identity_and_keeps_card(fail):
    session = "diagnosis"
    ResumeDataStore.set_data(deepcopy(RESUME), session)
    state = AgentSharedState(session)
    llm = RecordingGuidanceLLM(fail=fail)
    result = asyncio.run(CVAnalyzerAgentTool(session_id=session, shared_state=state, llm=llm).execute("诊断"))

    assert result.structured_data == state.get("resume_guidance_assessment")
    summary = json.loads(result.output.split("\n", 1)[1])
    assert summary["scores"] == result.structured_data["summary"]
    assert set(summary["dimensions"]) == set(result.structured_data["details"]["dimensions"])
    assert all(summary[key] for key in ("overall_evaluation", "strengths", "must_fix", "should_fix", "optional"))
    for private in RESUME["basic"].values():
        if private != "后端工程师":
            assert private not in result.output
    if not fail:
        assert "面试风险" in result.output
        assert "Go 后端岗位" in result.output
        assert "35%" in result.output
        assert "测试用户" in result.structured_data["details"]["overall_evaluation"]


def test_tools_ground_both_llm_calls_and_cached_suggestion_output():
    session = "grounded-tools"
    ResumeDataStore.set_data(deepcopy(RESUME), session)
    ResumeDataStore.set_session_jd(session, JD)
    state = AgentSharedState(session, initial={"recent_user_context": CONTEXT})
    llm = RecordingGuidanceLLM()
    analyzer = CVAnalyzerAgentTool(session_id=session, shared_state=state, llm=llm)
    suggestions = CVSuggestionsAgentTool(session_id=session, shared_state=state, llm=llm)

    asyncio.run(analyzer.execute("诊断"))
    result = asyncio.run(suggestions.execute("查看修改建议"))
    cached = asyncio.run(suggestions.execute("再次查看"))

    assert len(llm.calls) == 2
    for call in llm.calls:
        prompt = call["messages"][0]["content"]
        assert JD in prompt
        assert CONTEXT in prompt
    assert cached.output == result.output
    assert cached.structured_data == result.structured_data
    items = result.structured_data["payload"]["suggestions"]
    assert items == state.get("resume_guidance_assessment")["details"]["suggestions"]
    assert "1. [education|critical|needs_fact] 补全教育背景 — 补充真实院校 / requires_facts: 院校" in result.output
    assert "2. [experience|warning|proposed]" in result.output
    assert "35%" in result.output
    assert "测试用户" not in result.output
    assert "科苑路88号" not in result.output


def test_guidance_optional_context_is_bounded_and_redacted():
    llm = RecordingGuidanceLLM()
    guidance = ResumeGuidanceModule(llm=llm)
    kwargs = {
        "session_jd": JD + "测试用户 private@example.com 13800000000 科苑路88号" + "x" * 2100 + "JD_OVER_LIMIT",
        "conversation_context": CONTEXT + "测试用户" + "y" * 1300 + "CONTEXT_OVER_LIMIT",
    }
    assessment = asyncio.run(guidance.assess(RESUME, "诊断", **kwargs))
    asyncio.run(guidance.suggest(RESUME, assessment, **kwargs))
    for call in llm.calls:
        prompt = call["messages"][0]["content"]
        assert JD in prompt and CONTEXT in prompt
        assert "JD_OVER_LIMIT" not in prompt
        assert "CONTEXT_OVER_LIMIT" not in prompt
        assert "测试用户" not in prompt
        assert "private@example.com" not in prompt
        assert "13800000000" not in prompt
        assert "科苑路88号" not in prompt


@pytest.mark.parametrize("label", ["【目标岗位 JD】\n", "目标岗位 JD: ", "职位描述：", "岗位要求："])
def test_prepare_turn_pins_jd_and_carries_recent_user_facts(runtime, label):
    domain = runtime.domain_agent
    session = domain.session_id
    ResumeDataStore.set_data(deepcopy(RESUME), session)
    asyncio.run(runtime.prepare_turn(label + JD))
    assert ResumeDataStore.get_session_jd(session) == JD
    assert "## 目标岗位 JD（会话级）\n" + JD in runtime.get_system_prompt()

    asyncio.run(runtime.prepare_turn(CONTEXT + "测试用户 private@example.com 13800000000 科苑路88号"))
    asyncio.run(runtime.prepare_turn("查看面试风险"))
    recent = domain._shared_state.get("recent_user_context")
    assert CONTEXT in recent and "查看面试风险" in recent
    assert "测试用户" not in recent and "private@example.com" not in recent
    assert "13800000000" not in recent and "科苑路88号" not in recent
    assert ResumeDataStore.get_session_jd(session) == JD
    assert JD in runtime.get_system_prompt()
    assert ResumeDataStore.get_session_jd("other-session") == ""
    for index in range(4):
        asyncio.run(runtime.prepare_turn("用户事实" * 200 + str(index)))
    assert len(domain._shared_state.get("recent_user_context")) <= 1200


@pytest.mark.parametrize("query", ["帮我分析 JD 匹配度", "目标岗位 JD: 后端", "岗位要求：了解 Go"])
def test_prepare_turn_does_not_treat_jd_mentions_as_a_block(runtime, query):
    asyncio.run(runtime.prepare_turn(query))
    assert ResumeDataStore.get_session_jd(runtime.domain_agent.session_id) == ""
    assert "## 目标岗位 JD（会话级）" not in runtime.get_system_prompt()


def test_pinned_jd_is_capped_without_changing_next_step(runtime):
    builder = runtime.domain_agent._prompt_builder
    async def generate():
        return await builder.generate("你好", Intent.UNKNOWN, resume_loaded=False,
                                      current_resume_path=None, recent_messages=[])
    original, next_step = asyncio.run(generate())
    ResumeDataStore.set_session_jd(runtime.domain_agent.session_id, "j" * 2100)
    pinned, pinned_next_step = asyncio.run(generate())
    assert pinned == original + "\n\n## 目标岗位 JD（会话级）\n" + "j" * 2000
    assert pinned_next_step == next_step


@pytest.mark.parametrize("budget,compacted_roles", [
    (1600, {"tool"}), (1200, {"tool", "assistant"}), (900, {"tool", "assistant", "user"}),
])
def test_compaction_strict_priority_and_user_excerpt(budget, compacted_roles):
    history = [
        AgentMessage(role="user", content="目标后端，耗时降低35%。" + "u" * 487),
        AgentMessage(role="assistant", content="a" * 500),
        AgentMessage(role="tool", content="t" * 1200),
        AgentMessage(role="user", content="最新事实" + "r" * 496),
    ]
    compacted = compact_context(history, CompactionPolicy(max_chars=budget, keep_recent_messages=1))
    assert {m.role for m in compacted if m.metadata.get("compacted")} == compacted_roles
    assert compacted[-1] is history[-1]
    assert history[2].content == "t" * 1200
    if "user" in compacted_roles:
        assert compacted[0].content == "[Compacted user context] " + history[0].content[:160]
    else:
        assert compacted[0] is history[0]
    assert compact_context(compacted, CompactionPolicy(max_chars=100, keep_recent_messages=1))[0].content == (
        "[Compacted user context] " + history[0].content[:160]
    )


def test_compaction_preserves_system_recent_messages_and_tool_pairing():
    call = ToolCall("call-118", "cv_analyzer_agent", {"question": "诊断"})
    history = [
        AgentMessage(role="system", content="s" * 500),
        AgentMessage(role="user", content="目标后端" + "u" * 500),
        AgentMessage(role="assistant", content="a" * 500, tool_calls=(call,)),
        AgentMessage(role="tool", content="t" * 500, tool_call_id=call.id),
        AgentMessage(role="user", content="新事实" * 500),
        AgentMessage(role="assistant", content="新回答" * 500),
    ]
    compacted = compact_context(history, CompactionPolicy(max_chars=100, keep_recent_messages=2))
    assert len(compacted) == len(history)
    assert compacted[0] is history[0]
    assert compacted[-2:] == history[-2:]
    assert compacted[2].tool_calls == (call,)
    assert compacted[3].tool_call_id == call.id


@pytest.mark.parametrize("key", STATE_KEYS)
def test_shared_state_only_snapshot_exists_and_round_trips(key):
    state = AgentSharedState("source", initial={key: None, "ephemeral": "not durable"})
    ResumeDataStore.set_shared_state("source", state)
    snapshot = ResumeDataStore.snapshot("source")
    assert snapshot is not None and snapshot["progress"] is None
    assert snapshot["shared_state"] == {key: None}
    ResumeDataStore.restore_snapshot("target", snapshot)
    restored = ResumeDataStore._shared_state_by_session["target"]
    assert restored.session_id == "target" and restored.has(key)
    assert not restored.has("ephemeral")


@pytest.mark.parametrize("registered", [False, True])
def test_workflow_state_survives_storage_restore_and_native_initialization(tmp_path, runtime, registered):
    session = "restored"
    llm = RecordingGuidanceLLM()
    assessment = asyncio.run(ResumeGuidanceModule(llm=llm).assess(RESUME, "诊断"))
    expected = {
        "resume_diagnosis_completed_for": RESUME["resume_id"],
        "resume_guidance_assessment": assessment,
        "diagnosis_apply_pending": {"mode": "single", "index": 1},
        "recent_user_context": CONTEXT,
    }
    ResumeDataStore.set_data(deepcopy(RESUME), session)
    ResumeDataStore.set_shared_state(session, AgentSharedState(session, initial=expected))
    storage = FileConversationStorage(base_dir=str(tmp_path / "sessions"), durable_root=str(tmp_path / "durable"))
    storage.save_session(session, [Message.user_message("继续")], user_id="user-118")
    snapshot = ResumeDataStore.snapshot(session)
    assert snapshot["shared_state"] == expected
    assessment["details"]["strengths"].append("later mutation")
    assert "later mutation" not in snapshot["shared_state"]["resume_guidance_assessment"]["details"]["strengths"]
    ResumeDataStore.clear_data(session)
    existing = AgentSharedState(session, initial={"ephemeral": "keep"})
    if registered:
        ResumeDataStore.set_shared_state(session, existing)
    assert storage.load_session(session, user_id="user-118") is not None
    state = ResumeDataStore._shared_state_by_session[session]
    if registered:
        assert state is existing and state.get("ephemeral") == "keep"
    fresh = ResumeAgentRuntime(session_id=session, llm=runtime.llm)
    assert fresh._get_native_shared_state() is state
    assert fresh.domain_agent._shared_state is state
    assert fresh.domain_agent._diagnosis_completed_for_loaded_resume()
    for key in STATE_KEYS:
        assert state.get(key) == snapshot["shared_state"][key]
    state.get("diagnosis_apply_pending")["index"] = 2
    assert snapshot["shared_state"]["diagnosis_apply_pending"]["index"] == 1
