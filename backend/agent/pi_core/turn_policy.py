"""Turn-level tool guards shared by the Pi Core adapter."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

from backend.agent.application.conversation.conversation_state import (
    has_unoverridden_negated_edit,
    is_add_experience_query,
    is_explicit_diagnosis_only_query,
    is_read_only_query,
)


@dataclass(frozen=True)
class TurnPolicySnapshot:
    """Public, immutable view of tool guards for one prepared turn."""

    read_only: bool = False
    view_suggestions: bool = False
    diagnosis_only: bool = False
    diagnosis_apply: bool = False
    diagnosis_gap_collect: bool = False

    @classmethod
    def from_turn(cls, turn: Any) -> "TurnPolicySnapshot":
        if turn is None:
            return cls()
        return cls(
            read_only=bool(getattr(turn, "read_only", False)),
            view_suggestions=bool(getattr(turn, "view_suggestions", False)),
            diagnosis_only=bool(getattr(turn, "diagnosis_only", False)),
            diagnosis_apply=bool(getattr(turn, "diagnosis_apply", False)),
            diagnosis_gap_collect=bool(
                getattr(turn, "diagnosis_gap_collect", False)
            ),
        )


def apply_free_text_turn_guards(turn: Any, user_input: str) -> None:
    """自由对话（action is None）仅在明确只看/只诊断/否定编辑时启用工具拦截。"""
    if turn is None or is_add_experience_query(user_input):
        return
    if is_explicit_diagnosis_only_query(user_input):
        turn.diagnosis_only = True
        return
    if has_unoverridden_negated_edit(user_input) or is_read_only_query(user_input):
        turn.read_only = True


_GUARD_RULES = (
    (
        "read_only",
        frozenset({"cv_editor_agent", "str_replace_editor"}),
        (
            "错误：本轮为只读查看请求，禁止修改代码或简历。"
            "请直接根据 system prompt 中已注入的「# CV/Resume Context」完整回答，"
            "勿调用 cv_editor_agent、str_replace_editor 或任何文件编辑工具。"
        ),
    ),
    (
        "view_suggestions",
        frozenset(
            {
                "cv_editor_agent",
                "str_replace_editor",
                "cv_analyzer_agent",
                "ask_human",
                "ask_user_question",
            }
        ),
        (
            "错误：本轮只展示诊断的修改建议，不修改简历，也不重新诊断。"
            "请调用 cv_suggestions_agent 展示建议卡，然后结束本轮。"
        ),
    ),
    (
        "diagnosis_only",
        frozenset(
            {
                "cv_editor_agent",
                "str_replace_editor",
                "cv_suggestions_agent",
                "ask_human",
                "ask_user_question",
            }
        ),
        (
            "错误：本轮只做简历诊断，不生成修改建议、不修改简历，也不进入追问补全流程。"
            "请调用 cv_analyzer_agent，并在诊断卡生成后结束本轮。"
        ),
    ),
    (
        "diagnosis_apply",
        frozenset({"ask_human", "ask_user_question"}),
        (
            "本轮为一次性应用诊断建议：缺少真实信息的建议直接跳过，"
            "不向用户提问。请继续处理其余建议，收尾时在「需你补充」清单中列出跳过项。"
        ),
    ),
    (
        "diagnosis_gap_collect",
        frozenset({"cv_editor_agent", "str_replace_editor"}),
        (
            "错误：本轮只收集缺失信息，不修改简历。"
            "请调用 ask_user_question 逐项问清缺口，然后结束本轮。"
        ),
    ),
)


def blocked_tool_reason(turn: Any, tool_name: str) -> Optional[str]:
    """Return the guard message for one tool call when blocked by turn policy."""

    if turn is None:
        return None
    for flag_name, protected_tools, reason in _GUARD_RULES:
        if bool(getattr(turn, flag_name, False)) and tool_name in protected_tools:
            return reason
    return None
