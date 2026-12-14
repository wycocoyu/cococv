"""简历模块结构与建档/快照辅助函数。"""

from __future__ import annotations

import json
import re
from html import unescape
from typing import Any, Dict, List, Tuple

from backend.agent.utils.coverage_check import extract_facts

OPTIMIZE_MODULES: List[Tuple[str, str, str]] = [
    ("basic", "## Basic Information", "基本信息"),
    ("education", "## Education", "教育背景"),
    ("workExperience", "## Full-time Experience", "工作经历"),
    ("experience", "## Work Experience", "实习经历"),
    ("projects", "## Projects", "项目经历"),
    ("openSource", "## Open Source", "开源经历"),
    ("skillContent", "## Skills", "专业技能"),
    ("selfEvaluation", "## Self Evaluation", "自我评价"),
    ("awards", "## Awards", "荣誉奖项"),
]

MODULE_LABEL: Dict[str, str] = {k: label for k, _, label in OPTIMIZE_MODULES}
_MODULE_ORDER = [k for k, _, _ in OPTIMIZE_MODULES]

_MODULE_DONE_RE = re.compile(
    r"\[\[\s*MODULE_DONE\s*:\s*([A-Za-z]+)\s*(?::\s*(skip)\s*)?\]\]",
    re.IGNORECASE,
)


def has_resume_content(value: Any) -> bool:
    """Ignore item IDs and empty rich-text markup when describing readiness."""
    if isinstance(value, str):
        return bool(unescape(re.sub(r"<[^>]+>", "", value)).strip())
    if isinstance(value, dict):
        return any(has_resume_content(item) for key, item in value.items() if key != "id")
    if isinstance(value, list):
        return any(has_resume_content(item) for item in value)
    return False


def build_creation_progress(
    resume_data: Dict[str, Any], target_role: str = ""
) -> Dict[str, Any]:
    """Any usable content supports a partial draft, without requiring every section."""
    populated, missing = [], []
    for key in MODULE_LABEL:
        sections = populated if has_resume_content(resume_data.get(key)) else missing
        sections.append(key)
    draft_ready = bool(populated)
    return {
        "phase": "draft_generated" if draft_ready else "intake",
        "target_role": target_role,
        "populated_sections": populated,
        "missing_sections": missing,
        "draft_ready": draft_ready,
    }


def _module_has_content(resume_data: Dict[str, Any], key: str) -> bool:
    """某顶层模块是否有内容（列表非空 / 字符串非空 / basic 有 name 或 title）。"""
    value = resume_data.get(key)
    if key == "basic":
        if isinstance(value, str):
            return bool(value.strip())
        if isinstance(value, dict):
            return bool(str(value.get("name") or value.get("title") or "").strip())
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, dict)):
        return len(value) > 0
    return bool(value)


def compute_pending_modules(resume_data: Dict[str, Any]) -> List[str]:
    """从简历结构确定性算出模块清单（空 basic 除外）。"""
    if not isinstance(resume_data, dict):
        return []
    pending: List[str] = []
    for k in _MODULE_ORDER:
        if k == "basic" and not _module_has_content(resume_data, k):
            continue
        pending.append(k)
    return pending


def _module_text(resume_data: Dict[str, Any], key: str) -> str:
    """把某模块内容拼成纯文本，供 extract_facts 抽取关键实体。"""
    value = resume_data.get(key)
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    try:
        return json.dumps(value, ensure_ascii=False)
    except Exception:
        return str(value)


def build_module_facts(resume_data: Dict[str, Any], modules: List[str]) -> Dict[str, List[str]]:
    """一次性批量抽取各模块的关键实体（数字/专有名词）。"""
    facts: Dict[str, List[str]] = {}
    for key in modules:
        extracted = extract_facts(_module_text(resume_data, key))
        if extracted:
            facts[key] = extracted
    return facts


def strip_module_done_markers(text: str) -> str:
    """从展示给用户的文本里剥掉残留 MODULE_DONE 标记。"""
    if not text:
        return text
    cleaned = _MODULE_DONE_RE.sub("", text)
    cleaned = re.sub(r"\n[ \t]*\n[ \t]*\n+", "\n\n", cleaned)
    return cleaned.strip()
