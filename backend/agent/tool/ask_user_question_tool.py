"""Batch user questions for the structured question card."""

from typing import Any, Dict, List

from backend.agent.tool.base import BaseTool, ToolResult


class AskUserQuestionTool(BaseTool):
    """向用户批量提问,前端弹选择框逐项确认。"""

    name: str = "ask_user_question"
    description: str = (
        "向用户批量提问,前端会弹出选择框逐项确认。每问可提供 2–5 个选项,"
        "并用 multiSelect 开启多选；不提供有效选项时默认'直接填写'和'直接跳过'。"
        "适用于确认求职方向、补全模块信息等需要用户真实回答的场景。"
        "用户答完会自动继续,不要在聊天气泡里重复列同样的问题。"
    )

    parameters: dict = {
        "type": "object",
        "properties": {
            "questions": {
                "type": "array",
                "description": (
                    "要问的问题列表,一次批量提问。可按问题提供具体选项,"
                    "不提供时使用'直接填写'(在输入框自由填)和'直接跳过'。"
                ),
                "items": {
                    "type": "object",
                    "properties": {
                        "question": {
                            "type": "string",
                            "description": "问题全文,如'你的 GPA 或专业排名是多少?'",
                        },
                        "header": {
                            "type": "string",
                            "description": "问题的简短标签(≤12字),如'GPA'、'奖学金'",
                        },
                        "options": {
                            "type": "array",
                            "minItems": 2,
                            "maxItems": 5,
                            "items": {
                                "type": "object",
                                "properties": {
                                    "label": {"type": "string"},
                                    "description": {"type": "string"},
                                },
                                "required": ["label", "description"],
                            },
                        },
                        "multiSelect": {"type": "boolean", "default": False},
                    },
                    "required": ["question", "header"],
                },
                "minItems": 1,
                "maxItems": 4,
            }
        },
        "required": ["questions"],
    }

    class Config:
        arbitrary_types_allowed = True

    async def execute(self, questions: List[Dict[str, Any]]) -> ToolResult:
        """Normalize question choices for the frontend card."""
        # 防御:questions 必须是非空数组,每项至少有 question+header
        if not isinstance(questions, list) or not questions:
            return ToolResult(error="questions 必须是非空数组")
        normalized: List[Dict[str, Any]] = []
        for idx, q in enumerate(questions):
            if not isinstance(q, dict):
                continue
            question_text = (q.get("question") or "").strip()
            header_text = (q.get("header") or "").strip()
            if not question_text:
                continue
            options = q.get("options")
            if not (
                isinstance(options, list)
                and 2 <= len(options) <= 5
                and all(
                    isinstance(option, dict)
                    and isinstance(option.get("label"), str)
                    and option["label"].strip()
                    and isinstance(option.get("description"), str)
                    for option in options
                )
            ):
                options = [
                    {"label": "直接填写", "description": "点此后在输入框里填写"},
                    {"label": "直接跳过", "description": "没有或不想加,该项保持原样"},
                ]
            normalized.append({
                "question": question_text,
                "header": header_text or f"问题{idx + 1}",
                "options": [
                    {"label": option["label"], "description": option["description"]}
                    for option in options
                ],
                "multiSelect": q.get("multiSelect") is True,
            })
        if not normalized:
            return ToolResult(error="questions 里没有有效问题(缺 question 字段)")

        return ToolResult(
            output="已弹出选择框,等用户逐项确认。用户提交后会自动继续,不要重复提问。",
            structured_data={
                "type": "ask_question",
                "questions": normalized,
            },
        )
