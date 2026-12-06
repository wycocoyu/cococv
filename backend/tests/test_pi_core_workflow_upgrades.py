import asyncio
import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from backend.agent.agent.prompt_builder import PromptBuilder
from backend.agent.agent.shared_state import AgentSharedState
from backend.agent.llm import LLM
from backend.agent.memory import Intent
from backend.agent.pi_core.context import CompactionPolicy, compact_context
from backend.agent.pi_core.resume_agent import ResumeAgentRuntime
from backend.agent.pi_core.types import AgentMessage, ToolCall
from backend.agent.tool.cv_editor_agent_tool import CVEditorAgentTool
from backend.agent.tool.generate_resume_tool import GenerateResumeTool
from backend.agent.tool.resume_data_store import ResumeDataStore
from backend.agent.utils.optimize_progress import build_creation_progress


SECTIONS = (
    "basic", "education", "workExperience", "experience", "projects", "openSource",
    "skillContent", "selfEvaluation", "awards",
)


@pytest.fixture(autouse=True)
def isolated_store(monkeypatch):
    for name in (
        "_data_by_session", "_shared_state_by_session", "_meta_by_session",
        "_jd_by_session", "_progress_by_session",
    ):
        monkeypatch.setattr(ResumeDataStore, name, {})
    monkeypatch.setattr(ResumeDataStore, "_data", None)
    monkeypatch.setattr(
        ResumeDataStore, "persist_data", Mock(side_effect=AssertionError("No database access")),
    )


def generate_draft(session_id, resume, target_role="后端工程师", **kwargs):
    llm = SimpleNamespace(ask=AsyncMock(return_value=json.dumps(resume)))
    result = asyncio.run(GenerateResumeTool(session_id=session_id, llm=llm, **kwargs).execute(target_role))
    assert result.error is None
    return result


def creation_prompt(session_id):
    return asyncio.run(PromptBuilder(session_id, "full").generate(
        "继续", Intent.UNKNOWN, resume_loaded=bool(ResumeDataStore.get_data(session_id)),
        current_resume_path=None, recent_messages=[],
    ))[0]


def test_creation_progress_ignores_placeholders_and_is_deterministic():
    empty = {
        "basic": {"name": " ", "title": ""},
        **{key: [{"id": "placeholder", "description": "<p>&nbsp;<br></p>"}]
           for key in ("education", "workExperience", "experience", "projects", "openSource", "awards")},
        "skillContent": "<ul><li></li></ul>", "selfEvaluation": "\n ",
    }
    original = deepcopy(empty)
    assert build_creation_progress(empty, "后端工程师") == {
        "phase": "intake", "target_role": "后端工程师", "populated_sections": [],
        "missing_sections": list(SECTIONS), "draft_ready": False,
    }
    assert empty == original
    assert build_creation_progress({})["target_role"] == ""


@pytest.mark.parametrize("section", SECTIONS)
def test_creation_progress_tracks_each_section_without_requiring_optional_sections(section):
    progress = build_creation_progress({section: "用户提供的内容"})
    assert progress["populated_sections"] == [section]
    assert progress["missing_sections"] == [key for key in SECTIONS if key != section]
    assert progress["draft_ready"] is True
    assert progress["phase"] == "draft_generated"


def test_creation_progress_transitions_generation_edit_snapshot_and_prompt():
    state = AgentSharedState("creation", initial={"creation_progress": build_creation_progress({})})
    ResumeDataStore.set_shared_state("creation", state)
    assert "phase=intake" in creation_prompt("creation")
    assert "target_role=" not in creation_prompt("creation")
    target_role = "后端工程师\n" + "用户提供的岗位要求" * 12
    generate_draft("creation", {"basic": {"name": "Ada"}, "projects": [], "education": []}, target_role)
    generated = deepcopy(state.get("creation_progress"))
    assert generated == {
        "phase": "draft_generated", "target_role": target_role[:80],
        "populated_sections": ["basic"],
        "missing_sections": [key for key in SECTIONS if key != "basic"], "draft_ready": True,
    }
    editor = CVEditorAgentTool(session_id="creation", shared_state=state)
    result = asyncio.run(editor.execute("projects", "add", {"name": "Cache", "description": "5000 QPS"}))
    assert result.error is None and result.structured_data["type"] == "resume_patch"
    progress = state.get("creation_progress")
    assert progress["phase"] == "iterating"
    assert progress["target_role"] == target_role[:80]
    assert progress["populated_sections"] == ["basic", "projects"]
    assert "projects" not in progress["missing_sections"]
    assert generated["populated_sections"] == ["basic"]

    state.set("resume_guidance_assessment", {"score": 82})
    state.set("diagnosis_apply_pending", {"mode": "all"})
    state.set("ephemeral", "do not persist")
    snapshot = ResumeDataStore.snapshot("creation")
    assert snapshot["shared_state"]["creation_progress"] == progress
    assert "ephemeral" not in snapshot["shared_state"]
    ResumeDataStore.restore_snapshot("restored", json.loads(json.dumps(snapshot)))
    restored = ResumeDataStore._shared_state_by_session["restored"]
    assert restored.get("creation_progress") == progress
    assert restored.get("resume_guidance_assessment") == {"score": 82}
    assert restored.get("diagnosis_apply_pending") == {"mode": "all"}
    assert ResumeDataStore.get_data("restored") == ResumeDataStore.get_data("creation")
    block = creation_prompt("restored").split("## 当前建档进度\n")[1].split("\n\n")[0]
    assert len(block.splitlines()) == 1
    assert "phase=iterating" in block
    assert "target_role=" + " ".join(target_role[:80].split()) in block
    assert "populated_sections=basic, projects" in block
    assert "missing_sections=education, workExperience, experience, openSource" in block
    assert "## 当前建档进度" not in creation_prompt("unrelated")

    snapshot["shared_state"]["creation_progress"]["populated_sections"].append("awards")
    assert restored.get("creation_progress") == progress
    assert "awards" not in progress["populated_sections"]
    result = asyncio.run(CVEditorAgentTool(session_id="restored").execute("projects[0]", "delete"))
    assert result.error is None
    assert restored.get("creation_progress")["populated_sections"] == ["basic"]
    assert "projects" in restored.get("creation_progress")["missing_sections"]
    assert state.get("creation_progress")["populated_sections"] == ["basic", "projects"]


def test_creation_progress_only_snapshot_and_tool_state_binding():
    state = AgentSharedState("source", initial={"creation_progress": build_creation_progress({})})
    ResumeDataStore.set_shared_state("source", state)
    snapshot = ResumeDataStore.snapshot("source")
    assert snapshot is not None and snapshot["resume_data"] is None
    ResumeDataStore.restore_snapshot("target", snapshot)
    assert ResumeDataStore._shared_state_by_session["target"].get("creation_progress") == state.get("creation_progress")
    generate_draft("source", {"basic": {"name": "Ada"}})
    assert ResumeDataStore._shared_state_by_session["source"] is state
    generate_draft("standalone", {}, target_role="工程师")
    assert ResumeDataStore.snapshot("standalone")["shared_state"]["creation_progress"] == {
        "phase": "draft_generated", "target_role": "工程师", "populated_sections": [],
        "missing_sections": list(SECTIONS), "draft_ready": False,
    }
    unbound = AgentSharedState("tool-only")
    generate_draft("tool-only", {"basic": {"name": "Ada"}}, shared_state=unbound)
    assert ResumeDataStore._shared_state_by_session["tool-only"] is unbound


def test_failed_or_noop_edits_and_generation_do_not_advance_creation_progress():
    generate_draft("creation", {"basic": {"name": "Ada"}})
    state = ResumeDataStore._shared_state_by_session["creation"]
    before = deepcopy(state.get("creation_progress"))
    editor = CVEditorAgentTool(session_id="creation", shared_state=state)
    noop = asyncio.run(editor.execute("basic.name", "update", "Ada"))
    assert noop.error is None and noop.structured_data is None
    failed = asyncio.run(editor.execute("basic.name", "invalid", "Other"))
    assert failed.error
    generator = GenerateResumeTool(session_id="creation", llm=SimpleNamespace(ask=AsyncMock(return_value="invalid JSON")))
    assert asyncio.run(generator.execute("new role")).error
    assert state.get("creation_progress") == before
    ordinary = AgentSharedState("ordinary")
    ResumeDataStore.set_shared_state("ordinary", ordinary)
    ResumeDataStore.set_data({"basic": {"name": "Original"}}, "ordinary")
    result = asyncio.run(CVEditorAgentTool(session_id="ordinary").execute("basic.name", "update", "Changed"))
    assert result.error is None
    assert not ordinary.has("creation_progress")
    generate_draft(None, {"basic": {"name": "No session"}})
    assert set(ResumeDataStore._shared_state_by_session) == {"creation", "ordinary"}
    assert ResumeDataStore.get_data() is None


def test_model_prompt_refreshes_when_only_creation_progress_changes(monkeypatch):
    llm = object.__new__(LLM)
    monkeypatch.setattr(LLM, "create_isolated", lambda **kwargs: llm)
    runtime = ResumeAgentRuntime(session_id="refresh-creation", llm=llm)
    domain = runtime.domain_agent
    resume = {"basic": {"name": "Ada"}}
    generate_draft(domain.session_id, resume, "Backend Engineer")
    asyncio.run(runtime.prepare_turn("继续"))
    assert "target_role=Backend Engineer" in runtime.get_system_prompt()
    generate_draft(domain.session_id, resume, "Platform Engineer")
    asyncio.run(runtime.prepare_model_request([]))
    assert "target_role=Platform Engineer" in runtime.get_system_prompt()
    assert "target_role=Backend Engineer" not in runtime.get_system_prompt()


def context_size(messages):
    return sum(
        len(message.content) + 16
        + sum(len(call.name) + len(str(call.arguments)) for call in message.tool_calls)
        for message in messages
    )


def test_compaction_preserves_late_user_facts_tool_outcome_and_pairing():
    call = ToolCall("edit-creation", "cv_editor_agent", {"path": "projects[0].description"})
    history = [
        AgentMessage(role="system", content="Preserve supplied facts."),
        AgentMessage(
            role="user",
            content="Background discussion. " * 30
            + "\n目标岗位：后端工程师\n- 缓存改造\n吞吐达到 5000 QPS，延迟降低 30%。",
        ),
        AgentMessage(
            role="assistant",
            content="I will update the project evidence. " + "Detailed reasoning. " * 50,
            tool_calls=(call,),
        ),
        AgentMessage(
            role="tool", name=call.name, tool_call_id=call.id,
            content="Successfully updated: projects[0].description\n" + "Result detail " * 100,
            structured_content={"type": "resume_patch", "paths": ["projects[0].description"]},
            supersede_key="resume_edit:projects[0].description",
        ),
        AgentMessage(role="user", content="Keep my education unchanged."),
    ]
    original = deepcopy(history)
    policy = CompactionPolicy(max_chars=720, keep_recent_messages=1)
    compacted = compact_context(history, policy)

    assert context_size(compacted) <= policy.max_chars < context_size(history)
    assert len(compacted) == len(history)
    assert compacted[0] is history[0]
    assert compacted[-1] is history[-1]
    assert history == original
    for before, after in zip(history, compacted):
        if after.metadata.get("compacted"):
            assert len(after.content) < len(before.content)
    for fact in ("5000 QPS", "30%", "后端工程师", "缓存改造"):
        assert fact in compacted[1].content
    assert compacted[1].content.startswith("[Compacted user context] " + history[1].content[:160])
    assert len(compacted[1].content) <= 260
    assert compacted[2].content.startswith("[Compacted assistant] I will update")
    assert len(compacted[2].content) <= 140
    assert compacted[3].content.startswith("[Compacted tool:cv_editor_agent]")
    assert "projects[0].description" in compacted[3].content
    assert len(compacted[3].content) <= 160
    assert compacted[2].tool_calls == (call,)
    assert compacted[3].tool_call_id == call.id
    assert compacted[3].name == call.name
    assert compacted[3].structured_content == history[3].structured_content
    assert compacted[3].supersede_key == history[3].supersede_key
    assert compact_context(compacted, policy) == compacted


@pytest.mark.parametrize("cue", ["Target role: Backend Engineer", "JD: Platform Engineer"])
def test_compaction_keeps_english_role_cues_after_long_user_introduction(cue):
    message = AgentMessage(
        role="user", content="Earlier context. " * 40 + f"\n{cue}\nHandled 5000 QPS with 30% lower latency."
    )
    compacted = compact_context([message], CompactionPolicy(max_chars=280, keep_recent_messages=0))
    assert cue in compacted[0].content
    assert "5000 QPS" in compacted[0].content
    assert "30%" in compacted[0].content
    assert context_size(compacted) <= 280


@pytest.mark.parametrize("structured,text,fact", [
    ({"type": "resume_patch", "paths": ["workExperience[0].details"], "summary": "Updated work"},
     "Saved.\n" + "verbose detail " * 80, "workExperience[0].details"),
    ({"summary": {"overall_score": 82}}, "Diagnosis complete.\n" + "analysis " * 100, "82"),
    (None, "Diagnosis complete.\n" + json.dumps({"scores": {"overall_score": 82}, "details": "x" * 1000}), "82"),
    (None, "Generated resume\n已有内容：basic、education、projects\n" + "detail " * 100, "education"),
    (None, json.dumps({"details": "x" * 1000, "path": "basic.title", "message": "Saved"}), "basic.title"),
])
def test_compacted_tools_keep_structured_or_text_outcomes(structured, text, fact):
    message = AgentMessage(
        role="tool", name="resume_tool", tool_call_id="outcome", content=text,
        structured_content=structured,
    )
    compacted = compact_context([message], CompactionPolicy(max_chars=180, keep_recent_messages=0))[0]
    assert compacted.content.startswith("[Compacted tool:resume_tool]")
    assert fact in compacted.content
    assert len(compacted.content) <= 160
    assert compacted.tool_call_id == "outcome"
    assert compacted.name == "resume_tool"


def test_compacted_assistant_skips_blank_lines_and_headings():
    message = AgentMessage(
        role="assistant",
        content="\n\n## Plan\n\nUpdate the backend project evidence.\n" + "Details " * 100,
    )
    result = compact_context([message], CompactionPolicy(max_chars=156, keep_recent_messages=0))
    assert result[0].content == "[Compacted assistant] Update the backend project evidence."
    assert context_size(result) <= 156


@pytest.mark.parametrize("max_chars,keep_recent", [(0, 0), (10_000, 0), (1, 3)])
def test_compaction_leaves_disabled_under_budget_or_protected_history_alone(max_chars, keep_recent):
    history = [
        AgentMessage(role="user", content="User facts " * 50),
        AgentMessage(role="assistant", content="An action summary. " * 50),
        AgentMessage(role="tool", name="reader", content="Read output " * 50),
    ]
    assert compact_context(history, CompactionPolicy(max_chars, keep_recent)) == history


def test_compaction_never_expands_short_messages_even_with_impossible_budget():
    history = [
        AgentMessage(role="system", content="Fixed system instructions"),
        AgentMessage(role="user", content="Hi"),
        AgentMessage(role="assistant", content="OK"),
        AgentMessage(role="tool", name="reader", tool_call_id="short", content="Done"),
    ]
    compacted = compact_context(history, CompactionPolicy(max_chars=1, keep_recent_messages=0))
    assert compacted == history
    assert all(current is original for current, original in zip(compacted, history))
