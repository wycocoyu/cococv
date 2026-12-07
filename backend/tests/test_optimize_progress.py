"""简历模块列表、快照计数与 AskUserQuestion 工具回归测试。"""
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from backend.core.logger import setup_logging
setup_logging(False, "INFO", "logs/test")

import backend.agent.pi_core.resume_agent as _runtime  # noqa: F401 触发 tool 包初始化，避开循环导入
from backend.agent.utils.optimize_progress import (
    compute_pending_modules,
    strip_module_done_markers,
    OPTIMIZE_MODULES,
)
from backend.agent.tool.resume_data_store import ResumeDataStore


_SAMPLE_RESUME = {
    "basic": {"name": "张三", "title": "后端工程师", "email": "a@b.com"},
    "education": [{"school": "XX大学", "degree": "本科"}],
    "experience": [{"company": "美团", "details": "<p>QPS 提升3倍</p>"}],
    "projects": [
        {"name": "Agent Swarm", "description": "智能路由 70% 单Agent / 30% Swarm"},
        {"name": "P2", "description": "x"},
    ],
    "skillContent": "Python、Go、Kafka",
    "selfEvaluation": "",
    "openSource": [],
}


def test_compute_pending_includes_empty_modules():
    pending = compute_pending_modules(_SAMPLE_RESUME)
    assert "basic" in pending
    assert "education" in pending
    assert "experience" in pending
    assert "projects" in pending
    assert "skillContent" in pending
    assert "selfEvaluation" in pending
    assert "openSource" in pending
    assert "awards" in pending


def test_compute_pending_basic_empty_excluded():
    pending = compute_pending_modules({"education": [], "experience": [], "basic": {}})
    assert "basic" not in pending
    assert "education" in pending
    assert "experience" in pending


def test_compute_pending_empty_resume():
    assert compute_pending_modules(None) == []
    pending_empty = compute_pending_modules({})
    assert "basic" not in pending_empty
    assert len(pending_empty) == len(OPTIMIZE_MODULES) - 1


def test_strip_markers_removed_from_display():
    text = "已优化经历模块。\n\n[[MODULE_DONE:experience]]"
    stripped = strip_module_done_markers(text)
    assert "MODULE_DONE" not in stripped
    assert "已优化经历模块" in stripped


def _reset(sid):
    ResumeDataStore.clear_progress(sid)


def test_storage_lifecycle_and_phase_transition():
    sid = "progress-lifecycle-test"
    _reset(sid)
    progress = ResumeDataStore.init_progress(sid, _SAMPLE_RESUME)
    assert progress["status"] == "optimizing"
    assert progress["pending"][0] == "basic"
    assert progress["facts"], "初始化应缓存各模块 facts"
    assert any("3倍" in f for f in progress["facts"].get("experience", []))

    same = ResumeDataStore.init_progress(sid, _SAMPLE_RESUME)
    assert same["task_id"] == progress["task_id"]

    for mod in list(progress["pending"]):
        still_optimizing = ResumeDataStore.get_progress(sid)["status"] == "optimizing"
        assert still_optimizing
        ResumeDataStore.mark_module_done(sid, mod)

    final = ResumeDataStore.get_progress(sid)
    assert final["pending"] == []
    assert final["status"] == "reviewing"
    assert set(final["done"]) == set(compute_pending_modules(_SAMPLE_RESUME))

    _reset(sid)


def test_mark_module_done_idempotent():
    sid = "progress-idempotent-test"
    _reset(sid)
    ResumeDataStore.init_progress(sid, _SAMPLE_RESUME)
    assert ResumeDataStore.mark_module_done(sid, "basic") is True
    assert ResumeDataStore.mark_module_done(sid, "basic") is False
    assert ResumeDataStore.mark_module_done(sid, "nonexistent") is False
    _reset(sid)


def test_continue_count_and_review_flag():
    sid = "progress-continue-test"
    _reset(sid)
    ResumeDataStore.init_progress(sid, _SAMPLE_RESUME)
    assert ResumeDataStore.bump_continue_count(sid) == 1
    assert ResumeDataStore.bump_continue_count(sid) == 2
    ResumeDataStore.mark_review_dispatched(sid)
    assert ResumeDataStore.get_progress(sid)["review_dispatched"] is True
    ResumeDataStore.finish_progress(sid)
    assert ResumeDataStore.get_progress(sid) is None


def test_ask_user_question_tool_returns_structured_data():
    import asyncio
    from backend.agent.tool.ask_user_question_tool import AskUserQuestionTool

    tool = AskUserQuestionTool()
    result = asyncio.new_event_loop().run_until_complete(
        tool.execute(
            questions=[
                {"question": "你的 GPA 或专业排名？", "header": "GPA"},
                {"question": "有没有奖学金或竞赛奖项？", "header": "奖项"},
            ]
        )
    )
    assert result.structured_data is not None
    assert result.structured_data["type"] == "ask_question"
    qs = result.structured_data["questions"]
    assert len(qs) == 2
    for q in qs:
        labels = [o["label"] for o in q["options"]]
        assert labels == ["直接填写", "直接跳过"]
        assert q["multiSelect"] is False


def test_ask_user_question_tool_rejects_empty_questions():
    import asyncio
    from backend.agent.tool.ask_user_question_tool import AskUserQuestionTool

    tool = AskUserQuestionTool()
    r1 = asyncio.new_event_loop().run_until_complete(tool.execute(questions=[]))
    assert r1.error
    assert r1.structured_data is None
    r2 = asyncio.new_event_loop().run_until_complete(
        tool.execute(questions=[{"header": "只有header"}])
    )
    assert r2.error
    assert r2.structured_data is None
