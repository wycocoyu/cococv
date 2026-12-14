"""cv_editor_agent 反编造校验的基线必须包含本轮用户上下文。

用户在对话里亲口给出的数字（如"心跳150ms、选举超时300-500ms、释放80%日志空间"）
是有据事实，不该被 check_invented 误报成编造；真正凭空捏造的数字仍要报出来。
"""

import asyncio
from copy import deepcopy

from backend.agent.agent.shared_state import AgentSharedState
from backend.agent.tool.cv_editor_agent_tool import CVEditorAgentTool
from backend.agent.tool.resume_data_store import ResumeDataStore


BASE_RESUME = {
    "resume_id": "editor-invented-grounding",
    "basic": {"name": "李四", "title": "后端工程师"},
    "experience": [
        {
            "id": "exp_1",
            "company": "美团",
            "position": "后端实习生",
            "date": "2024",
            "details": "<p>负责共识模块开发</p>",
        }
    ],
}

USER_SUPPLIED_CONTEXT = (
    "补充心跳150ms、选举超时300-500ms、释放80%日志空间"
)


def _run_update(session_id: str, value: str, recent_user_context: str):
    ResumeDataStore.clear_data(session_id)
    ResumeDataStore.set_data(deepcopy(BASE_RESUME), session_id=session_id)

    tool = CVEditorAgentTool(session_id=session_id)
    if recent_user_context:
        tool.shared_state = AgentSharedState(
            session_id, initial={"recent_user_context": recent_user_context}
        )

    result = asyncio.run(
        tool.execute(path="experience[0].details", action="update", value=value)
    )
    ResumeDataStore.clear_data(session_id)
    return result


def test_user_supplied_numbers_in_session_context_are_not_flagged_as_invented():
    result = _run_update(
        "invented-grounding-user-supplied",
        "- 心跳间隔150ms\n- 选举超时300-500ms\n- 释放80%日志空间",
        USER_SUPPLIED_CONTEXT,
    )

    assert result.error is None
    assert "⚠️ 疑似编造[新增数字]" not in result.output


def test_genuinely_invented_numbers_still_trigger_the_warning():
    result = _run_update(
        "invented-grounding-fabricated",
        "- 心跳间隔150ms\n- 可用性提升到99.99%\n- 节省500万成本",
        USER_SUPPLIED_CONTEXT,
    )

    assert result.error is None
    assert "⚠️ 疑似编造[新增数字]" in result.output
    assert "99.99%" in result.output
    assert "500万" in result.output
    assert "150ms" not in result.output.split("⚠️ 疑似编造[新增数字]")[-1]


def test_without_session_context_new_numbers_are_still_flagged():
    result = _run_update(
        "invented-grounding-no-context",
        "- 心跳间隔150ms",
        "",
    )

    assert result.error is None
    assert "⚠️ 疑似编造[新增数字]" in result.output
    assert "150ms" in result.output
