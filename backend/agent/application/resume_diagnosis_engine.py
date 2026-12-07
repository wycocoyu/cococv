"""LLM-backed resume diagnosis with a deterministic structural fallback."""

from __future__ import annotations

import hashlib
import inspect
import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Awaitable, Callable, Mapping, Sequence

from backend.agent.application.resume_diagnosis import (
    _clamp_score,
    _plain_text,
    build_resume_diagnosis,
)
from backend.agent.llm import LLM
from backend.agent.schema import ToolChoice
from backend.agent.utils.resume_context import redact_context_text, redact_resume_for_llm
from backend.ai_phrase_blacklist import (
    build_ai_phrase_check_block,
    build_ai_phrase_rule_block,
)
from backend.core.logger import get_logger

logger = get_logger(__name__)

@dataclass(frozen=True)
class DiagnosisProgress:
    content: str
    index: int
    total: int


DiagnosisProgressCallback = Callable[[DiagnosisProgress], Awaitable[None]]

_EMAIL_RE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.IGNORECASE)
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)")

_SUBMIT_DIAGNOSIS_TOOL = {
    "type": "function",
    "function": {
        "name": "submit_resume_diagnosis",
        "description": "Submit an evidence-grounded resume diagnosis with optional calibrated scores.",
        "parameters": {
            "type": "object",
            "properties": {
                "public_trace": {
                    "type": "array",
                    "minItems": 4,
                    "maxItems": 4,
                    "items": {"type": "string"},
                    "description": (
                        "Four concise user-visible progress narrations in this order: "
                        "structure completeness, achievement evidence, interview risk, job matching."
                    ),
                },
                "scores": {
                    "type": "object",
                    "properties": {
                        "content": {"type": "integer", "minimum": 0, "maximum": 100},
                        "interview": {"type": "integer", "minimum": 0, "maximum": 100},
                        "matching": {"type": "integer", "minimum": 0, "maximum": 100},
                    },
                    "required": ["content", "interview", "matching"],
                    "additionalProperties": False,
                },
                "overall_evaluation": {"type": "string"},
                "strengths": {"type": "array", "items": {"type": "string"}},
                "must_fix": {"type": "array", "items": {"type": "string"}},
                "should_fix": {"type": "array", "items": {"type": "string"}},
                "optional": {"type": "array", "items": {"type": "string"}},
                "dimension_descriptions": {
                    "type": "object",
                    "properties": {
                        "content": {"type": "string"},
                        "interview": {"type": "string"},
                        "matching": {"type": "string"},
                    },
                    "required": ["content", "interview", "matching"],
                    "additionalProperties": False,
                },
            },
            "required": [
                "public_trace",
                "overall_evaluation",
                "strengths",
                "must_fix",
                "should_fix",
                "optional",
                "dimension_descriptions",
            ],
            "additionalProperties": False,
        },
    },
}

# 逐条修改建议的字段 schema（诊断轮与建议轮共用条目形状）。
# 2026-07-16 拆分：suggestions 从诊断轮剥离——它是诊断输出 token 的大头，
# 与打分/发现挤在同一次 LLM 调用里拖慢诊断；改为用户点「查看修改建议」时
# 由 suggest() 单独生成（见 ResumeGuidanceModule.suggest）。
_SUGGESTION_ITEM_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "section": {"type": "string"},
        "severity": {
            "type": "string",
            "enum": ["critical", "warning", "suggestion"],
        },
        "original": {"type": "string"},
        "recommendation": {"type": "string"},
        "proposed": {"type": "string"},
        "evidence": {"type": "string"},
        "requires_facts": {
            "type": "array",
            "items": {"type": "string"},
        },
    },
    "required": [
        "title",
        "section",
        "severity",
        "original",
        "recommendation",
        "evidence",
        "requires_facts",
    ],
    "additionalProperties": False,
}

_SUBMIT_SUGGESTIONS_TOOL = {
    "type": "function",
    "function": {
        "name": "submit_resume_suggestions",
        "description": "Submit up to 6 concrete, evidence-grounded resume improvement suggestions without padding.",
        "parameters": {
            "type": "object",
            "properties": {
                "suggestions": {
                    "type": "array",
                    "minItems": 0,
                    "maxItems": 6,
                    "items": _SUGGESTION_ITEM_SCHEMA,
                },
            },
            "required": ["suggestions"],
            "additionalProperties": False,
        },
    },
}

_SUGGESTIONS_SYSTEM_PROMPT = """你是一名严谨、友善的资深招聘顾问。基于给出的诊断结论和简历正文，生成 0–6 条具体修改建议。有几条真实问题就给几条，不凑数，不强行改动写得好的内容。

要求：
1. 建议必须引用简历原文或明确缺口作为依据，不能套话，不得要求再次分析。
2. 建议确需但缺少院校、日期、GPA、成果依据等事实时，requires_facts 写明需要用户补什么，proposed 留空；严禁用示例值冒充成品，不要求补充姓名或联系方式。
3. proposed 只有在不新增事实、能直接基于原文安全改写时才填写。
4. 不复述姓名、电话、邮箱等个人敏感信息，不虚构简历里没有的事实。
5. 优先覆盖诊断结论中 must_fix / should_fix 指出的问题，调用 submit_resume_suggestions 提交。""" + build_ai_phrase_rule_block("zh")

_SYSTEM_PROMPT = """你是一名严谨、友善的资深招聘顾问。请基于给出的简历正文和结构基线做真实诊断。

要求：
1. 结论必须有简历中的具体字段、事实或缺失项作为依据，不能套话。
2. 覆盖结构完整度、成果证据、面试风险、岗位匹配四个方向。
3. public_trace 是给用户看的加工后诊断轨迹，不是原始思维链：每条只写“核对了什么 + 看到了什么证据/缺口 + 当前判断”，不要写自我辩论、概率猜测或内部指令。
4. 不复述姓名、电话、邮箱等个人敏感信息，不虚构简历里没有的事实。
5. 本轮只做诊断，不生成逐条修改建议（用户点「查看修改建议」时另行生成）。
6. 结构基线只作评分参考，不代表内容深度或真实 JD 匹配。可在 scores 中提交 content（内容质量）、interview（面试证据）、matching（目标岗位匹配）三个 0–100 的整数分数，结合实际技术深度、个人贡献、可核验成果和会话 JD 校准，并在维度描述中说明依据；无充分依据时省略 scores，保留结构基线。不得把分数解释为初筛概率或面试通过率。
7. 尊重已有的具体证据和自然表达，不因缺少模板、术语或数字就机械扣分。每类发现最多保留六条实质问题，不凑数，调用 submit_resume_diagnosis 提交。""" + build_ai_phrase_check_block()


def _skill_system_prompt(base_prompt: str, skill_name: str) -> str:
    skill_path = Path(__file__).resolve().parents[1] / "skills" / skill_name / "SKILL.md"
    content = skill_path.read_text(encoding="utf-8").strip()
    if not content:
        raise RuntimeError(f"resume guidance Skill is empty: {skill_path}")
    return f"{base_prompt}\n\n[Skill: {skill_name}]\n{content}"


@lru_cache(maxsize=1)
def _guidance_system_prompt() -> str:
    return _skill_system_prompt(_SYSTEM_PROMPT, "resume-diagnosis")


@lru_cache(maxsize=1)
def _suggestions_system_prompt() -> str:
    return _skill_system_prompt(_SUGGESTIONS_SYSTEM_PROMPT, "resume-suggest")


def _clean_text(value: Any, *, max_length: int = 300) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    text = _EMAIL_RE.sub("[邮箱已隐藏]", text)
    text = _PHONE_RE.sub("[电话已隐藏]", text)
    return text[:max_length].strip()


def _clean_list(value: Any, fallback: list[str]) -> list[str]:
    if not isinstance(value, list):
        return list(fallback)
    cleaned = [_clean_text(item) for item in value]
    cleaned = [item for item in cleaned if item]
    return cleaned[:6] or list(fallback)


def _fallback_trace(payload: Mapping[str, Any]) -> list[str]:
    details = payload.get("details") or {}
    issues = details.get("issues") or {}
    dimensions = details.get("dimensions") or {}
    must_fix = issues.get("must_fix") or []
    should_fix = issues.get("should_fix") or []
    strengths = details.get("strengths") or []

    structure_evidence = (must_fix or should_fix or ["主要模块已经具备可分析内容。"])[0]
    achievement_evidence = (strengths or should_fix or ["经历中的动作与结果证据仍需继续核对。"])[0]
    interview_evidence = (dimensions.get("interview") or {}).get(
        "description", "已核对经历是否足以支撑面试追问。"
    )
    matching_evidence = (dimensions.get("matching") or {}).get(
        "description", "已核对求职方向、技能与经历之间的对应关系。"
    )
    return [
        _clean_text(f"先核对结构完整度：{structure_evidence}"),
        _clean_text(f"再看成果证据：{achievement_evidence}"),
        _clean_text(f"接着检查面试风险：{interview_evidence}"),
        _clean_text(f"最后核对岗位匹配：{matching_evidence}"),
    ]


def _resume_context(resume_data: Mapping[str, Any]) -> str:
    return json.dumps(redact_resume_for_llm(resume_data), ensure_ascii=False, indent=2)


def _session_context(
    resume_data: Mapping[str, Any], session_jd: str, conversation_context: str
) -> str:
    parts = []
    if session_jd.strip():
        parts.append(
            "目标岗位 JD（会话级）：\n"
            + redact_context_text(session_jd, resume_data)[:2000]
        )
    if conversation_context.strip():
        parts.append(
            "近期用户上下文：\n"
            + redact_context_text(conversation_context, resume_data)[:1200]
        )
    return "\n\n" + "\n\n".join(parts) if parts else ""


_TRAILING_COMMA_RE = re.compile(r",(\s*[}\]])")
_CODE_FENCE_RE = re.compile(r"^\s*```[A-Za-z0-9_-]*\s*|\s*```\s*$")
# 供应商返回的工具参数偶发不可用（截断、围栏、原始换行），一律值得再试一次。
_RETRYABLE_TOOL_ERRORS = (
    AttributeError,
    TypeError,
    ValueError,
    json.JSONDecodeError,
)


def _json_object_candidates(raw: str) -> list[str]:
    text = raw.strip()
    candidates = [text]
    unfenced = _CODE_FENCE_RE.sub("", text).strip()
    if unfenced and unfenced not in candidates:
        candidates.append(unfenced)
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        extracted = text[start : end + 1]
        if extracted not in candidates:
            candidates.append(extracted)
    return candidates


def _loads_tool_json(raw: str) -> dict[str, Any]:
    """解析工具参数 JSON，容忍代码围栏、字符串内原始控制字符和尾随逗号。

    线上 DeepSeek 偶发返回带围栏或未转义换行的参数，直接 json.loads 会抛
    JSONDecodeError 并把整轮诊断打回结构基线。
    """
    for candidate in _json_object_candidates(str(raw or "")):
        repaired = _TRAILING_COMMA_RE.sub(r"\1", candidate)
        for text in (candidate, repaired):
            for strict in (True, False):
                try:
                    parsed = json.loads(text, strict=strict)
                except ValueError:
                    continue
                if isinstance(parsed, dict):
                    return parsed
    raise ValueError("diagnosis tool arguments are not an object")


def _max_tokens_override(llm: Any) -> dict[str, Any]:
    """仅当适配器显式声明 max_tokens 参数时才透传，避免与 max_completion_tokens 冲突。"""
    try:
        parameter = inspect.signature(llm.ask_tool).parameters.get("max_tokens")
    except (TypeError, ValueError):
        return {}
    if parameter is None or parameter.kind is inspect.Parameter.VAR_KEYWORD:
        return {}
    return {"max_tokens": max(4096, getattr(llm, "max_tokens", 4096) or 4096)}


def _tool_arguments(response: Any) -> dict[str, Any]:
    calls = getattr(response, "tool_calls", None) or []
    if not calls:
        raise ValueError("diagnosis model did not call submit_resume_diagnosis")
    function = getattr(calls[0], "function", None)
    arguments = getattr(function, "arguments", None)
    if isinstance(arguments, str):
        arguments = _loads_tool_json(arguments)
    if not isinstance(arguments, dict):
        raise ValueError("diagnosis tool arguments are not an object")
    return arguments


def _resume_revision(resume_data: Mapping[str, Any]) -> str:
    canonical = json.dumps(
        resume_data,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:20]


def _normalize_section(value: Any) -> str:
    raw = _clean_text(value, max_length=40)
    lowered = raw.lower()
    aliases = (
        (("教育", "院校", "gpa"), "education"),
        (("项目", "开源"), "projects"),
        (("工作", "实习", "职业", "经历", "成果"), "experience"),
        (("技能", "技术栈"), "skills"),
        (("基本", "求职", "目标岗位"), "basic"),
        (("整体", "全局"), "overall"),
    )
    for keywords, normalized in aliases:
        if any(keyword in lowered for keyword in keywords):
            return normalized
    ascii_section = re.sub(r"[^a-z0-9_-]", "", lowered)
    return ascii_section or "overall"


def _required_facts_for_issue(issue: str) -> list[str]:
    if "教育经历为空" in issue or "院校名称" in issue:
        return ["真实院校", "专业", "学历", "在读时间"]
    if "工作或实习经历为空" in issue:
        return ["真实工作或实习经历"]
    if "项目经历" in issue and ("为空" in issue or "偏弱" in issue):
        return ["真实项目经历"]
    if "目标岗位未明确" in issue:
        return ["目标岗位"]
    if "完整时间范围" in issue:
        return ["真实起止时间"]
    if "量化结果" in issue:
        return ["可核验的真实成果数据"]
    return []


def _baseline_suggestions(payload: Mapping[str, Any]) -> list[dict[str, Any]]:
    details = payload.get("details") or {}
    issues = details.get("issues") if isinstance(details, Mapping) else {}
    suggestions: list[dict[str, Any]] = []
    groups = (
        ("critical", (issues or {}).get("must_fix") or []),
        ("warning", (issues or {}).get("should_fix") or []),
        ("suggestion", (issues or {}).get("optional") or []),
    )
    for severity, items in groups:
        for raw_issue in items:
            issue = _clean_text(raw_issue, max_length=360)
            if not issue:
                continue
            requires_facts = _required_facts_for_issue(issue)
            section = _normalize_section(issue)
            recommendation = (
                f"补充{'、'.join(requires_facts)}，只填写可以核验的真实信息。"
                if requires_facts
                else f"围绕“{issue.rstrip('。')}”调整对应模块，保留原有事实并把动作、证据和岗位价值写清楚。"
            )
            suggestions.append(
                {
                    "title": issue.rstrip("。")[:48],
                    "section": section,
                    "severity": severity,
                    "original": issue,
                    "recommendation": recommendation,
                    "evidence": issue,
                    "requires_facts": requires_facts,
                }
            )
            if len(suggestions) >= 5:
                return suggestions

    # Keep dimension-grounded advice for empty or unusable model responses.
    dimensions = details.get("dimensions") if isinstance(details, Mapping) else {}
    supplements = (
        (
            "强化成果证据",
            "experience",
            "检查每段核心经历是否同时写清动作、技术手段和可验证结果。",
            ((dimensions or {}).get("content") or {}).get("description", ""),
        ),
        (
            "补足面试可追问细节",
            "experience",
            "为关键经历补充难点、个人决策和结果依据，保留所有真实信息。",
            ((dimensions or {}).get("interview") or {}).get("description", ""),
        ),
        (
            "聚焦目标岗位匹配",
            "basic",
            "把求职方向、技能与核心经历对齐到同一个目标岗位，不新增未核实事实。",
            ((dimensions or {}).get("matching") or {}).get("description", ""),
        ),
    )
    existing_titles = {item["title"] for item in suggestions}
    for title, section, recommendation, evidence in supplements:
        if len(suggestions) >= 3:
            break
        if title in existing_titles:
            continue
        suggestions.append(
            {
                "title": title,
                "section": section,
                "severity": "suggestion",
                "original": _clean_text(evidence) or "该维度需要继续加强证据表达。",
                "recommendation": recommendation,
                "evidence": _clean_text(evidence) or "结构基线提示该维度仍有提升空间。",
                "requires_facts": [],
            }
        )
        existing_titles.add(title)
    return suggestions[:5]


def _normalize_suggestions(
    raw: Any,
    *,
    fallback: list[dict[str, Any]],
    assessment_id: str,
    revision: str,
) -> list[dict[str, Any]]:
    source = raw if isinstance(raw, list) and raw else fallback
    normalized: list[dict[str, Any]] = []
    for index, item in enumerate(source):
        if not isinstance(item, Mapping):
            continue
        title = _clean_text(item.get("title"), max_length=80)
        recommendation = _clean_text(item.get("recommendation"), max_length=500)
        evidence = _clean_text(item.get("evidence"), max_length=360)
        if not title or not recommendation or not evidence:
            continue
        severity = str(item.get("severity") or "suggestion")
        if severity not in {"critical", "warning", "suggestion"}:
            severity = "suggestion"
        section = _normalize_section(item.get("section"))
        requires_raw = item.get("requires_facts")
        requires_facts = (
            [_clean_text(value, max_length=80) for value in requires_raw]
            if isinstance(requires_raw, list)
            else []
        )
        requires_facts = [value for value in requires_facts if value][:6]
        suggestion_key = f"{revision}|{section}|{title}|{index}"
        normalized_item: dict[str, Any] = {
            "suggestion_id": "suggestion_"
            + hashlib.sha256(suggestion_key.encode("utf-8")).hexdigest()[:16],
            "assessment_id": assessment_id,
            "section": section,
            "severity": severity,
            "title": title,
            "original": _clean_text(item.get("original"), max_length=500),
            "recommendation": recommendation,
            "evidence": evidence,
            "requires_facts": requires_facts,
            "status": "needs_fact" if requires_facts else "proposed",
            "resume_ref": {"revision": revision},
        }
        proposed = _clean_text(item.get("proposed"), max_length=800)
        if proposed and not requires_facts:
            normalized_item["proposed"] = proposed
        normalized.append(normalized_item)
        if len(normalized) == 6:
            break
    if normalized:
        return normalized
    if source is not fallback:
        return _normalize_suggestions(
            fallback,
            fallback=[],
            assessment_id=assessment_id,
            revision=revision,
        )
    return []


def _report_preview_lines(lines: Sequence[str]) -> list[str]:
    preview = []
    for line in lines:
        text = _plain_text(line)
        if not text or re.match(r"^#{1,6}(?:\s|$)", text):
            continue
        text = re.sub(r"^(?:[-*+]\s+|\d+[.)]\s+|>\s*)", "", text)
        text = re.sub(r"!?\[([^\]]+)\]\([^)]*\)", r"\1", text)
        text = re.sub(r"[*`]|__|~~", "", text).strip()
        if text:
            preview.append(text[:60].rstrip())
        if len(preview) == 4:
            break
    return preview


def format_diagnosis_markdown(
    assessment: Mapping[str, Any],
) -> tuple[str, str, list[str]]:
    title = "简历深度诊断报告"
    details = assessment.get("details") or {}
    lines = [f"# {title}", "", "## 整体判断", "", details.get("overall_evaluation") or ""]
    lines.extend(["", "## 核心短板与优先改进项", ""])
    issues = details.get("issues") or {}
    for key, severity in (
        ("must_fix", "必须修改"),
        ("should_fix", "建议修改"),
        ("optional", "可选优化"),
    ):
        lines.extend(f"- **[{severity}]** {issue}" for issue in issues.get(key) or [])

    strengths = details.get("strengths") or []
    if strengths:
        lines.extend(["", "## 已立住的优势", ""])
        lines.extend(f"- {strength}" for strength in strengths)

    lines.extend(["", "## 分维度审视"])
    dimensions = details.get("dimensions") or {}
    for key, label in (
        ("content", "结构与内容"),
        ("interview", "面试风险"),
        ("matching", "岗位匹配"),
    ):
        description = (dimensions.get(key) or {}).get("description")
        if description:
            lines.extend(["", f"### {label}", "", description])
    markdown = "\n".join(lines).strip()
    return title, markdown, _report_preview_lines(markdown.splitlines())


def format_suggestions_markdown(
    suggestions: Sequence[Mapping[str, Any]],
) -> tuple[str, str, list[str]]:
    title = "简历修改建议清单"
    lines = [f"# {title}"]
    section_labels = {
        "basic": "基本信息",
        "education": "教育经历",
        "experience": "工作与实习经历",
        "projects": "项目经历",
        "skills": "技能",
        "overall": "整体简历",
    }
    summaries = []
    for index, suggestion in enumerate(suggestions, start=1):
        section = suggestion["section"]
        label = section_labels.get(section, section)
        heading = f"{suggestion['title']}（{label}）"
        summaries.append(heading)
        evidence = suggestion.get("evidence") or ""
        current_or_gap = suggestion.get("original") or evidence or "未提供原文或缺口说明。"
        lines.extend([
            "", f"## {index}. {heading}", "",
            f"- **现状与缺口**：{current_or_gap}",
        ])
        facts = suggestion.get("requires_facts") or []
        if facts or suggestion.get("status") == "needs_fact":
            required = "、".join(facts) or suggestion["recommendation"]
            lines.append(f"- **需补充真实细节**：{required}（不编造占位数字）")
        else:
            proposed = suggestion.get("proposed") or suggestion["recommendation"]
            lines.append(f"- **修改方案**：{proposed}")
        lines.append(f"- **判断依据**：{evidence or '未提供具体依据。'}")
    if not suggestions:
        lines.extend(["", "当前没有需要修改的建议。"])
        summaries.append(lines[-1])
    return title, "\n".join(lines), _report_preview_lines(summaries)


class ResumeGuidanceModule:
    """Deep module for one evidence-grounded diagnosis and its read-only advice."""

    def __init__(self, llm: Any | None = None):
        self.llm = llm or LLM()

    @staticmethod
    def resume_revision(resume_data: Mapping[str, Any]) -> str:
        """Stable revision used to reject stale cached assessments."""
        return _resume_revision(resume_data)

    async def _ask_tool_arguments(self, **call_kwargs: Any) -> dict[str, Any]:
        """调用带工具的 LLM 并解析参数；参数不可用时轻量重试一次。"""
        call_kwargs.update(_max_tokens_override(self.llm))
        try:
            return _tool_arguments(await self.llm.ask_tool(**call_kwargs))
        except _RETRYABLE_TOOL_ERRORS as exc:
            logger.warning(
                "LLM tool payload unusable; retrying once: {}",
                type(exc).__name__,
            )
        return _tool_arguments(await self.llm.ask_tool(**call_kwargs))

    @staticmethod
    def present(
        assessment: Mapping[str, Any], mode: str
    ) -> dict[str, Any]:
        """Present one stored assessment without rerunning analysis."""
        assessment_id = str(assessment.get("assessment_id") or "")
        resume_ref = dict(assessment.get("resume_ref") or {})
        if mode == "diagnosis":
            artifact_id = str(assessment.get("artifact_id") or f"diagnosis_{assessment_id}")
            payload = dict(assessment)
            title, markdown, preview_lines = format_diagnosis_markdown(assessment)
            kind = "resume_diagnosis"
            skill = "resume-diagnosis"
        elif mode == "suggestions":
            artifact_id = f"suggestions_{assessment_id}"
            payload = {
                "assessment_id": assessment_id,
                "suggestions": list(
                    ((assessment.get("details") or {}).get("suggestions") or [])
                ),
            }
            title, markdown, preview_lines = format_suggestions_markdown(payload["suggestions"])
            kind = "resume_suggestions"
            skill = "resume-suggest"
        else:
            raise ValueError(f"Unsupported resume guidance presentation: {mode}")
        report = {
            "report_title": title,
            "report_markdown": markdown,
            "preview_lines": preview_lines,
        }
        payload.update(report)
        return {
            **report,
            "schema_version": str(assessment.get("schema_version") or "2.0"),
            "artifact_id": artifact_id,
            "kind": kind,
            "resume_ref": resume_ref,
            "source": {"skill": skill, "assessment_id": assessment_id},
            "payload": payload,
        }

    async def suggest(
        self,
        resume_data: Mapping[str, Any],
        assessment: dict[str, Any],
        *,
        session_jd: str = "",
        conversation_context: str = "",
    ) -> dict[str, Any]:
        """基于已有诊断结论单独生成逐条修改建议（2026-07-16 诊断/建议拆分）。

        诊断轮不再产出 suggestions（拖慢诊断）；用户点「查看修改建议」时才
        跑这一次轻量 LLM 调用——grounding 直接复用已存 assessment 的结论与
        问题清单，不重算诊断。生成结果回写 assessment["details"]["suggestions"]
        （调用方负责把更新后的 assessment 存回 shared_state，实现重复查看
        缓存命中），返回 kind="resume_suggestions" 的 envelope。
        LLM 失败时回退结构基线建议（与诊断轮既有 fallback 语义一致）。
        """
        assessment_id = str(assessment.get("assessment_id") or "")
        revision = str(
            (assessment.get("resume_ref") or {}).get("revision")
            or _resume_revision(resume_data)
        )
        resume_id = str((assessment.get("resume_ref") or {}).get("id") or "")
        details = assessment.get("details") or {}
        fallback_suggestions = _baseline_suggestions(assessment)

        grounding = {
            "overall_evaluation": details.get("overall_evaluation") or "",
            "issues": details.get("issues") or {},
            "dimensions": details.get("dimensions") or {},
        }
        user_prompt = (
            "诊断结论：\n"
            + redact_context_text(json.dumps(grounding, ensure_ascii=False), resume_data)
            + "\n\n"
            f"已屏蔽联系方式的简历正文：\n{_resume_context(resume_data)}"
            + _session_context(resume_data, session_jd, conversation_context)
        )

        system_prompt = _suggestions_system_prompt()
        raw_suggestions: Any = None
        try:
            raw_suggestions = (
                await self._ask_tool_arguments(
                    messages=[{"role": "user", "content": user_prompt}],
                    system_msgs=[{"role": "system", "content": system_prompt}],
                    tools=[_SUBMIT_SUGGESTIONS_TOOL],
                    tool_choice=ToolChoice.REQUIRED,
                    temperature=0.2,
                )
            ).get("suggestions")
        except Exception as exc:
            # External AI boundary：建议生成失败时回退结构基线建议，
            # 与诊断轮的 heuristic_fallback 语义一致。
            logger.warning(
                "LLM resume suggestions request failed; using structural fallback: {}",
                type(exc).__name__,
            )

        normalized = _normalize_suggestions(
            raw_suggestions,
            fallback=fallback_suggestions,
            assessment_id=assessment_id,
            revision=revision,
        )
        for suggestion in normalized:
            suggestion["resume_ref"] = {"id": resume_id, "revision": revision}
        assessment.setdefault("details", {})["suggestions"] = normalized
        return self.present(assessment, "suggestions")

    async def assess(
        self,
        resume_data: Mapping[str, Any],
        question: str,
        *,
        on_progress: DiagnosisProgressCallback | None = None,
        session_jd: str = "",
        conversation_context: str = "",
    ) -> dict[str, Any]:
        baseline = build_resume_diagnosis(resume_data)
        revision = _resume_revision(resume_data)
        resume_id = str((baseline.get("resume") or {}).get("id") or "")
        assessment_seed = f"{revision}|{_clean_text(question, max_length=200)}"
        assessment_id = "assessment_" + hashlib.sha256(
            assessment_seed.encode("utf-8")
        ).hexdigest()[:16]

        def finish(payload: dict[str, Any]) -> dict[str, Any]:
            payload["schema_version"] = "2.0"
            payload["assessment_id"] = assessment_id
            payload["resume_ref"] = {"id": resume_id, "revision": revision}
            payload["artifact_id"] = f"diagnosis_{assessment_id}"
            payload["kind"] = "resume_diagnosis"
            payload["source"] = {
                "skill": "resume-diagnosis",
                "assessment_id": assessment_id,
            }
            # 2026-07-16 拆分：诊断轮不再生成 suggestions（输出 token 大头，
            # 拖慢诊断）。用户点「查看修改建议」时由 suggest() 单独生成并回写
            # details.suggestions（见 cv_suggestions_agent 工具）。
            payload["details"]["suggestions"] = []
            # Phase 3 write/down-drill actions stay closed in the first read-only
            # release.  The artifacts keep stable IDs so a later structured
            # action transport can be added without reviving message-string routing.
            payload["details"]["actions"] = []
            (
                payload["report_title"],
                payload["report_markdown"],
                payload["preview_lines"],
            ) = format_diagnosis_markdown(payload)
            return payload

        fallback_trace = _fallback_trace(baseline)
        compact_baseline = {
            "scores": baseline["summary"],
            "issues": baseline["details"]["issues"],
            "strengths": baseline["details"]["strengths"],
            "dimensions": baseline["details"]["dimensions"],
        }
        user_prompt = (
            f"用户诊断目标：{_clean_text(question, max_length=200)}\n\n"
            f"结构基线：\n{json.dumps(compact_baseline, ensure_ascii=False)}\n\n"
            f"已屏蔽联系方式的简历正文：\n{_resume_context(resume_data)}"
            + _session_context(resume_data, session_jd, conversation_context)
        )

        system_prompt = _guidance_system_prompt()
        if on_progress is not None:
            try:
                await on_progress(
                    DiagnosisProgress(
                        content="正在结合简历正文做深度诊断…",
                        index=0,
                        total=1,
                    )
                )
            except Exception as exc:
                logger.warning(
                    "Resume diagnosis progress delivery failed: {}",
                    type(exc).__name__,
                )

        try:
            diagnosis = await self._ask_tool_arguments(
                messages=[{"role": "user", "content": user_prompt}],
                system_msgs=[{"role": "system", "content": system_prompt}],
                tools=[_SUBMIT_DIAGNOSIS_TOOL],
                tool_choice=ToolChoice.REQUIRED,
                temperature=0.2,
            )
        except Exception as exc:
            # External AI boundary: the product explicitly keeps the structural
            # baseline available when the provider is down, times out, or keeps
            # returning an unusable tool payload.
            logger.warning(
                "LLM resume diagnosis request failed; using structural fallback: {}",
                type(exc).__name__,
            )
            baseline["details"]["public_trace"] = fallback_trace
            baseline["details"]["diagnosis_source"] = "heuristic_fallback"
            return finish(baseline)

        raw_trace = diagnosis.get("public_trace", [])
        if not isinstance(raw_trace, list):
            raw_trace = []
        trace = [_clean_text(item) for item in raw_trace]
        trace = [item for item in trace if item]
        if len(trace) != 4:
            trace = fallback_trace
            trace_source = "heuristic_calibration"
        else:
            trace_source = "llm"

        details = baseline["details"]
        scores = diagnosis.get("scores")
        if isinstance(scores, Mapping) and all(
            type(scores.get(key)) is int for key in ("content", "interview", "matching")
        ):
            content, interview, matching = (
                _clamp_score(scores[key]) for key in ("content", "interview", "matching")
            )
            baseline["summary"].update(
                content_score=content,
                quality_score=content,
                interview_score=interview,
                competitiveness_score=interview,
                matching_score=matching,
                overall_score=_clamp_score(
                    content * 0.4 + interview * 0.3 + matching * 0.3
                ),
                screening_score=_clamp_score(
                    content * 0.45 + interview * 0.35 + matching * 0.2
                ),
            )
            for key, score in zip(
                ("content", "interview", "matching"), (content, interview, matching)
            ):
                details["dimensions"][key]["score"] = score
        details["overall_evaluation"] = _clean_text(
            diagnosis.get("overall_evaluation"), max_length=500
        ) or details["overall_evaluation"]
        details["strengths"] = _clean_list(
            diagnosis.get("strengths"), details["strengths"]
        )
        details["issues"]["must_fix"] = _clean_list(
            diagnosis.get("must_fix"), details["issues"]["must_fix"]
        )
        details["issues"]["should_fix"] = _clean_list(
            diagnosis.get("should_fix"), details["issues"]["should_fix"]
        )
        details["issues"]["optional"] = _clean_list(
            diagnosis.get("optional"), details["issues"]["optional"]
        )
        raw_dimensions = diagnosis.get("dimension_descriptions") or {}
        dimension_copy = raw_dimensions if isinstance(raw_dimensions, Mapping) else {}
        for key in ("content", "interview", "matching"):
            description = _clean_text(dimension_copy.get(key))
            if description:
                details["dimensions"][key]["description"] = description
        details["public_trace"] = trace
        details["trace_source"] = trace_source
        details["diagnosis_source"] = "llm"
        return finish(baseline)

    async def diagnose(
        self,
        resume_data: Mapping[str, Any],
        question: str,
    ) -> dict[str, Any]:
        """Compatibility Interface for existing callers during the migration."""
        return await self.assess(resume_data, question)


ResumeDiagnosisEngine = ResumeGuidanceModule
