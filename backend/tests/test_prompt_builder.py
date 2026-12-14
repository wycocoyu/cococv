"""Wave 2a-S2 PromptBuilder golden 对拍:
迁移前用 capture_prompt_golden.py 录制的 7 组合矩阵输出（fixtures/prompt_golden.json），
迁移后 ResumeDomainRuntime._generate_dynamic_prompts（委托 PromptBuilder）必须逐字符一致。
组合覆盖：有/无简历 × 只读 × 新增经历 × office 关键词 × GREETING next-step。
"""
import asyncio
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from backend.core.logger import setup_logging
setup_logging(False, "INFO", "logs/test")

import pytest

from backend.agent.pi_core.resume_domain import ResumeDomainRuntime
from backend.agent.memory import Intent
from backend.agent.tool.resume_data_store import ResumeDataStore

SESSION = "golden-prompt-session"
RESUME = {
    "basic": {"name": "张三", "email": "z@t.com"},
    "experience": [
        {"company": "美团", "position": "后端实习生", "date": "2023.01-2023.06",
         "details": "<ul class=\"custom-list\"><li>负责订单系统</li></ul>"}
    ],
    "projects": [],
}

CASES = [
    {"key": "no_resume_plain", "resume": False, "input": "帮我优化简历", "intent": "UNKNOWN"},
    {"key": "no_resume_readonly", "resume": False, "input": "看看我的简历第一段经历", "intent": "UNKNOWN"},
    {"key": "resume_plain", "resume": True, "input": "帮我优化简历", "intent": "UNKNOWN"},
    {"key": "resume_readonly", "resume": True, "input": "看看我的简历第一段经历", "intent": "UNKNOWN"},
    {"key": "resume_add_exp", "resume": True, "input": "帮我加一段在字节跳动的实习经历", "intent": "UNKNOWN"},
    {"key": "resume_office_pdf", "resume": True, "input": "帮我把简历处理成 pdf 文档", "intent": "UNKNOWN"},
    {"key": "greeting_next_step", "resume": True, "input": "你好", "intent": "GREETING"},
    # spec v2 要求的组合:有 current_resume_path(注意:此 case 在 S2 迁移后录制,
    # 性质是"向前锁定"(保护 S4+ 不破坏),非迁移对拍
    {"key": "resume_with_path", "resume": True, "input": "帮我优化简历",
     "intent": "UNKNOWN", "resume_path": "/tmp/my_resume.pdf"},
]

GOLDEN_PATH = os.path.join(os.path.dirname(__file__), "fixtures", "prompt_golden.json")


@pytest.fixture(scope="module")
def golden():
    with open(GOLDEN_PATH, encoding="utf-8") as f:
        return json.load(f)


@pytest.mark.parametrize("case", CASES, ids=[c["key"] for c in CASES])
def test_prompt_output_matches_golden(case, golden):
    ResumeDataStore.clear_data(SESSION)
    agent = ResumeDomainRuntime(session_id=SESSION)
    try:
        if case["resume"]:
            ResumeDataStore.set_data(dict(RESUME), session_id=SESSION)
            agent._conversation_state.update_resume_loaded(True)
        if case.get("resume_path"):
            agent._current_resume_path = case["resume_path"]
        intent = getattr(Intent, case["intent"])
        # asyncio.run 而非 get_event_loop:全量测试顺序下前置测试会关闭/重置
        # 当前 loop,get_event_loop 在 Python3.11 主线程无活动 loop 时直接抛错
        system_prompt, next_step = asyncio.run(
            agent._generate_dynamic_prompts(case["input"], intent)
        )
        expected = golden[case["key"]]
        # normalize: prompt 含 WORKSPACE_ROOT 绝对路径,不同机器路径不同
        # golden 录制于 /Users/mac/开源工具/ResumeAgent,本地可能是任意路径
        # 统一把不同机器上的仓库 docs 绝对路径归一
        import re
        _docs_dir = str(Path(__file__).resolve().parents[2] / "docs")
        _norm = lambda s: re.sub(
            r"[^\s]*(?:ResumeAgent|Resume-Agent)[^\s]*[\\/]+docs",
            "<WORKSPACE_ROOT>",
            s.replace(_docs_dir, "<WORKSPACE_ROOT>"),
        )
        assert _norm(system_prompt) == _norm(expected["system"]), f"{case['key']} system prompt 漂移"
        assert _norm(next_step) == _norm(expected["next_step"]), f"{case['key']} next_step 漂移"
    finally:
        ResumeDataStore.clear_data(SESSION)


def test_broad_optimize_injects_compact_orchestrator_guidance():
    agent = ResumeDomainRuntime(session_id="resume-guidance-skills")

    guidance = agent._prompt_builder.build_skill_addendum("我要优化简历")

    assert len(guidance) <= 300
    assert "cv_analyzer_agent" in guidance
    assert "cv_suggestions_agent" in guidance
    assert "[Skill: resume-diagnosis]" not in guidance
    assert "[Skill: resume-suggest]" not in guidance


def test_broad_optimize_system_prompt_drops_sub_agent_skill_rubrics():
    session_id = "broad-optimize-prompt-size"
    ResumeDataStore.clear_data(session_id)
    agent = ResumeDomainRuntime(session_id=session_id)
    ResumeDataStore.set_data(dict(RESUME), session_id=session_id)
    agent._conversation_state.update_resume_loaded(True)

    system_prompt, _ = asyncio.run(
        agent._generate_dynamic_prompts("我要优化简历", Intent.UNKNOWN)
    )

    assert "[Skill: resume-diagnosis]" not in system_prompt
    assert "[Skill: resume-suggest]" not in system_prompt
    assert "一次诊断同时产出诊断结论和只读修改建议" not in system_prompt
    # 迁移前同一组合为 10096 字符：完整 SKILL.md 重复注入主 prompt
    assert len(system_prompt) <= 7100
    ResumeDataStore.clear_data(session_id)


def test_guidance_prompts_request_grounded_natural_summaries():
    from backend.agent.prompt.manus import SYSTEM_PROMPT, VIEW_SUGGESTIONS_PROMPT

    for prompt in (SYSTEM_PROMPT, VIEW_SUGGESTIONS_PROMPT):
        assert "2-3 句自然中文" in prompt
        assert "实际建议" in prompt
        assert "不重复卡片全文" in prompt
        assert "不声称已修改" in prompt
        assert "没有建议时如实说明，不编造要点" in prompt
    assert "基于工具实际返回的证据" in SYSTEM_PROMPT
    assert "同一轮不重复调用诊断工具" in SYSTEM_PROMPT
    assert "heuristic_fallback" in SYSTEM_PROMPT
    assert "不冒充完整深度诊断" in SYSTEM_PROMPT


def test_specific_field_edit_does_not_load_diagnosis_skills():
    agent = ResumeDomainRuntime(session_id="resume-guidance-skills-specific-edit")

    guidance = agent._prompt_builder.build_skill_addendum(
        "把邮箱改成 new@example.com"
    )

    assert guidance == ""


def test_required_resume_skill_missing_fails_fast(tmp_path: Path):
    agent = ResumeDomainRuntime(session_id="resume-guidance-skills-missing")

    with pytest.raises(RuntimeError, match="Required resume Skill"):
        agent._prompt_builder.read_skill(tmp_path / "missing" / "SKILL.md")


@pytest.mark.parametrize(
    "query",
    [
        "帮我把简历处理成 pdf 文档",
        "我上传了 Word(.docx) 和 Excel(.xlsx) 表格，帮我看看项目经历",
        "制作一份求职 PPT 演示文稿",
    ],
)
def test_office_keywords_never_inject_office_files_skills(query):
    agent = ResumeDomainRuntime(session_id="no-office-skill-pollution")

    guidance = agent._prompt_builder.build_skill_addendum(query)
    system_prompt, _ = asyncio.run(
        agent._generate_dynamic_prompts(query, Intent.UNKNOWN)
    )

    assert guidance == ""
    for forbidden in ("[Skill: office-files]", "[Sub-Skill: pdf]", "[Sub-Skill: docx]", "pypdf", "pandoc"):
        assert forbidden not in system_prompt


def test_diagnosis_and_optimize_mask_pii_without_progress_slicing():
    session_id = "pii-mask-no-slicing"
    ResumeDataStore.clear_data(session_id)
    agent = ResumeDomainRuntime(session_id=session_id)
    ResumeDataStore.set_data(
        {
            "basic": {
                "name": "张三",
                "email": "secret@example.com",
                "phone": "13912345678",
                "location": "上海市徐汇区",
            },
            "experience": RESUME["experience"],
            "projects": [{"name": "分布式网关", "description": "高可用转发"}],
        },
        session_id=session_id,
    )

    for query in ("我要优化简历", "帮我诊断一下简历", "按照诊断建议帮我修改简历"):
        system_prompt, _ = asyncio.run(
            agent._generate_dynamic_prompts(query, Intent.UNKNOWN)
        )
        assert "secret@example.com" not in system_prompt
        assert "13912345678" not in system_prompt
        assert "上海市徐汇区" not in system_prompt
        assert "## 整份优化进度" not in system_prompt
        assert "延后发送" not in system_prompt
        assert "## Work Experience" in system_prompt
        assert "## Projects" in system_prompt

    readonly_prompt, _ = asyncio.run(
        agent._generate_dynamic_prompts("查看我的简历内容", Intent.UNKNOWN)
    )
    assert "secret@example.com" in readonly_prompt
    ResumeDataStore.clear_data(session_id)
