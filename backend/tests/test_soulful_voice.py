import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).parents[2]))

from backend.core.logger import setup_logging

setup_logging(False, "INFO", "logs/test")

from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.application.conversation.conversation_state import Intent
from backend.agent.prompt.greeting import GREETING_FAST_PATH_PROMPT
from backend.agent.prompt.voice import (
    VISIBLE_ACTION_NARRATION_GUIDANCE,
    apply_visible_action_narration_guidance,
)
from backend.agent.tool.cv_reader_tool import ReadCVContext
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.schema import Message, Role
from backend.agent.web.streaming.agent_stream import AgentStream
from backend.agent.web.streaming.state_machine import AgentStateMachine


def test_visible_action_guidance_disallows_narration_and_raw_reasoning():
    assert "需要工具时直接调用" in VISIBLE_ACTION_NARRATION_GUIDANCE
    assert "不要输出内部思维链" in VISIBLE_ACTION_NARRATION_GUIDANCE
    assert "微判断" not in VISIBLE_ACTION_NARRATION_GUIDANCE
    assert len(VISIBLE_ACTION_NARRATION_GUIDANCE.splitlines()) == 2

    merged = apply_visible_action_narration_guidance("BASE")
    assert merged.startswith("BASE")
    assert merged.endswith(VISIBLE_ACTION_NARRATION_GUIDANCE)


def test_greeting_prompt_is_grounded_without_scripted_menus():
    assert "自然、简短地回复" in GREETING_FAST_PATH_PROMPT
    assert "只依据已确认的当前状态" in GREETING_FAST_PATH_PROMPT
    assert "不假装看过简历正文" in GREETING_FAST_PATH_PROMPT
    assert "不要调用任何工具" in GREETING_FAST_PATH_PROMPT
    assert "%%SUGGESTIONS%%" not in GREETING_FAST_PATH_PROMPT
    assert "接住 → 看见 → 推进" not in GREETING_FAST_PATH_PROMPT


def test_greeting_runtime_has_no_retired_think_lifecycle():
    session_id = "soulful-greeting-fallback"
    ResumeDataStore.clear_data(session_id)
    agent = ResumeAgentRuntime(session_id=session_id, user_id="uTest32CharBetterAuthIdXyz01")
    assert not hasattr(agent, "think")
    assert not hasattr(agent, "act")


def test_greeting_stream_emits_answer_without_thoughts_or_menus(monkeypatch):
    session_id = "soulful-greeting-stream"
    ResumeDataStore.clear_data(session_id)
    agent = ResumeAgentRuntime(session_id=session_id, user_id="uTest32CharBetterAuthIdXyz01")

    async def fake_decide(*_args, **_kwargs):
        return SimpleNamespace(
            intent=Intent.GREETING,
            intent_source="test",
            enhanced_query="你好",
            compound_hint=None,
        )

    async def fake_prompts(*_args, **_kwargs):
        return "BASE", ""

    async def fake_stream(**_kwargs):
        from backend.agent.pi_core.types import AssistantChunk, ModelTurn

        text = "嗨～我是 coco，你的简历搭子。今天想从哪儿开始？"
        yield AssistantChunk(kind="text_delta", content=text)
        yield AssistantChunk(kind="done", turn=ModelTurn(content=text))

    monkeypatch.setattr(agent.domain_agent._intent_router, "decide", fake_decide)
    monkeypatch.setattr(agent.domain_agent, "_generate_dynamic_prompts", fake_prompts)
    monkeypatch.setattr(agent.llm, "stream_tool_response", fake_stream)

    async def collect_events():
        async def ignore_event(_event):
            return None

        stream = AgentStream(
            agent,
            session_id,
            AgentStateMachine(session_id),
            ignore_event,
        )
        return [event.to_dict() async for event in stream.execute("你好")]

    events = asyncio.run(collect_events())
    response_index = next(
        i
        for i, event in enumerate(events)
        if event["type"] == "answer" and event["data"].get("is_complete")
    )

    assert events[response_index]["data"]["content"].startswith("嗨～我是 coco")
    assert not any(event["type"] in {"thought", "suggestions", "tool_call"} for event in events)


def test_committed_resume_sample_formats_as_grounded_context():
    sample_path = Path(__file__).parent / "fixtures" / "sample_resume.json"
    resume_data = json.loads(sample_path.read_text(encoding="utf-8"))
    reader = ReadCVContext()
    reader.set_resume_data(resume_data)

    context = reader._format_full_resume(mask_pii=True)

    assert "Name: 张三" in context
    assert "Target Position: 大模型应用开发/后端开发" in context
    assert "## Work Experience" in context
    assert "## Open Source" in context
    assert "## Skills" in context
    assert "Email:" not in context
    assert "Phone:" not in context


def test_historical_resume_shape_does_not_drop_all_context():
    reader = ReadCVContext()
    reader.set_resume_data(
        {
            "name": "历史用户",
            "contact": {"email": "hidden@example.com"},
            "objective": "后端开发",
            "education": [
                {
                    "title": "示例大学",
                    "subtitle": "计算机科学 本科",
                    "date": "2020-2024",
                    "details": ["主修数据结构", "GPA 3.8"],
                }
            ],
            "internships": [
                {
                    "title": "示例公司",
                    "subtitle": "后端实习生",
                    "date": "2023",
                    "highlights": ["负责订单服务"],
                }
            ],
            "skills": [{"category": "开发", "details": ["Python", "Go"]}],
            "awards": ["校级一等奖学金"],
        }
    )

    context = reader._format_full_resume(mask_pii=True)

    assert "Name: 历史用户" in context
    assert "Target Position: 后端开发" in context
    assert "示例大学" in context
    assert "示例公司" in context
    assert "Python、Go" in context
    assert "校级一等奖学金" in context
    assert "hidden@example.com" not in context
