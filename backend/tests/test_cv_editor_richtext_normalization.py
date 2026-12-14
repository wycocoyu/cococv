"""确定性富文本列表归一测试：cv_editor_agent 与 CVEditor 自动将纯文本要点转为 custom-list HTML。"""

import asyncio
from copy import deepcopy

import pytest

from backend.agent.agent.cv_editor import CVEditor
from backend.agent.tool.cv_editor_agent_tool import CVEditorAgentTool
from backend.agent.tool.resume_data_store import ResumeDataStore


BASE_RESUME = {
    "resume_id": "editor-richtext-test",
    "basic": {"name": "李四", "title": "后端工程师"},
    "experience": [
        {"id": "exp_1", "company": "美团", "position": "后端实习生", "date": "2024", "details": "<p>旧内容</p>"}
    ],
    "workExperience": [
        {"id": "work_1", "company": "字节跳动", "position": "研发工程师", "date": "2025", "details": "<p>旧内容</p>"}
    ],
    "projects": [
        {"id": "proj_1", "name": "网关系统", "role": "核心开发", "date": "2024", "description": "<p>旧项目</p>"}
    ],
    "openSource": [
        {"id": "os_1", "name": "fast-rpc", "role": "Maintainer", "repo": "https://github.com/x/y", "description": "<p>旧开源</p>"}
    ],
}


@pytest.mark.parametrize(
    "path,section,field",
    [
        ("experience[0].details", "experience", "details"),
        ("workExperience[0].details", "workExperience", "details"),
        ("projects[0].description", "projects", "description"),
        ("openSource[0].description", "openSource", "description"),
    ],
)
@pytest.mark.parametrize(
    "raw_bullets",
    [
        "- 负责核心交易链路重构\n- 慢查询数量下降 80%",
        "• 负责核心交易链路重构\n• 慢查询数量下降 80%",
        "•负责核心交易链路重构\n•慢查询数量下降 80%",
        "1. 负责核心交易链路重构\n2. 慢查询数量下降 80%",
    ],
)
def test_cv_editor_tool_normalizes_plain_bullets_across_all_four_sections(
    path, section, field, raw_bullets
):
    sid = f"tool-norm-{section}"
    ResumeDataStore.clear_data(sid)
    ResumeDataStore.set_data(deepcopy(BASE_RESUME), session_id=sid)

    tool = CVEditorAgentTool(session_id=sid)
    result = asyncio.run(tool.execute(path=path, action="update", value=raw_bullets))

    assert result.error is None
    saved = ResumeDataStore.get_data(sid)[section][0][field]
    assert saved == (
        '<ul class="custom-list">'
        "<li><p>负责核心交易链路重构</p></li>"
        "<li><p>慢查询数量下降 80%</p></li>"
        "</ul>"
    )
    ResumeDataStore.clear_data(sid)


@pytest.mark.parametrize(
    "section,payload,field",
    [
        ("experience", {"company": "腾讯", "position": "实习生", "date": "2025", "details": "- 实现缓存预热\n- 降低毛刺"}, "details"),
        ("workExperience", {"company": "阿里", "position": "后端", "date": "2026", "details": "• 主导分库分表\n• 零停机迁移"}, "details"),
        ("projects", {"name": "调度引擎", "role": "负责人", "date": "2025", "description": "1. 设计 DAG 编排\n2. 支持秒级容灾"}, "description"),
        ("openSource", {"name": "kv-engine", "repo": "https://github.com/a/b", "description": "- 提交 LSM 压缩补丁\n- 补充压测基准"}, "description"),
    ],
)
def test_cv_editor_tool_add_normalizes_bullets_and_preserves_schema(
    section, payload, field
):
    sid = f"tool-add-{section}"
    ResumeDataStore.clear_data(sid)
    ResumeDataStore.set_data(deepcopy(BASE_RESUME), session_id=sid)

    tool = CVEditorAgentTool(session_id=sid)
    result = asyncio.run(tool.execute(path=section, action="add", value=payload))

    assert result.error is None
    added = ResumeDataStore.get_data(sid)[section][-1]
    assert added[field].startswith('<ul class="custom-list"><li>')
    assert added[field].count("<li>") == 2
    if section == "projects":
        assert added["name"] == "调度引擎"
    ResumeDataStore.clear_data(sid)


def test_cv_editor_direct_preserves_valid_html_without_corruption():
    data = deepcopy(BASE_RESUME)
    editor = CVEditor()
    editor.load_resume(data)

    valid_html = (
        '<ul class="custom-list">'
        "<li><p><strong>高并发治理</strong>：完成订单拆分；推进读写分离；保障大促稳定</p></li>"
        "<li><p>补充链路压测与容量评估</p></li>"
        "</ul>"
    )
    res = asyncio.run(
        editor.edit_resume("workExperience[0].details", "update", valid_html)
    )
    assert res["success"] is True
    assert data["workExperience"][0]["details"] == valid_html

    plain_res = asyncio.run(
        editor.edit_resume("projects[0].description", "update", "- 独立完成协议层\n- 覆盖百个单测")
    )
    assert plain_res["success"] is True
    assert data["projects"][0]["description"] == (
        '<ul class="custom-list">'
        "<li><p>独立完成协议层</p></li>"
        "<li><p>覆盖百个单测</p></li>"
        "</ul>"
    )
