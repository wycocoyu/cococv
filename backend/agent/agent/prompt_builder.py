"""动态 prompt 构造：system prompt 拼装、简历 context 注入（含 PII 脱敏）与简历领域技能加载。"""

from pathlib import Path
from typing import Any, List, Optional

from backend.agent.agent.capability import CapabilityRegistry
from backend.agent.application.conversation.conversation_state import (
    ResumeRequestRoute,
    classify_resume_request,
    is_add_experience_query,
    is_diagnosis_apply_query,
    is_read_only_query,
)
from backend.agent.application.resume_skill_resolver import ResumeSkillResolver
from backend.agent.config import config
from backend.agent.memory import Intent
from backend.agent.prompt.manus import NEXT_STEP_PROMPT, SYSTEM_PROMPT
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.core.logger import get_logger

logger = get_logger(__name__)


class PromptBuilder:
    """按会话构造动态 prompt；skills 缓存跨轮共享。"""

    def __init__(self, session_id: Optional[str], capability: Any, skills_cache: Optional[dict] = None):
        self._session_id = session_id
        self._capability = capability
        self._skills_cache: dict = skills_cache if skills_cache is not None else {}

    async def generate(
        self,
        user_input: str,
        intent: Optional[Intent],
        *,
        resume_loaded: bool,
        current_resume_path: Optional[str],
        recent_messages: List[Any],
    ) -> tuple:
        """根据用户输入和对话状态动态生成 (system_prompt, next_step_prompt)。"""
        logger.info(f"🔍 获取到的用户输入: {user_input[:100] if user_input else '(空)'}")

        context_parts = []
        if resume_loaded:
            context_parts.append("✅ 简历已加载（完整内容见下方）")
        else:
            context_parts.append("⚠️ 简历未加载，建议先加载简历")

        if current_resume_path:
            context_parts.append(f"📄 当前简历文件: {current_resume_path}")

        context = "\n".join(context_parts) if context_parts else "初始状态"

        system_prompt = SYSTEM_PROMPT.replace(
            "{directory}", str(config.workspace_root)
        ).replace(
            "{context}", context
        )
        capability = CapabilityRegistry.get(self._capability)
        if capability.instructions_addendum:
            system_prompt = f"{system_prompt}\n\n{capability.instructions_addendum}"
        skills_addendum = self.build_skill_addendum(user_input or "")
        if skills_addendum:
            system_prompt = f"{system_prompt}\n\n{skills_addendum}"

        session_jd = ResumeDataStore.get_session_jd(self._session_id)
        if session_jd:
            system_prompt = f"{system_prompt}\n\n## 目标岗位 JD（会话级）\n{session_jd[:2000]}"

        state = (
            ResumeDataStore._shared_state_by_session.get(self._session_id)
            if self._session_id else None
        )
        creation_progress = state.get("creation_progress") if state is not None else None
        if isinstance(creation_progress, dict) and creation_progress:
            details = [f"phase={creation_progress.get('phase', 'intake')}"]
            target_role = creation_progress.get("target_role")
            if target_role:
                details.append(f"target_role={' '.join(target_role.split())}")
            for key in ("populated_sections", "missing_sections"):
                details.append(f"{key}={', '.join(creation_progress.get(key) or []) or '无'}")
            details.append("已填板块不要重复追问，空白板块不必全部补齐才能生成草稿。")
            system_prompt = f"{system_prompt}\n\n## 当前建档进度\n{' | '.join(details)}"

        # Hybrid: 注入完整简历内容；诊断/优化请求脱敏 phone/email/location
        route = classify_resume_request(user_input or "")
        mask_pii = (
            route in {ResumeRequestRoute.DIAGNOSE, ResumeRequestRoute.BROAD_OPTIMIZE}
            or is_diagnosis_apply_query(user_input or "")
        )
        resume_text = self.format_resume_for_context(mask_pii=mask_pii)
        if resume_text:
            system_prompt = f"{system_prompt}\n\n{resume_text}"
            if mask_pii:
                logger.info("📋 简历内容已注入 system prompt（诊断/优化模式，已过滤隐私信息）")
            else:
                logger.info("📋 简历内容已注入 system prompt（Hybrid 模式）")

        if is_read_only_query(user_input or ""):
            system_prompt = (
                f"{system_prompt}\n\n"
                "## 本轮约束（只读查看）\n"
                "用户正在读取/查看简历内容。**禁止**调用 cv_editor_agent、str_replace_editor"
                "及任何写文件/改代码工具；不要修改简历。"
                "必须直接根据上方「# CV/Resume Context」完整输出原文，禁止去查源码。\n"
                "每条经历的 Details 按多行要点列出（保留 - 开头的子项），不要合并成一大段。\n"
            )
        elif is_add_experience_query(user_input or ""):
            system_prompt = (
                f"{system_prompt}\n\n"
                "## 本轮约束（新增经历）\n"
                "用户要导入/新增一段实习或工作经历：**本轮不是只读**，必须调用 cv_editor_agent；"
                "禁止声称「只读模式」「无法修改」。\n"
                "action=add，path=experience，value 传单个 JSON 对象（勿二次 stringify），"
                "含 company、position、date（不要用 period）、details（多条要点分行写，禁止 STAR 模板，必须 append 新条）。\n"
            )

        next_step = await self.generate_next_step_prompt(intent, recent_messages)

        logger.info(f"💭 提示词已生成，当前状态: {context}")
        return system_prompt, next_step

    def format_resume_for_context(self, mask_pii: bool = False) -> str:
        """将当前简历格式化为可注入 system prompt 的文本。"""
        resume_data = ResumeDataStore.get_data(self._session_id)
        if not resume_data:
            return ""
        try:
            from backend.agent.tool.cv_reader_tool import ReadCVContext
            reader = ReadCVContext()
            reader.set_resume_data(resume_data)
            return reader._format_full_resume(mask_pii=mask_pii)
        except Exception as exc:
            logger.error(f"格式化简历注入 context 失败: {exc}")
            return ""

    def build_skill_addendum(self, user_input: str) -> str:
        """仅按需加载 resume 领域技能（不注入通用 office-files/pdf/docx 办公技能）。"""
        if not (user_input or "").strip():
            return ""
        capability = CapabilityRegistry.get(self._capability)
        if "resume" not in capability.skill_domains:
            return ""

        skills_base = Path(__file__).resolve().parents[1] / "skills"
        resume_guidance_parts: list[str] = []
        for skill_name in ResumeSkillResolver().resolve(user_input):
            guidance = self.read_skill(skills_base / skill_name / "SKILL.md")
            if guidance:
                resume_guidance_parts.append(f"[Skill: {skill_name}]\n{guidance}")

        if not resume_guidance_parts:
            return ""
        return (
            "## Resume Skills Guidance\n"
            "Follow these domain rules when running diagnosis or suggestions:\n\n"
            + "\n\n".join(resume_guidance_parts)
        )

    def read_skill(self, file_path: Path) -> str:
        """Read a required, complete resume Skill and fail visibly if invalid."""
        key = f"{file_path}|full"
        if key in self._skills_cache:
            return self._skills_cache[key]
        try:
            if not file_path.exists():
                raise FileNotFoundError(file_path)
            content = file_path.read_text(encoding="utf-8").strip()
            if not content:
                raise RuntimeError(f"Skill file is empty: {file_path}")
            self._skills_cache[key] = content
            return content
        except (OSError, UnicodeError, RuntimeError) as exc:
            raise RuntimeError(
                f"Required resume Skill could not be loaded: {file_path}"
            ) from exc

    async def generate_next_step_prompt(
        self, intent: Optional[Intent], recent_messages: List[Any]
    ) -> str:
        """生成下一步提示词

        核心设计：
        1. UNKNOWN 意图：返回空字符串，让 LLM 自然回答
        2. 分析完成后：返回结果展示模板
        3. 其他情况：返回默认的 NEXT_STEP_PROMPT

        注意：GREETING 意图在 think() 中直接处理，设置 system_prompt 后走 LLM
        """
        # 🔑 UNKNOWN 意图：返回空字符串，让 LLM 自然回答
        if intent == Intent.UNKNOWN:
            return ""

        # GREETING 在 think() 中专门处理，这里保持空避免提示词串扰
        if intent == Intent.GREETING:
            return ""

        # 检查是否有分析工具刚执行完
        recent_analysis = False
        analysis_tool_name = None

        for msg in reversed(recent_messages[-3:]):
            if hasattr(msg, 'tool_calls') and msg.tool_calls:
                for tc in msg.tool_calls:
                    if tc.function.name == 'cv_analyzer_agent':
                        recent_analysis = True
                        break
                if recent_analysis:
                    break

        if not recent_analysis:
            return NEXT_STEP_PROMPT

        # 检查分析结果是否已返回
        analysis_result_returned = False
        for msg in reversed(recent_messages[-5:]):
            if hasattr(msg, 'role') and msg.role == "tool":
                if hasattr(msg, 'name') and msg.name == 'cv_analyzer_agent':
                    analysis_result_returned = True
                    analysis_tool_name = msg.name
                    break
            elif hasattr(msg, 'content') and msg.content:
                if "优化建议示例" in msg.content:
                    analysis_result_returned = True
                    analysis_tool_name = "cv_analyzer_agent"
                    break

        if not analysis_result_returned:
            return NEXT_STEP_PROMPT

        # 获取分析结果内容
        analysis_content = ""
        for msg in reversed(recent_messages[-10:]):
            if msg.role == "tool" and msg.name == 'cv_analyzer_agent':
                analysis_content = msg.content[:5000]
                break

        return f"""## 分析完成，请展示结果

分析工具 ({analysis_tool_name}) 已返回结果，请向用户展示：

{analysis_content[:2000]}

请用中文向用户展示分析结果摘要和优化建议，然后询问是否要应用优化。"""
