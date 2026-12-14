import hashlib
import json
import re
from typing import Any, Dict, List, Optional

from pydantic import Field, model_validator, PrivateAttr

from backend.agent.llm import LLM
from backend.agent.pi_core.tool_runtime import ToolExecutionRuntime
from backend.core.logger import get_logger

logger = get_logger(__name__)
from backend.agent.prompt.manus import (
    DIAGNOSIS_APPLY_PROMPT,
    DIAGNOSIS_APPLY_PROMPT_V3,
    SINGLE_APPLY_PROMPT,
    SINGLE_APPLY_NEEDS_FACT_PROMPT,
    GAP_COLLECT_PROMPT,
    VIEW_SUGGESTIONS_PROMPT,
)
from backend.agent.prompt.greeting import GREETING_FAST_PATH_PROMPT
from backend.agent.prompt.voice import apply_visible_action_narration_guidance
from backend.agent.domain.intent.greeting_rules import is_fast_greeting_text
from backend.agent.utils.resume_context import redact_context_text
from backend.agent.tool import Terminate, ToolCollection
from backend.agent.memory import (
    ChatHistoryManager,
    ConversationStateManager,
    Intent,
)
from backend.agent.application.conversation.conversation_state import (
    is_add_experience_query,
)
from backend.agent.schema import ToolCall
from backend.agent.agent.shared_state import AgentSharedState
from backend.agent.agent.turn_state import TurnExecutionState
from backend.agent.agent.prompt_builder import PromptBuilder
from backend.agent.agent.intent_router import IntentRouter, _looks_like_compound_request
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.feature_flags import (
    ASKING_MODE_DISABLED_PROMPT,
    is_asking_mode_enabled,
)
from backend.agent.pi_core.resume_tools import (
    build_resume_tool_collection,
    execute_resume_tool_native,
    inject_resume_tool_context,
)
from backend.agent.pi_core.turn_policy import (
    TurnPolicySnapshot,
    apply_free_text_turn_guards,
    blocked_tool_reason,
)


def _extract_session_jd(user_input: str) -> str:
    match = re.search(
        r"(?:【目标岗位\s*JD】\s*[:：]?|目标岗位\s*JD\s*[:：]|职位描述\s*[:：]|岗位要求\s*[:：])\s*(.+)",
        user_input,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if not match:
        return ""
    jd = match.group(1).strip()
    return jd if len(jd) >= 30 else ""


class ResumeDomainRuntime(ToolExecutionRuntime):
    """A versatile general-purpose agent with local tool orchestration.

    集成 LangChain 风格的 Memory 系统提供智能对话管理：
    - ChatHistoryManager: 管理对话历史
    - ConversationStateManager: 意图识别和状态管理
    """

    name: str = "ResumeAgent"
    description: str = "A versatile agent that can solve various tasks using multiple local tools"
    native_pi_core_tools: bool = True

    # 使用动态系统提示词
    system_prompt: str = ""
    next_step_prompt: str = ""
    session_id: Optional[str] = None
    capability: Optional[str] = None
    # 管理员会话标识:保留供管理员专属工具注册使用(邮件功能下线后暂无消费者)
    is_admin: bool = False
    # 当前会话所属用户 id,注入给需要按用户查库的工具(如邮箱凭证)
    user_id: Optional[str] = None

    max_observe: int = 10000
    max_steps: int = 20
    llm: Optional[LLM] = Field(
        default_factory=lambda: LLM.create_isolated(config_name="manus")
    )

    # Add general-purpose tools to the tool collection
    available_tools: ToolCollection = Field(default_factory=ToolCollection)

    special_tool_names: list[str] = Field(
        default_factory=lambda: [Terminate().name, "cv_analyzer_agent"]
    )

    # Memory components - 使用 PrivateAttr 避免 pydantic 验证
    _conversation_state: ConversationStateManager = PrivateAttr(default=None)
    _chat_history: ChatHistoryManager = PrivateAttr(default=None)
    _last_intent: Intent = PrivateAttr(default=None)
    _last_intent_info: Dict[str, Any] = PrivateAttr(default_factory=dict)
    _current_resume_path: Optional[str] = PrivateAttr(default=None)
    _shared_state: AgentSharedState = PrivateAttr(default=None)
    _skills_cache: Dict[str, str] = PrivateAttr(default_factory=dict)
    _prompt_builder: PromptBuilder = PrivateAttr(default=None)
    _intent_router: IntentRouter = PrivateAttr(default=None)
    # Wave 2a-S1:原 5 个散落 flag 收拢进 TurnExecutionState。S4c-1 起内部直接读写
    # self._turn.*。Wave A-2(P0-3):_pending_immediate_stream 委托已随
    # AgentStream 死分支一并删除(全仓无生产者)。
    _turn: TurnExecutionState = PrivateAttr(default_factory=TurnExecutionState)
    _turn_user_input: str = PrivateAttr(default="")
    _compound_task_hint: str = PrivateAttr(default="")
    _resume_context_fingerprint: Optional[str] = PrivateAttr(default=None)

    @model_validator(mode="after")
    def initialize_helper(self) -> "ResumeDomainRuntime":
        """Initialize basic components synchronously."""
        self.available_tools = self._build_tool_collection()
        self._init_shared_state()
        # 初始化对话状态管理器（LLM 会在 base.py 的 initialize_agent 中初始化）
        # 传递 tool_collection 以支持增强意图识别
        self._conversation_state = ConversationStateManager(
            llm=None,
            tool_collection=self.available_tools,
            use_enhanced_intent=True,
            session_id=self.session_id,
        )
        # 初始化聊天历史管理器
        self._chat_history = ChatHistoryManager(
            k=30,
            session_id=self.session_id,
        )  # 滑动窗口：保留最近30条消息
        # Wave 2a-S2:动态 prompt 构造迁 PromptBuilder,共享 skills 缓存
        self._prompt_builder = PromptBuilder(
            session_id=self.session_id,
            capability=self.capability,
            skills_cache=self._skills_cache,
        )
        # Wave 2a-S4a:意图识别+让权守卫收口 IntentRouter(守卫规则函数已平移进
        # intent_router 模块级,不再从 manus 注入)
        self._intent_router = IntentRouter(self._conversation_state)
        return self

    def _build_tool_collection(self) -> ToolCollection:
        """Build tool collection based on capability settings."""
        return build_resume_tool_collection(self.capability)

    def _init_shared_state(self) -> None:
        """Initialize session-scoped shared state and inject into tools."""
        session_id = self.session_id or "default"
        self._shared_state = ResumeDataStore._shared_state_by_session.get(session_id)
        if self._shared_state is None:
            self._shared_state = AgentSharedState(session_id=session_id)
            ResumeDataStore.set_shared_state(session_id, self._shared_state)
        self._inject_tool_context(self.available_tools.tools)

    def _inject_tool_context(self, tools: List[Any]) -> None:
        """Attach session_id, shared_state, and session-isolated llm to tools."""
        inject_resume_tool_context(
            tools,
            session_id=self.session_id,
            user_id=self.user_id,
            shared_state=self._shared_state,
            llm=self.llm,
        )

    async def cleanup(self):
        """Clean up resume runtime resources."""
        return None

    async def execute_tool(self, command: ToolCall) -> str:
        """按当前轮次策略拦截受保护工具调用。"""
        name = command.function.name or "" if command and command.function else ""
        reason = blocked_tool_reason(self._turn, name)
        if reason:
            logger.info(f"🛡️ 轮次策略拦截 {name} 调用")
            return reason
        return await super().execute_tool(command)

    async def execute_pi_core_tool(self, call: Any) -> str:
        """Execute a provider-neutral Pi Core call outside the scheduler."""

        from backend.agent.pi_core.types import ToolCall as CoreToolCall

        if not isinstance(call, CoreToolCall):
            raise TypeError("execute_pi_core_tool expects a pi-core ToolCall")

        return await execute_resume_tool_native(
            self.available_tools,
            call,
            session_id=self.session_id,
            user_id=self.user_id,
            store_structured=self._store_structured_tool_result,
            mark_pending_approval=self._mark_pi_core_pending_approval,
        )

    def _mark_pi_core_pending_approval(self) -> None:
        """Mark the compatibility state for the native approval boundary."""

        self._tool_batch_control.pending_approval = True

    def get_tool_block_reason(self, tool_name: str) -> Optional[str]:
        """Expose turn policy without leaking the private turn object."""

        return blocked_tool_reason(self._turn, tool_name)

    def get_turn_policy(self) -> TurnPolicySnapshot:
        """Return an immutable public snapshot for the current turn."""

        return TurnPolicySnapshot.from_turn(self._turn)

    def queue_resume_patch(self, patch: Dict[str, Any]) -> None:
        """暂存 resume_patch，由 AgentStream 在 step 结束后 emit。"""
        self._turn.queue_patch(patch)

    def drain_resume_patches(self) -> List[Dict[str, Any]]:
        """取出并清空待发送的 resume_patch 列表。"""
        return self._turn.drain_patches()

    @staticmethod
    def _is_injected_system_user_message(content: str) -> bool:
        """识别以 user 角色注入的系统指令（非真实用户输入）。"""
        text = (content or "").strip()
        if not text:
            return True
        # 仅匹配明确的系统注入格式，避免误伤长段实习/项目粘贴
        if text.startswith("## ") and "用户输入" in text[:200]:
            return True
        injected_markers = (
            "根据用户输入，请选择",
            "意图识别结果",
            "工具选择规则",
            "**重要：本轮",
        )
        return any(marker in text[:300] for marker in injected_markers)

    def _get_last_user_message_idx(self) -> int:
        """返回最后一条真实用户消息在 memory 中的下标，不存在则 -1。"""
        for idx in range(len(self.memory.messages) - 1, -1, -1):
            msg = self.memory.messages[idx]
            role_val = msg.role.value if hasattr(msg.role, "value") else str(msg.role)
            if role_val != "user" or not msg.content:
                continue
            content = msg.content.strip()
            if not self._is_injected_system_user_message(content):
                return idx
        return -1

    def _get_last_user_input(self) -> str:
        """获取最后一条真正的用户输入（过滤系统提示词，保留长文本粘贴）。"""
        idx = self._get_last_user_message_idx()
        if idx < 0:
            return ""
        return (self.memory.messages[idx].content or "").strip()

    def _sync_turn_read_only_flag(
        self, user_input: str, action: Optional[dict[str, Any]] = None
    ) -> None:
        """同一用户轮次内只计算一次轮次工具策略。

        仅当 (a) 前端显式传入结构化按钮 action，或 (b) 自由对话中用户明确要求
        “只看/只诊断/不要改”时，才启用只读或单步工具封杀；其余自由对话交给
        Pi-Core 主 Agent 自主编排工具。
        """
        last_user_idx = self._get_last_user_message_idx()
        locked_idx = getattr(self, "_read_only_locked_user_idx", -2)
        if last_user_idx == locked_idx:
            return

        self._turn.reset_for_new_turn()
        self._read_only_locked_user_idx = last_user_idx

        pending = (
            self._shared_state.get("diagnosis_apply_pending")
            if self._shared_state is not None
            else None
        )

        if action is None:
            if isinstance(pending, dict) and self._shared_state is not None:
                self._shared_state.set("diagnosis_apply_pending", None)
            apply_free_text_turn_guards(self._turn, user_input)
        else:
            self._apply_structured_action_policy(action, pending)

        if self._turn.read_only:
            logger.info("📖 只读查看轮次：禁止 cv_editor_agent")
        elif self._turn.diagnosis_gap_collect:
            logger.info("📋 缺口收集轮次：先弹选择框问齐 needs_fact，再按建议改")
        elif self._turn.view_suggestions:
            logger.info("💡 查看建议轮次：只展示建议，禁止编辑与重新诊断")
        elif self._turn.diagnosis_only:
            logger.info("🩺 只读诊断轮次：禁止编辑、建议与追问工具")
        elif is_add_experience_query(user_input):
            logger.info("📎 新增经历轮次：允许 cv_editor_agent")

    def _apply_structured_action_policy(
        self, action: dict[str, Any], pending: Any
    ) -> None:
        """处理前端显式结构化卡片按钮（action is not None）的确定性工作流状态。"""
        action_type = action.get("type")
        single_n = action.get("index") if action_type == "apply_suggestion" else None
        facts_n = action.get("index") if action_type == "collect_facts" else None
        apply_all = action_type == "apply_all"
        view_suggestions = action_type == "view_suggestions"
        submit_facts = action_type == "submit_facts"

        completed = self._diagnosis_completed_for_loaded_resume()
        resume_from_pending = isinstance(pending, dict) and submit_facts
        if (
            isinstance(pending, dict)
            and not resume_from_pending
            and self._shared_state is not None
        ):
            self._shared_state.set("diagnosis_apply_pending", None)
            pending = None

        is_apply_turn = False
        is_gap_turn = False
        if completed and facts_n is not None:
            item = self._suggestion_by_index(facts_n)
            if (
                item is not None
                and item.get("status") == "needs_fact"
                and is_asking_mode_enabled()
            ):
                is_gap_turn = True
                if self._shared_state is not None:
                    self._shared_state.set(
                        "diagnosis_apply_pending",
                        {"mode": "single", "index": facts_n},
                    )
            elif item is not None:
                is_apply_turn = True
                self._turn.diagnosis_apply_single = facts_n
        elif completed and single_n and self._suggestion_by_index(single_n) is not None:
            is_apply_turn = True
            self._turn.diagnosis_apply_single = single_n
        elif completed and resume_from_pending:
            is_apply_turn = True
            self._turn.diagnosis_apply_single = pending.get("index")
            if self._shared_state is not None:
                self._shared_state.set("diagnosis_apply_pending", None)
        elif completed and apply_all:
            gap_items = self._needs_fact_suggestions()
            if gap_items and is_asking_mode_enabled():
                is_gap_turn = True
                if self._shared_state is not None:
                    self._shared_state.set(
                        "diagnosis_apply_pending", {"mode": "all"}
                    )
            else:
                is_apply_turn = True

        self._turn.diagnosis_apply = is_apply_turn
        self._turn.diagnosis_gap_collect = is_gap_turn
        is_view_turn = bool(
            not is_apply_turn and not is_gap_turn and view_suggestions
        )
        self._turn.view_suggestions = is_view_turn
        self._turn.diagnosis_only = bool(
            not is_apply_turn and not is_gap_turn and not is_view_turn
        )

    async def _generate_dynamic_prompts(self, user_input: str, intent: "Intent" = None) -> tuple:
        """动态 prompt 构造已迁 PromptBuilder(Wave 2a-S2),此处保留薄委托。"""
        system_prompt, next_step_prompt = await self._prompt_builder.generate(
            user_input,
            intent,
            resume_loaded=self._conversation_state.context.resume_loaded,
            current_resume_path=self._current_resume_path,
            recent_messages=self.memory.messages,
        )
        if not is_asking_mode_enabled():
            system_prompt = f"{system_prompt}\n\n{ASKING_MODE_DISABLED_PROMPT}"
        if self._turn.diagnosis_apply_single is not None:
            item = self._suggestion_by_index(self._turn.diagnosis_apply_single)
            if item is not None:
                system_prompt = f"{system_prompt}\n\n{self._build_single_apply_prompt(item)}"
            else:
                # 越界/无结构化建议 → 降级为整体 apply
                system_prompt = f"{system_prompt}\n\n{DIAGNOSIS_APPLY_PROMPT}"
        elif self._turn.diagnosis_apply:
            suggestions = self._guidance_suggestions()
            if suggestions:
                block = self._format_suggestions_block(suggestions)
                system_prompt = f"{system_prompt}\n\n{DIAGNOSIS_APPLY_PROMPT_V3.format(suggestions_block=block)}"
            else:
                # 用户没点过「查看建议」，assessment 无结构化建议 → 回退读诊断报告
                system_prompt = f"{system_prompt}\n\n{DIAGNOSIS_APPLY_PROMPT}"
        elif self._turn.diagnosis_gap_collect:
            # P2:pending mode=single 时只问该条的缺口;否则问全部 needs_fact
            pending = (
                self._shared_state.get("diagnosis_apply_pending")
                if self._shared_state is not None
                else None
            )
            if isinstance(pending, dict) and pending.get("mode") == "single":
                single_item = self._suggestion_by_index(pending.get("index"))
                gap_items = [single_item] if single_item else self._needs_fact_suggestions()
            else:
                gap_items = self._needs_fact_suggestions()
            block = self._format_gap_block(gap_items)
            system_prompt = f"{system_prompt}\n\n{GAP_COLLECT_PROMPT.format(gap_block=block)}"
        if self._turn.view_suggestions:
            system_prompt = f"{system_prompt}\n\n{VIEW_SUGGESTIONS_PROMPT}"
        return system_prompt, next_step_prompt

    async def prepare_pi_core_turn(
        self, user_input: str, action: Optional[dict[str, Any]] = None
    ) -> None:
        """Prepare routing, policy and prompt state for one Pi Core turn."""

        self.tool_choices = "auto"
        resume_data = ResumeDataStore.get_data(self.session_id)
        session_jd = _extract_session_jd(user_input)
        if session_jd:
            ResumeDataStore.set_session_jd(
                self.session_id, redact_context_text(session_jd, resume_data)
            )
        if self._shared_state is not None:
            recent_context = self._shared_state.get("recent_user_context", "")
            current_context = re.sub(
                r"\s+", " ", redact_context_text(user_input, resume_data)
            ).strip()[:600]
            self._shared_state.set(
                "recent_user_context",
                f"{recent_context}\n{current_context}".strip()[-1200:],
            )
        self._sync_turn_read_only_flag(user_input, action=action)
        self._sync_resume_loaded_state()
        self._last_intent = Intent.UNKNOWN
        self._store_intent_info(Intent.UNKNOWN, "pi_core")
        self._turn_user_input = user_input
        self._compound_task_hint = (
            "\n\n用户这条请求包含多个子任务，请逐个完成全部子任务，全部完成后再结束。"
            if _looks_like_compound_request(user_input)
            else ""
        )
        if is_fast_greeting_text(user_input):
            self._last_intent = Intent.GREETING
            self._store_intent_info(Intent.GREETING, "pi_core")
            self.tool_choices = "none"
            state = (
                "右侧简历已加载"
                if self._has_resume_data_in_store()
                else "当前尚未加载简历"
            )
            self.system_prompt = f"{GREETING_FAST_PATH_PROMPT}\n当前状态：{state}"
            self.next_step_prompt = ""
        else:
            self.system_prompt, self.next_step_prompt = await self._generate_dynamic_prompts(
                user_input, self._last_intent
            )
            self.system_prompt = apply_visible_action_narration_guidance(
                self.system_prompt + self._compound_task_hint
            )
        self._resume_context_fingerprint = self._resume_data_fingerprint()

    def _resume_data_fingerprint(self) -> str:
        data = json.dumps(
            {
                "resume_data": ResumeDataStore.get_data(self.session_id),
                "creation_progress": self._shared_state.get("creation_progress"),
            },
            ensure_ascii=False,
            sort_keys=True,
        )
        return hashlib.sha256(data.encode("utf-8")).hexdigest()

    async def refresh_resume_context(self) -> None:
        fingerprint = self._resume_data_fingerprint()
        if fingerprint == self._resume_context_fingerprint:
            return
        self._sync_resume_loaded_state()
        system_prompt, _ = await self._generate_dynamic_prompts(
            self._turn_user_input, self._last_intent
        )
        self.system_prompt = apply_visible_action_narration_guidance(
            system_prompt + self._compound_task_hint
        )
        self._resume_context_fingerprint = fingerprint

    def _store_intent_info(self, intent: Intent, intent_source: str) -> None:
        """存储本轮意图上下文，供工具结构化结果标注来源。"""
        self._last_intent_info = {
            "intent": intent.value if hasattr(intent, "value") else str(intent),
            "intent_source": intent_source,
            "trigger": (
                "load_resume_intent"
                if intent == Intent.LOAD_RESUME
                else "simple_edit_intent"
                if intent == Intent.EDIT_CV
                else "general_intent"
            ),
        }

    def _has_resume_data_in_store(self) -> bool:
        """检查当前会话是否已有可用简历数据。"""
        resume_data = ResumeDataStore.get_data(self.session_id)
        return isinstance(resume_data, dict) and len(resume_data) > 0

    def _sync_resume_loaded_state(self) -> None:
        """
        根据 ResumeDataStore 同步 resume_loaded。

        某些轮次前端已传入 resume_data，但状态机仍为 resume_loaded=False，
        会误触发“请先加载简历”。这里以数据存在性作为兜底真值源。
        """
        loaded = self._has_resume_data_in_store()
        if self._conversation_state.context.resume_loaded != loaded:
            self._conversation_state.update_resume_loaded(loaded)
            logger.info("📋 resume_loaded state synced from ResumeDataStore")

    def _diagnosis_completed_for_loaded_resume(self) -> bool:
        """当前会话已加载的简历是否已产出过诊断（cv_analyzer 完成时打标）。"""
        resume_data = ResumeDataStore.get_data(self.session_id)
        if not isinstance(resume_data, dict):
            return False
        meta = resume_data.get("_meta") or {}
        resume_id = str(
            resume_data.get("resume_id")
            or resume_data.get("id")
            or (meta.get("resume_id") if isinstance(meta, dict) else "")
            or ""
        )
        diagnosed_for = (
            self._shared_state.get("resume_diagnosis_completed_for", "")
            if self._shared_state is not None
            else ""
        )
        return bool(resume_id) and diagnosed_for == resume_id

    def _guidance_suggestions(self) -> List[Dict[str, Any]]:
        """从 shared_state 诊断评估里取结构化建议列表（cv_suggestions_agent 写入；无则空）。"""
        if self._shared_state is None:
            return []
        assessment = self._shared_state.get("resume_guidance_assessment")
        if not isinstance(assessment, dict):
            return []
        suggestions = (assessment.get("details") or {}).get("suggestions") or []
        return [s for s in suggestions if isinstance(s, dict)]

    def _needs_fact_suggestions(self) -> List[Dict[str, Any]]:
        """建议里 status=needs_fact（缺只有用户知道的真实信息）的条目。"""
        return [s for s in self._guidance_suggestions() if s.get("status") == "needs_fact"]

    def _suggestion_by_index(self, n: Optional[int]) -> Optional[Dict[str, Any]]:
        """按 1-based 序号取单条建议（越界返回 None）。"""
        if not n:
            return None
        suggestions = self._guidance_suggestions()
        if 1 <= n <= len(suggestions):
            return suggestions[n - 1]
        return None

    @staticmethod
    def _format_suggestions_block(suggestions: List[Dict[str, Any]]) -> str:
        """建议列表 → 注入 apply prompt 的编号清单（needs_fact 标注需补充，proposed 附参考改写）。"""
        lines: List[str] = []
        for i, s in enumerate(suggestions, 1):
            section = s.get("section") or ""
            title = s.get("title") or ""
            if s.get("status") == "needs_fact":
                facts = "、".join(s.get("requires_facts") or [])
                lines.append(f"{i}. [{section}] {title} — 需补充：{facts}")
            else:
                rec = s.get("recommendation") or ""
                proposed = s.get("proposed") or ""
                tail = f"（参考改写：{proposed}）" if proposed else ""
                lines.append(f"{i}. [{section}] {title} — {rec}{tail}")
        return "\n".join(lines)

    @staticmethod
    def _format_gap_block(needs_fact_items: List[Dict[str, Any]]) -> str:
        """needs_fact 建议 → 缺口收集 prompt 的清单。"""
        lines: List[str] = []
        for s in needs_fact_items:
            section = s.get("section") or ""
            facts = "、".join(s.get("requires_facts") or [])
            lines.append(f"- [{section}] {s.get('title', '')}：需要 {facts}")
        return "\n".join(lines)

    @staticmethod
    def _build_single_apply_prompt(item: Dict[str, Any]) -> str:
        """单条 apply 的 prompt：proposed 条直接改；needs_fact 条不能改也不假装提问，
        只说明缺什么让用户补充（消除"承诺提问却不问"的断层）。"""
        block = ResumeDomainRuntime._format_suggestions_block([item])
        if item.get("status") == "needs_fact":
            return SINGLE_APPLY_NEEDS_FACT_PROMPT.format(item_block=block)
        return SINGLE_APPLY_PROMPT.format(item_block=block)



