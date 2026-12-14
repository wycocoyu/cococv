"""按需补充评估并生成只读修改建议，复用当前简历版本的缓存。"""

from typing import Any, Optional

from pydantic import Field

from backend.agent.tool.base import BaseTool, ToolResult
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.utils.resume_context import redact_context_text
from backend.core.logger import get_logger

logger = get_logger(__name__)


class CVSuggestionsAgentTool(BaseTool):
    """展示当前诊断的逐条修改建议（只读，不修改简历）。"""

    name: str = "cv_suggestions_agent"
    description: str = """Show the concrete improvement suggestions for the current resume diagnosis.

Use this tool when the user asks to:
- "查看修改建议" (view the improvement suggestions)
- "看看这次诊断的建议" (show me the suggestions from this diagnosis)
- "给我看具体建议" (show me the concrete suggestions)

Requires a loaded resume. Reuses a current assessment or automatically assesses
before generating suggestions. READ-ONLY: presents a card and never edits the resume."""

    parameters: dict = {
        "type": "object",
        "properties": {
            "question": {
                "type": "string",
                "description": "The user's request for viewing suggestions",
            }
        },
        "required": ["question"],
    }
    llm: Optional[Any] = Field(default=None, exclude=True)

    class Config:
        arbitrary_types_allowed = True

    async def execute(
        self, question: str, session_jd: str = "", conversation_context: str = ""
    ) -> ToolResult:
        resume_data = ResumeDataStore.get_data(self.session_id)
        if not isinstance(resume_data, dict):
            return ToolResult(
                output="No resume data loaded. Please load a resume first."
            )

        from backend.agent.application.resume_diagnosis_engine import (
            ResumeGuidanceModule,
        )

        guidance = ResumeGuidanceModule(llm=self.llm)
        effective_jd = session_jd or ResumeDataStore.get_session_jd(self.session_id)
        effective_ctx = conversation_context or (
            self.shared_state.get("recent_user_context", "")
            if self.shared_state is not None else ""
        )
        assessment = (
            self.shared_state.get("resume_guidance_assessment")
            if self.shared_state is not None else None
        )
        if not isinstance(assessment, dict) or (
            (assessment.get("resume_ref") or {}).get("revision")
            != guidance.resume_revision(resume_data)
        ):
            assessment = await guidance.assess(
                resume_data,
                question=question,
                session_jd=effective_jd,
                conversation_context=effective_ctx,
            )
            if self.shared_state is not None:
                self.shared_state.set("resume_guidance_assessment", assessment)

        cached = (assessment.get("details") or {}).get("suggestions") or []
        if cached:
            # 重复查看：建议已生成并回写过，直接展示，零 LLM 调用
            logger.info(
                "[cv_suggestions_agent] serving {} cached suggestions", len(cached)
            )
            envelope = ResumeGuidanceModule.present(assessment, "suggestions")
        else:
            envelope = await guidance.suggest(
                resume_data,
                assessment,
                session_jd=effective_jd,
                conversation_context=effective_ctx,
            )
            # suggest() 已把建议回写进 assessment；存回 shared_state 让下次
            # 查看缓存命中（以及后续轮次可引用建议内容）
            if self.shared_state is not None:
                self.shared_state.set("resume_guidance_assessment", assessment)

        suggestions = (envelope.get("payload") or {}).get("suggestions") or []
        if not suggestions:
            return ToolResult(
                output=(
                    "本次诊断没有可展示的修改建议（简历各模块结构完整）。"
                    "如需针对性优化，可以直接说明想改哪个模块。"
                )
            )

        structured = {"type": "resume_suggestions", **envelope}
        lines = [f"已整理 {len(suggestions)} 条修改建议，结果见建议卡。本轮未修改简历。"]
        for index, item in enumerate(suggestions, start=1):
            lines.append(
                f"{index}. [{item.get('section', '')}|{item.get('severity', '')}|{item.get('status', '')}] "
                f"{item.get('title', '')} — {item.get('recommendation', '')} / "
                f"requires_facts: {', '.join(item.get('requires_facts') or [])}"
            )
        return ToolResult(
            output=redact_context_text("\n".join(lines), resume_data),
            structured_data=structured,
        )
