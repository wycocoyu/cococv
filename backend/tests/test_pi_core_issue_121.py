import asyncio
import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import UUID

import pytest

from backend.agent.agent.shared_state import AgentSharedState
from backend.agent.tool.generate_resume_tool import GenerateResumeTool
from backend.agent.tool.resume_data_store import ResumeDataStore


ITEM_SECTIONS = ("education", "workExperience", "experience", "projects", "openSource", "awards")
RICH_ITEM_FIELDS = {
    "workExperience": "details",
    "experience": "details",
    "projects": "description",
    "openSource": "description",
}


@pytest.fixture(autouse=True)
def isolated_store(monkeypatch):
    for name in (
        "_data_by_session", "_shared_state_by_session", "_meta_by_session",
        "_jd_by_session", "_progress_by_session",
    ):
        monkeypatch.setattr(ResumeDataStore, name, {})
    monkeypatch.setattr(ResumeDataStore, "_data", None)
    persist = Mock(side_effect=AssertionError("Generation must not persist to the database"))
    monkeypatch.setattr(ResumeDataStore, "persist_data", persist)
    yield
    persist.assert_not_called()


def fake_llm(resume):
    return SimpleNamespace(ask=AsyncMock(return_value=json.dumps(resume, ensure_ascii=False)))


def generate(resume, **kwargs):
    result = asyncio.run(GenerateResumeTool(llm=fake_llm(resume), **kwargs).execute("后端工程师"))
    assert result.error is None
    return result


def test_prompt_has_full_time_experience_and_self_evaluation_without_invented_facts():
    llm = fake_llm({})
    result = asyncio.run(GenerateResumeTool(llm=llm).execute("后端工程师", "只提供姓名"))
    assert result.error is None
    llm.ask.assert_awaited_once()
    prompt = llm.ask.call_args.kwargs["messages"][0].content
    schema = json.loads(prompt[prompt.index("{"):])
    assert schema["workExperience"] == schema["experience"] == [{
        "id": "", "company": "", "position": "", "date": "", "details": "",
    }]
    assert schema["selfEvaluation"] == ""
    assert "严禁编造或脑补" in prompt
    assert '字符串留 ""，数组留 []' in prompt
    assert '不要根据目标岗位去"推测/补全"' in prompt
    assert "用户背景：只提供姓名" in prompt


def test_all_item_sections_receive_ids_and_keep_existing_ids_and_result_contract():
    raw = {
        section: [{}, {"id": ""}, {"id": f"keep-{section}"}]
        for section in ITEM_SECTIONS
    }
    result = generate(raw)
    resume = result.structured_data["resume"]
    new_ids = []
    for section in ITEM_SECTIONS:
        for item in resume[section][:2]:
            assert str(UUID(item["id"])) == item["id"]
            new_ids.append(item["id"])
        assert resume[section][2]["id"] == f"keep-{section}"
    assert len(set(new_ids)) == len(new_ids)
    assert result.structured_data == {
        "type": "resume_generated",
        "resume": resume,
        "summary": "已生成面向「后端工程师」的简历",
    }
    assert json.loads(result.system) == result.structured_data
    assert result.output.startswith(result.structured_data["summary"])


@pytest.mark.parametrize("source", ["markdown", "paragraph", "normalized"])
def test_all_six_richtext_paths_normalize_and_existing_html_is_preserved(source):
    paragraph = "<p>负责<strong>接口开发</strong></p>"
    bullets = f'<ul class="custom-list"><li>{paragraph}</li></ul>'
    raw_value = "负责**接口开发**" if source == "markdown" else paragraph
    bullet_value = bullets if source == "normalized" else raw_value
    raw = {
        section: [{field: bullet_value}]
        for section, field in RICH_ITEM_FIELDS.items()
    }
    raw.update({
        "skillContent": bullet_value,
        "selfEvaluation": raw_value,
        "basic": {"name": "原名", "title": "原岗位"},
        "education": [{"description": "用户提供的教育信息"}],
    })
    resume = generate(raw).structured_data["resume"]
    for section, field in RICH_ITEM_FIELDS.items():
        assert resume[section][0][field] == bullets
    assert resume["skillContent"] == bullets
    assert resume["selfEvaluation"] == paragraph
    assert resume["basic"] == raw["basic"]
    assert resume["education"][0]["description"] == raw["education"][0]["description"]


@pytest.mark.parametrize("value", ["", " \n", None, "<p></p>"])
def test_empty_richtext_stays_empty_and_missing_fields_stay_absent(value):
    raw = {
        section: [{field: value}, {}]
        for section, field in RICH_ITEM_FIELDS.items()
    }
    raw.update({"skillContent": value, "selfEvaluation": value})
    resume = generate(raw).structured_data["resume"]
    for section, field in RICH_ITEM_FIELDS.items():
        assert resume[section][0][field] == value
        assert field not in resume[section][1]
    assert resume["skillContent"] == value
    assert resume["selfEvaluation"] == value
    assert generate({}).structured_data["resume"] == {}


def test_fresh_session_writes_normalized_resume_to_store_and_shared_state_immediately():
    state = AgentSharedState(session_id="fresh")
    ResumeDataStore.set_shared_state("fresh", state)
    result = generate({"skillContent": "Python"}, session_id="fresh")
    resume = result.structured_data["resume"]
    assert ResumeDataStore.get_data("fresh") == resume
    assert ResumeDataStore._data_by_session["fresh"] == resume
    assert state.get("resume_data") == resume
    assert resume["skillContent"] == '<ul class="custom-list"><li><p>Python</p></li></ul>'
    assert not any(key in resume for key in ("resume_id", "user_id", "_meta"))
    assert ResumeDataStore.get_data() is None


@pytest.mark.parametrize("metadata", [
    {"resume_id": "resume-121", "user_id": "user-121", "_meta": {"origin": "editor"}},
    {"resume_id": "", "user_id": None, "_meta": {}},
])
def test_repeated_generation_preserves_existing_metadata_including_falsey_values(metadata):
    state = AgentSharedState(session_id="repeat")
    ResumeDataStore.set_data({"resume_id": "stale-cache"}, session_id="repeat")
    ResumeDataStore.set_shared_state("repeat", state)
    original = {**metadata, "basic": {"name": "旧姓名"}}
    state.set("resume_data", deepcopy(original))
    ResumeDataStore.set_data({"basic": {"name": "其他会话"}}, session_id="other")
    global_data = {"basic": {"name": "全局数据"}}
    ResumeDataStore.set_data(global_data)
    for name in ("第一次生成", "第二次生成"):
        result = generate({
            "resume_id": "llm-resume", "user_id": "llm-user", "_meta": {"origin": "llm"},
            "basic": {"name": name}, "workExperience": [{"details": "接口开发"}],
        }, session_id="repeat")
        resume = result.structured_data["resume"]
        assert {key: resume[key] for key in metadata} == metadata
        assert resume["basic"]["name"] == name
        assert ResumeDataStore.get_data("repeat") == resume
        assert ResumeDataStore._data_by_session["repeat"] == resume
        assert state.get("resume_data") == resume
        assert json.loads(result.system)["resume"] == resume
    assert original == {**metadata, "basic": {"name": "旧姓名"}}
    assert ResumeDataStore.get_data("other") == {"basic": {"name": "其他会话"}}
    assert ResumeDataStore.get_data() is global_data


@pytest.mark.parametrize("session_id", [None, ""])
def test_no_session_never_reads_or_mutates_global_or_session_store(monkeypatch, session_id):
    global_data = {"resume_id": "global", "basic": {"name": "全局数据"}}
    other_data = {"basic": {"name": "其他会话"}}
    ResumeDataStore.set_data(global_data)
    ResumeDataStore.set_data(other_data, session_id="other")
    get_data = Mock(wraps=ResumeDataStore.get_data)
    set_data = Mock(wraps=ResumeDataStore.set_data)
    monkeypatch.setattr(ResumeDataStore, "get_data", get_data)
    monkeypatch.setattr(ResumeDataStore, "set_data", set_data)
    result = generate({"basic": {"name": "新生成"}}, session_id=session_id)
    assert result.structured_data["resume"] == {"basic": {"name": "新生成"}}
    get_data.assert_not_called()
    set_data.assert_not_called()
    assert ResumeDataStore._data is global_data
    assert ResumeDataStore._data_by_session == {"other": other_data}


@pytest.mark.parametrize("populated", [False, True])
def test_readiness_summary_ignores_blank_basic_placeholder_ids_and_empty_html(populated):
    raw = {
        "basic": {"name": "", "title": " \t", "email": ""},
        "education": [{"id": "", "school": ""}],
        "workExperience": [{"id": "", "company": "", "details": ""}],
        "experience": [{"id": "kept", "company": "", "details": "<p><br></p>"}],
        "projects": [{"name": "", "description": ""}],
        "openSource": [{}],
        "skillContent": " \n",
        "selfEvaluation": "<p>&nbsp;</p>",
        "awards": [{"id": "", "name": ""}],
    }
    if populated:
        raw["basic"]["email"] = "candidate@example.com"
        raw["workExperience"][0]["company"] = "用户提供的公司"
        raw["projects"][0]["name"] = "用户提供的项目"
    result = generate(raw)
    if populated:
        existing = "基本信息、工作经历、项目经历"
        empty = "教育背景、实习经历、开源经历、专业技能、自我评价、荣誉奖项"
    else:
        existing = "无"
        empty = "基本信息、教育背景、工作经历、实习经历、项目经历、开源经历、专业技能、自我评价、荣誉奖项"
    assert result.output.splitlines()[1:] == [f"已有内容：{existing}", f"空白板块：{empty}"]
