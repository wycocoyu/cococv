"""Guardrails for the universal harness base: shared core -> per-harness artifacts."""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

from backend.cli.schema import FIELD_CONVENTIONS, ResumeDataModel
from backend.skillkit import (
    compare_tree,
    company_logo_keys,
    load_adapters,
    load_descriptions,
    render_harness,
    render_schema_markdown,
    render_universal_skill,
    templates_root,
)
from backend.skillkit.adapters import AdapterError, load_adapter
from backend.skillkit.install import (
    install as install_skill,
    resolve_target,
    status_entries,
    uninstall as uninstall_skill,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
COMMITTED_SKILL = REPO_ROOT / "skills" / "resume-agent"


def _adapters():
    return load_adapters(templates_root())


def _frontmatter(text: str) -> dict[str, str]:
    match = re.match(r"^---\n(.*?)\n---\n", text, re.DOTALL)
    assert match is not None, "generated SKILL.md is missing YAML frontmatter"
    body = match.group(1)
    parsed: dict[str, str] = {}
    for line in body.splitlines():
        if not line or line.startswith(" "):
            continue
        key, _, value = line.partition(":")
        parsed[key.strip()] = value.strip().strip('"')
    return parsed


def test_schema_markdown_is_generated_from_live_contract() -> None:
    rendered = render_schema_markdown(templates_root())

    for field in FIELD_CONVENTIONS["html_rich_text_fields"]:
        assert field in rendered, f"missing HTML rich-text field: {field}"
    assert "awards[*].description" in rendered
    assert "PLAIN TEXT ONLY" in rendered

    for key in company_logo_keys():
        assert f"`{key}`" in rendered, f"missing company logo key: {key}"

    # Counts are generated, so a field added to the contract cannot leave a stale "8" behind.
    assert f"Exactly {len(FIELD_CONVENTIONS['html_rich_text_fields'])} HTML Rich-Text Fields" in rendered
    assert "<!-- gen:" not in rendered


def test_schema_markdown_documents_every_top_level_field() -> None:
    rendered = render_schema_markdown(templates_root())
    for name in ResumeDataModel.model_fields:
        assert f"| `{name}` |" in rendered, f"top-level field not documented: {name}"


def test_every_harness_renders_a_discoverable_skill() -> None:
    adapters = _adapters()
    assert set(adapters) >= {"codex", "claude", "workbuddy", "pi"}
    descriptions = load_descriptions(templates_root())

    for adapter in adapters.values():
        files = render_harness(adapter)
        assert "SKILL.md" in files
        assert "references/schema.md" in files
        assert "references/diagnosis-and-rewrite.md" in files
        assert "scripts/resume_diagnosis.py" in files
        skill = files["SKILL.md"]
        assert skill.startswith("---\n")
        assert "{{" not in skill, f"{adapter.id}: unresolved placeholder in generated skill"
        assert "[references/schema.md](references/schema.md)" in skill
        assert "[references/diagnosis-and-rewrite.md](references/diagnosis-and-rewrite.md)" in skill
        assert adapter.invoke_syntax in skill
        meta = _frontmatter(skill)
        assert meta["name"] == descriptions["name"]
        # The description must satisfy the adapter's own declared limits.
        low = adapter.constraints.get("description_min")
        high = adapter.constraints.get("description_max")
        if low is not None:
            assert len(meta["description"]) >= low
        if high is not None:
            assert len(meta["description"]) <= high


def test_core_body_is_harness_neutral() -> None:
    body = (templates_root() / "core" / "body.md").read_text(encoding="utf-8")
    for harness_name in ("Codex", "Claude", "WorkBuddy"):
        assert harness_name not in body, (
            f"core/body.md leaked harness-specific wording ({harness_name}); "
            "use the {{harness_display}} placeholder instead."
        )
    assert not re.search(r"\bpi\b", body), "core/body.md leaked harness-specific wording (pi)"


def test_codex_skill_matches_adapter_constraints() -> None:
    adapter = _adapters()["codex"]
    files = render_harness(adapter)
    skill = files["SKILL.md"]
    meta = _frontmatter(skill)
    assert 20 <= len(meta["description"]) <= 1024
    short = re.search(r"short-description: \"(.*)\"", skill)
    assert short is not None
    assert 25 <= len(short.group(1)) <= 64
    assert "$resume-agent" in skill
    assert files["agents/openai.yaml"].strip()


def test_pi_adapter_matches_pi_dev_docs() -> None:
    """pi.dev/docs/latest/skills: skills are invoked as /skill:<name>; user skills
    live under the agent directory (~/.pi/agent/skills) and pi also discovers
    the Agent Skills location ~/.agents/skills (project: .agents/skills)."""
    adapter = _adapters()["pi"]
    assert adapter.invoke_syntax == "/skill:resume-agent"
    assert adapter.user_paths == ("~/.pi/agent/skills", "~/.agents/skills")
    assert adapter.project_paths == (".pi/skills", ".agents/skills")
    meta = _frontmatter(render_harness(adapter)["SKILL.md"])
    assert meta["name"] == "resume-agent"
    assert len(meta["description"]) <= 1024


def test_workbuddy_adapter_uses_codebuddy_discovery_paths() -> None:
    """WorkBuddy (CodeBuddy family): user-level skills in ~/.codebuddy/skills,
    project-level in .codebuddy/skills - each a directory with a SKILL.md."""
    adapter = _adapters()["workbuddy"]
    assert adapter.user_paths == ("~/.codebuddy/skills",)
    assert adapter.project_paths == (".codebuddy/skills",)
    # With a confirmed discovery path, install must no longer require --path.
    target = resolve_target(adapter, scope="user", override=None)
    assert target == Path("~/.codebuddy/skills").expanduser() / "resume-agent"


def test_claude_frontmatter_declares_allowed_tools() -> None:
    """Claude Code skills are description-driven (no slash command), so the
    generated skill must not advertise one and must declare allowed-tools."""
    adapter = _adapters()["claude"]
    skill = render_harness(adapter)["SKILL.md"]
    assert "allowed-tools:" in skill
    assert "Bash(resume-agent:*)" in skill
    assert "/resume-agent" not in skill


def test_generated_frontmatter_is_agent_skills_compliant() -> None:
    """Every harness ships the portable Agent Skills shape: lowercase hyphenated
    name (<= 64 chars) and a routing description (<= 1024 chars)."""
    for adapter in _adapters().values():
        meta = _frontmatter(render_harness(adapter)["SKILL.md"])
        name = meta["name"]
        assert re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name), f"{adapter.id}: invalid name {name}"
        assert len(name) <= 64
        assert len(meta["description"]) <= 1024


def test_every_harness_skill_documents_pdf_pipeline() -> None:
    """The shared body must carry the full PDF chain for every harness:
    skeleton init, validate before render, then a local XeLaTeX render."""
    for adapter in _adapters().values():
        skill = render_harness(adapter)["SKILL.md"]
        assert "resume-agent init" in skill, f"{adapter.id}: init step missing"
        assert "resume-agent validate" in skill, f"{adapter.id}: validate step missing"
        assert "resume-agent render" in skill, f"{adapter.id}: render step missing"
        assert "-o resume.pdf" in skill, f"{adapter.id}: PDF output missing"
        assert "references/schema.md" in skill, f"{adapter.id}: schema reference missing"


def test_committed_skill_tree_is_in_sync_with_templates() -> None:
    """The committed skills/ tree must be exactly the universal generator output."""
    diff = compare_tree(render_universal_skill(), COMMITTED_SKILL)
    assert not diff["missing"], f"missing generated files: {diff['missing']}"
    assert not diff["stale"], (
        f"stale generated files: {diff['stale']}. Run `resume-agent skill build "
        "--harness universal --out skills --layout flat` and commit."
    )
    assert not diff["extra"], f"unexpected files under skills/: {diff['extra']}"


def test_committed_skill_md_is_harness_neutral() -> None:
    skill_md = (COMMITTED_SKILL / "SKILL.md").read_text(encoding="utf-8")
    for leaked in ("Codex", "$resume-agent", "Claude", "WorkBuddy", "用你本地 Codex 的额度"):
        assert leaked not in skill_md, f"committed skills/resume-agent/SKILL.md leaked {leaked!r}"
    assert "[references/diagnosis-and-rewrite.md](references/diagnosis-and-rewrite.md)" in skill_md
    assert "diagnose resume.json --json" in skill_md
    assert (COMMITTED_SKILL / "references" / "diagnosis-and-rewrite.md").is_file()


def test_no_committed_dot_claude_directory() -> None:
    """Generated artifacts are committed under skills/, never as a dot-directory."""
    assert not (REPO_ROOT / ".claude" / "skills" / "resume-agent").exists()


def test_skillkit_imports_standalone() -> None:
    """`import backend.skillkit` must not depend on the CLI package being imported first."""
    code = "import backend.skillkit as s; print(s.templates_root().name)"
    res = subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stderr
    assert res.stdout.strip() == "skill_templates"


def test_adapter_rejects_unknown_keys(tmp_path: Path) -> None:
    harness_dir = tmp_path / "harnesses" / "broken"
    harness_dir.mkdir(parents=True)
    (harness_dir / "meta.toml").write_text(
        "\n".join(
            [
                "schema_version = 1",
                'id = "broken"',
                '[frontmatter]',
                'name = "resume-agent"',
                "unsupported_key = true",
            ]
        ),
        encoding="utf-8",
    )
    with pytest.raises(AdapterError):
        load_adapter(harness_dir / "meta.toml")


def test_build_check_detects_drift(tmp_path: Path) -> None:
    adapter = _adapters()["codex"]
    files = render_harness(adapter)
    target = tmp_path / "codex" / "resume-agent"
    for rel, text in files.items():
        path = target / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode("utf-8"))

    assert compare_tree(files, target) == {"missing": [], "stale": [], "extra": []}

    (target / "SKILL.md").write_text("hand edited\n", encoding="utf-8")
    assert compare_tree(files, target)["stale"] == ["SKILL.md"]


def test_install_status_uninstall_roundtrip(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RESUME_AGENT_STATE_DIR", str(tmp_path / "state"))
    adapter = _adapters()["claude"]
    target = tmp_path / "claude-skills" / "resume-agent"

    plan = install_skill(
        adapter,
        scope="user",
        target_override=str(target),
        dry_run=True,
    )
    assert plan["dry_run"] is True
    assert not target.exists()

    result = install_skill(adapter, scope="user", target_override=str(target))
    assert result["ok"] is True
    assert (target / "SKILL.md").is_file()

    entries = status_entries()
    assert len(entries) == 1
    assert entries[0]["state"] == "ok"

    # A user edit must be detected and preserved on uninstall.
    edited = target / "SKILL.md"
    original = edited.read_bytes()
    edited.write_bytes(original + b"\nlocal note\n")
    assert status_entries()[0]["state"] == "modified"

    removed = uninstall_skill("claude", target_override=str(target))
    assert str(edited) in removed["kept"]
    assert edited.is_file()

    edited.write_bytes(original)
    uninstall_skill("claude", target_override=str(target))
    assert not edited.exists()
    assert status_entries() == []


def test_install_refuses_foreign_directory_without_force(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("RESUME_AGENT_STATE_DIR", str(tmp_path / "state"))
    adapter = _adapters()["claude"]
    target = tmp_path / "existing" / "resume-agent"
    target.mkdir(parents=True)
    (target / "SKILL.md").write_text("mine\n", encoding="utf-8")

    with pytest.raises(Exception):
        install_skill(adapter, scope="user", target_override=str(target))

    install_skill(adapter, scope="user", target_override=str(target), force=True)
    assert "resume-agent" in (target / "SKILL.md").read_text(encoding="utf-8")


def test_manifest_is_plain_json(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RESUME_AGENT_STATE_DIR", str(tmp_path / "state"))
    adapter = _adapters()["codex"]
    install_skill(adapter, scope="user", target_override=str(tmp_path / "skills" / "resume-agent"))
    payload = json.loads((tmp_path / "state" / "state.json").read_text(encoding="utf-8"))
    assert payload["version"] == 1
    assert payload["installs"][0]["harness"] == "codex"
    assert payload["installs"][0]["files"], "manifest must record per-file hashes"


def test_claude_allowed_tools_contains_dual_aliases() -> None:
    adapter = _adapters()["claude"]
    skill = render_harness(adapter)["SKILL.md"]
    assert "Bash(cococv:*)" in skill
    assert "Bash(resume-agent:*)" in skill


def test_skill_body_contains_template_matrix_and_gap_guardrails() -> None:
    body = (templates_root() / "core" / "body.md").read_text(encoding="utf-8")
    assert "【待补】" in body
    assert "Page balance and density self-check" in body
    assert "asu-tech" in body
    assert "asu-01" in body
    assert "cococv render" in body
    assert "Headless Chrome CDP" in body
    assert "capabilities.local_latex_pdf" in body
    assert "handoff" in body
    assert "上云" in body
    assert "cococv.cn" in body
    assert "https://cococv.cn/templates" in body
    assert "https://cococv.cn/create-new" in body
    assert "网页模板中心" in body
    assert "27 套" in body
    assert "经典 LaTeX" in body
    assert "HTML 版本" in body
    assert "复制口令" in body
    assert "没有现成简历" in body
    assert "OCR" in body
    assert "极客" not in body
    assert "diagnose resume.json --json" in body
    assert "git -C" in body and "--author=" in body
    assert "references/diagnosis-and-rewrite.md" in body


def test_install_and_uninstall_harness_all(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RESUME_AGENT_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    (tmp_path / "home").mkdir(parents=True)

    from backend.cli import app
    from typer.testing import CliRunner

    runner = CliRunner()

    # 1. Test install --harness all --dry-run
    res_dry = runner.invoke(app, ["skill", "install", "--harness", "all", "--dry-run", "--json"])
    assert res_dry.exit_code == 0
    dry_data = json.loads(res_dry.stdout)
    assert dry_data["ok"] is True
    assert dry_data["harness"] == "all"
    assert len(dry_data["installs"]) == 4
    harness_ids = {item["harness"] for item in dry_data["installs"]}
    assert harness_ids == {"claude", "codex", "pi", "workbuddy"}

    # 2. Test install --harness all disallows --path
    res_bad = runner.invoke(app, ["skill", "install", "--harness", "all", "--path", str(tmp_path / "foo")])
    assert res_bad.exit_code != 0

    # 3. Test install --harness all real execution
    res_install = runner.invoke(app, ["skill", "install", "--harness", "all", "--json"])
    assert res_install.exit_code == 0
    inst_data = json.loads(res_install.stdout)
    assert inst_data["ok"] is True
    assert len(inst_data["installs"]) == 4

    # Verify manifest has 4 installs
    manifest = json.loads((tmp_path / "state" / "state.json").read_text(encoding="utf-8"))
    assert len(manifest["installs"]) == 4

    # 4. Test path --harness all
    res_path = runner.invoke(app, ["skill", "path", "--harness", "all", "--json"])
    assert res_path.exit_code == 0
    path_data = json.loads(res_path.stdout)
    assert path_data["ok"] is True
    assert len(path_data["items"]) == 4

    # 5. Test uninstall --harness all
    res_uninstall = runner.invoke(app, ["skill", "uninstall", "--harness", "all", "--json"])
    assert res_uninstall.exit_code == 0
    uninst_data = json.loads(res_uninstall.stdout)
    assert uninst_data["ok"] is True
    assert len(uninst_data["removed"]) > 0

    # Verify manifest now has 0 installs
    manifest_after = json.loads((tmp_path / "state" / "state.json").read_text(encoding="utf-8"))
    assert len(manifest_after["installs"]) == 0


def test_state_dir_priority_and_fallback(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.skillkit.install import state_dir

    fake_home = tmp_path / "userhome"
    fake_home.mkdir(parents=True)
    monkeypatch.setenv("HOME", str(fake_home))
    monkeypatch.delenv("RESUME_AGENT_STATE_DIR", raising=False)
    monkeypatch.delenv("COCOCV_STATE_DIR", raising=False)

    # When neither exists, defaults to ~/.cococv
    assert state_dir() == fake_home / ".cococv"

    # When legacy ~/.resume-agent exists, falls back to legacy
    legacy_dir = fake_home / ".resume-agent"
    legacy_dir.mkdir()
    assert state_dir() == legacy_dir

    # When ~/.cococv exists, ~/.cococv takes priority over legacy
    cococv_dir = fake_home / ".cococv"
    cococv_dir.mkdir()
    assert state_dir() == cococv_dir

    # Environment variable override takes highest priority
    custom_override = tmp_path / "custom_state"
    monkeypatch.setenv("COCOCV_STATE_DIR", str(custom_override))
    assert state_dir() == custom_override


def _assert_bundled_script_matches_backend(source_rel: Path, script_name: str) -> None:
    expected = (REPO_ROOT / "backend" / source_rel).read_text(encoding="utf-8").replace("\r\n", "\n")
    committed_copy = COMMITTED_SKILL / "scripts" / script_name
    assert committed_copy.is_file()
    assert committed_copy.read_text(encoding="utf-8").replace("\r\n", "\n") == expected
    adapters = _adapters()
    for harness in ("claude", "codex", "pi", "workbuddy"):
        rendered = render_harness(adapters[harness])
        assert rendered[f"scripts/{script_name}"] == expected
        bundled = REPO_ROOT / "dist" / "skills" / harness / "resume-agent" / "scripts" / script_name
        if bundled.is_file():
            assert bundled.read_text(encoding="utf-8").replace("\r\n", "\n") == expected


def test_bundled_html_generator_matches_backend_source() -> None:
    _assert_bundled_script_matches_backend(Path("html_generator.py"), "html_generator.py")


def test_bundled_resume_diagnosis_matches_backend_source() -> None:
    _assert_bundled_script_matches_backend(
        Path("agent") / "application" / "resume_diagnosis.py",
        "resume_diagnosis.py",
    )


def test_bundled_cococv_local_runs_zero_dependency_stdlib_only(tmp_path: Path) -> None:
    """Copy scripts/ out of the repo and run under `python -S` with empty PYTHONPATH."""
    import shutil

    scripts_dst = tmp_path / "standalone_skill" / "scripts"
    shutil.copytree(COMMITTED_SKILL / "scripts", scripts_dst)
    local_script = scripts_dst / "cococv_local.py"
    work_dir = tmp_path / "user_work"
    work_dir.mkdir()

    clean_env = {"PATH": "", "HOME": str(tmp_path)}

    def _run_isolated(args: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, "-S", str(local_script), *args],
            cwd=str(work_dir),
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )

    # 1. env probe
    res_env = _run_isolated(["env", "--json"])
    assert res_env.returncode == 0, res_env.stderr
    env_payload = json.loads(res_env.stdout)
    assert env_payload["ok"] is True
    assert env_payload["capabilities"]["local_html"] is True
    assert env_payload["capabilities"]["local_latex_pdf"] is False
    assert env_payload["recommended_engine"] == "html"
    assert env_payload["recommended_latex_route"] == "remote_handoff"

    # 2. init skeleton
    resume_path = work_dir / "resume.json"
    res_init = _run_isolated(["init", "-o", str(resume_path), "--title", "裸机测试", "--json"])
    assert res_init.returncode == 0, res_init.stderr
    assert resume_path.is_file()

    # Populate candidate name
    data = json.loads(resume_path.read_text(encoding="utf-8"))
    data["basic"]["name"] = "无环境测试者"
    resume_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. validate passes
    res_val = _run_isolated(["validate", str(resume_path), "--json"])
    assert res_val.returncode == 0, res_val.stderr
    assert json.loads(res_val.stdout)["valid"] is True

    # 3b. diagnose runs purely on stdlib and matches build_resume_diagnosis()
    from backend.agent.application.resume_diagnosis import build_resume_diagnosis

    res_diag = _run_isolated(["diagnose", str(resume_path), "--json"])
    assert res_diag.returncode == 0, res_diag.stderr
    diag_payload = json.loads(res_diag.stdout)
    expected_diag = build_resume_diagnosis(data)
    assert diag_payload["ok"] is True
    assert diag_payload["command"] == "diagnose"
    assert diag_payload["type"] == "resume_diagnosis"
    assert diag_payload["summary"] == expected_diag["summary"]
    assert diag_payload["details"] == expected_diag["details"]

    # 4. render self-contained HTML succeeds with PATH="" and -S
    out_html = work_dir / "resume.html"
    res_html = _run_isolated(["render", str(resume_path), "-o", str(out_html), "--template", "asu-tech", "--json"])
    assert res_html.returncode == 0, res_html.stderr
    html_payload = json.loads(res_html.stdout)
    assert html_payload["ok"] is True
    assert html_payload["engine"] == "html"
    assert "无环境测试者" in out_html.read_text(encoding="utf-8")

    # 5. validate rejects HTML inside awards[*].description
    bad_path = work_dir / "bad_awards.json"
    data["awards"] = [{"title": "奖", "date": "2025", "description": "<p>一等奖</p>"}]
    bad_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    res_bad = _run_isolated(["validate", str(bad_path), "--json"])
    assert res_bad.returncode == 1
    bad_payload = json.loads(res_bad.stdout)
    assert bad_payload["valid"] is False
    assert any(err["path"] == "awards[0].description" for err in bad_payload["errors"])

    # 6. LaTeX without xelatex fails loudly with structured fallback_hint
    res_tex = _run_isolated(["render", str(resume_path), "-o", str(work_dir / "out.pdf"), "--engine", "latex", "--json"])
    assert res_tex.returncode == 1
    tex_payload = json.loads(res_tex.stdout)
    assert tex_payload["error"]["code"] == "xelatex_not_found"
    assert "handoff" in tex_payload.get("fallback_hint", "")
    assert "--template asu-tech" in tex_payload.get("fallback_hint", "")


def test_cococv_local_falls_back_when_global_cli_lacks_png_flags(tmp_path: Path) -> None:
    """If an outdated `cococv` on PATH returns usage_error/invalid_argument for --png, fall back cleanly."""
    import shutil

    scripts_dst = tmp_path / "skill" / "scripts"
    shutil.copytree(COMMITTED_SKILL / "scripts", scripts_dst)
    local_script = scripts_dst / "cococv_local.py"

    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    fake_cli = fake_bin / "cococv"
    fake_cli.write_text(
        "#!/bin/sh\n"
        'echo \'{"ok": false, "error": {"code": "usage_error", "message": "No such option: --png"}}\'\n'
        "exit 2\n",
        encoding="utf-8",
    )
    fake_cli.chmod(0o755)

    work_dir = tmp_path / "work"
    work_dir.mkdir()
    resume_path = work_dir / "resume.json"
    subprocess.run(
        [sys.executable, str(local_script), "init", "-o", str(resume_path), "--title", "降级测试"],
        check=True,
        capture_output=True,
    )

    # Run render -o out.html (no --png) and render -o out.html --png via mocked outdated PATH CLI
    # Wait: test render -o out.html --png with a fake Chrome path? Instead verify _delegate_render_if_available directly
    probe_code = (
        f"import argparse, sys; sys.path.insert(0, {str(scripts_dst)!r}); "
        "import cococv_local; "
        "ns = argparse.Namespace(file='r.json', output='out.pdf', template='asu-tech', engine=None, "
        "png=True, dpi=150, no_print_background=False, force=False, font_size=None, section_title_size=None); "
        "print('DELEGATED:', cococv_local._delegate_render_if_available(ns))"
    )
    res = subprocess.run(
        [sys.executable, "-c", probe_code],
        cwd=str(work_dir),
        env={"PATH": str(fake_bin), "HOME": str(tmp_path)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stderr
    assert "DELEGATED: None" in res.stdout


@pytest.mark.skipif(sys.platform != "darwin", reason="macOS Quartz/PDFKit fallback is darwin-only")
def test_cococv_local_macos_quartz_reads_multipage_pdf_without_deps(tmp_path: Path) -> None:
    """When pymupdf/pypdf/pdftotext are unavailable on macOS, read-source still extracts all pages and PNGs."""
    import shutil

    scripts_dst = tmp_path / "skill" / "scripts"
    shutil.copytree(COMMITTED_SKILL / "scripts", scripts_dst)
    local_script = scripts_dst / "cococv_local.py"

    # Build a minimal valid 2-page PDF in pure Python stdlib (no pymupdf/reportlab/Chrome needed)
    def _build_two_page_pdf(out_path: Path) -> None:
        objects: list[bytes] = []
        # 1: Catalog, 2: Pages, 3: Font, 4: Page1, 5: Contents1, 6: Page2, 7: Contents2
        c1 = b"BT /F1 18 Tf 72 720 Td (PageOneMarker Alice) Tj ET"
        c2 = b"BT /F1 18 Tf 72 720 Td (PageTwoMarker Bob) Tj ET"
        objects.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
        objects.append(b"2 0 obj << /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >> endobj\n")
        objects.append(b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n")
        objects.append(
            b"4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >> endobj\n"
        )
        objects.append(f"5 0 obj << /Length {len(c1)} >> stream\n".encode("ascii") + c1 + b"\nendstream endobj\n")
        objects.append(
            b"6 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >> endobj\n"
        )
        objects.append(f"7 0 obj << /Length {len(c2)} >> stream\n".encode("ascii") + c2 + b"\nendstream endobj\n")

        header = b"%PDF-1.4\n"
        offsets = [0]
        body = bytearray(header)
        for obj in objects:
            offsets.append(len(body))
            body.extend(obj)
        xref_pos = len(body)
        xref_lines = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii")]
        for off in offsets[1:]:
            xref_lines.append(f"{off:010d} 00000 n \n".encode("ascii"))
        trailer = f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
        out_path.write_bytes(bytes(body) + b"".join(xref_lines) + trailer)

    pdf_path = tmp_path / "two-page-resume.pdf"
    pages_dir = tmp_path / "pages"
    _build_two_page_pdf(pdf_path)

    probe_code = (
        f"import json, sys; sys.path.insert(0, {str(scripts_dst)!r}); "
        "import cococv_local; "
        "cococv_local._has_module = lambda name: False; "
        "orig_which = cococv_local.shutil.which; "
        "cococv_local.shutil.which = lambda name: None if name in ('pdftotext', 'pdftoppm') else orig_which(name); "
        f"res = cococv_local._extract_pdf_local(cococv_local.Path({str(pdf_path)!r}), cococv_local.Path({str(pages_dir)!r})); "
        "print(json.dumps(res, ensure_ascii=False))"
    )
    proc = subprocess.run(
        [sys.executable, "-c", probe_code],
        env={"PATH": "/usr/bin:/bin", "HOME": str(tmp_path)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    payload = json.loads(proc.stdout)
    assert payload["method"] == "macos-quartz"
    assert payload["page_count"] == 2
    assert "PageOneMarker Alice" in payload["text"]
    assert "PageTwoMarker Bob" in payload["text"]
    assert len(payload["page_images"]) == 2
    for img in payload["page_images"]:
        p = Path(img)
        assert p.is_file()
        assert p.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"


@pytest.mark.parametrize(
    "rel_path",
    [
        "Library/TinyTeX/bin/universal-darwin/xelatex",
        "Library/TinyTeX/bin/x86_64-darwin/xelatex",
        ".local/bin/xelatex",
        "bin/xelatex",
    ],
)
def test_cococv_local_probes_tinytex_and_user_bin_without_path(
    tmp_path: Path, rel_path: str
) -> None:
    """When PATH is empty, env --json must still locate TinyTeX / ~/.local/bin / ~/bin xelatex."""
    import shutil

    scripts_dst = tmp_path / "skill" / "scripts"
    shutil.copytree(COMMITTED_SKILL / "scripts", scripts_dst)
    local_script = scripts_dst / "cococv_local.py"

    fake_home = tmp_path / "fake_home"
    fake_xelatex = fake_home / rel_path
    fake_xelatex.parent.mkdir(parents=True, exist_ok=True)
    fake_xelatex.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    fake_xelatex.chmod(0o755)

    probe_code = (
        f"import json, sys; from pathlib import Path; sys.path.insert(0, {str(scripts_dst)!r}); "
        "import cococv_local; "
        "orig_is_file = Path.is_file; "
        "Path.is_file = lambda self: False if str(self).startswith(('/Library/TeX/', '/usr/local/texlive/')) else orig_is_file(self); "
        "found = cococv_local.find_xelatex_executable(); "
        "print(json.dumps({'found': str(found) if found else None}))"
    )
    res = subprocess.run(
        [sys.executable, "-S", str(local_script), "env", "--json"],
        cwd=str(tmp_path),
        env={"PATH": "", "HOME": str(fake_home)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stderr
    env_payload = json.loads(res.stdout)
    assert env_payload["xelatex"] is not None

    probe_res = subprocess.run(
        [sys.executable, "-S", "-c", probe_code],
        env={"PATH": "", "HOME": str(fake_home)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert probe_res.returncode == 0, probe_res.stderr
    assert json.loads(probe_res.stdout)["found"] == str(fake_xelatex)


@pytest.fixture
def current_local_script(tmp_path: Path) -> Path:
    """Stage source scripts only in pytest's temp dir, without rebuilding the skill tree."""
    import shutil

    scripts = tmp_path / "scripts"
    scripts.mkdir()
    shutil.copyfile(REPO_ROOT / "backend" / "html_generator.py", scripts / "html_generator.py")
    shutil.copyfile(templates_root() / "core" / "scripts" / "cococv_local.py", scripts / "cococv_local.py")
    shutil.copyfile(REPO_ROOT / "backend" / "agent" / "application" / "resume_diagnosis.py", scripts / "resume_diagnosis.py")
    return scripts / "cococv_local.py"


def test_local_typography_stdlib_flags_and_source_immutability(tmp_path: Path, current_local_script: Path) -> None:
    def run(*args: str):
        return subprocess.run(
            [sys.executable, "-S", str(current_local_script), *args],
            cwd=tmp_path, env={"PATH": "", "HOME": str(tmp_path)},
            capture_output=True, text=True, check=False,
        )

    source = tmp_path / "resume.json"
    result = run("init", "-o", str(source), "--json")
    assert result.returncode == 0, result.stderr
    data = json.loads(source.read_text(encoding="utf-8"))
    data["skillContent"] = "Standalone body"
    data["globalSettings"].update({
        "fontSize": 18,
        "builderSettings": {"customBaseFontSizePx": 22, "fontSize": {"base": 5, "headerScale": 5}},
        "sectionStyles": {"skills": {"titleFontSize": 23}},
    })
    source.write_text(json.dumps(data), encoding="utf-8")
    original = source.read_bytes()
    for index, (body, title, expected_body, expected_title) in enumerate([
        ("14", "18.5", "14px", "18.5px"),
        ("14.5px", "13.5pt", "14.5px", "18px"),
        ("10.5pt", "20px", "14px", "20px"),
    ]):
        output = tmp_path / f"resume-{index}.html"
        result = run("render", str(source), "-o", str(output), "--font-size", body, "--section-title-size", title, "--json")
        assert result.returncode == 0, result.stdout + result.stderr
        rendered = output.read_text(encoding="utf-8")
        root = re.search(r":root\s*\{([^}]+)\}", rendered)
        assert root is not None
        variables = dict(re.findall(r"(--[\w-]+):\s*([^;]+);", root.group(1)))
        assert variables["--asu-font-size"] == expected_body
        assert variables["--section-title-size"] == expected_title
        assert 'data-section-id="skills" style="--section-title-size: 23px;"' in rendered
        assert source.read_bytes() == original

    for flag, value in [("--font-size", "0"), ("--section-title-size", "-2pt"),
                        ("--font-size", "nan"), ("--section-title-size", "inf"),
                        ("--font-size", "1e309"), ("--section-title-size", "20em")]:
        output = tmp_path / "invalid.html"
        result = run("render", str(source), "-o", str(output), f"{flag}={value}", "--json")
        assert result.returncode != 0
        assert json.loads(result.stdout)["error"]["code"] == "invalid_argument"
        assert not output.exists()

    for flag in ("--font-size", "--section-title-size"):
        result = run("render", str(source), "-o", str(tmp_path / "latex.pdf"), "--engine", "latex", flag, "14", "--json")
        assert result.returncode != 0
        assert json.loads(result.stdout)["error"]["code"] == "engine_mismatch"
    assert source.read_bytes() == original


def test_local_typography_forwards_flags_to_installed_cli(tmp_path: Path, current_local_script: Path) -> None:
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    log = tmp_path / "forwarded.json"
    fake_cli = fake_bin / "cococv"
    fake_cli.write_text(
        f"#!{sys.executable} -S\n"
        "import json, sys\n"
        "from pathlib import Path\n"
        f"Path({str(log)!r}).write_text(json.dumps(sys.argv[1:]))\n"
        "print(json.dumps({'ok': True, 'engine': 'html', 'bytes': 1}))\n",
        encoding="utf-8",
    )
    fake_cli.chmod(0o755)
    source = tmp_path / "resume.json"
    from backend.cli.schema import build_initial_resume

    source.write_text(json.dumps(build_initial_resume()), encoding="utf-8")
    original = source.read_bytes()
    result = subprocess.run(
        [sys.executable, "-S", str(current_local_script), "render", str(source),
         "-o", str(tmp_path / "delegated.pdf"), "--template", "asu-tech",
         "--font-size", "10.5pt", "--section-title-size", "19.5px", "--json"],
        cwd=tmp_path, env={"PATH": str(fake_bin), "HOME": str(tmp_path)},
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    forwarded = json.loads(log.read_text(encoding="utf-8"))
    assert forwarded[forwarded.index("--font-size") + 1] == "10.5pt"
    assert forwarded[forwarded.index("--section-title-size") + 1] == "19.5px"
    assert forwarded[forwarded.index("render") + 1] == str(source)
    assert source.read_bytes() == original


def _load_local_module(script_path: Path):
    import importlib.util

    spec = importlib.util.spec_from_file_location("cococv_local_under_test", script_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_stdlib_extra_forbid_constants_match_pydantic_models(current_local_script: Path) -> None:
    """Drift guard: every stdlib allowed-key set must equal its Pydantic model's fields."""
    from backend.cli import schema

    local = _load_local_module(current_local_script)
    pairs = [
        ("_RESUME_DATA_KEYS", schema.ResumeDataModel),
        ("_BASIC_INFO_KEYS", schema.BasicInfoModel),
        ("_BASIC_FIELD_TYPE_KEYS", schema.BasicFieldTypeModel),
        ("_CUSTOM_FIELD_TYPE_KEYS", schema.CustomFieldTypeModel),
        ("_EDUCATION_KEYS", schema.EducationModel),
        ("_EXPERIENCE_KEYS", schema.ExperienceModel),
        ("_PROJECT_KEYS", schema.ProjectModel),
        ("_OPEN_SOURCE_KEYS", schema.OpenSourceModel),
        ("_AWARD_KEYS", schema.AwardModel),
        ("_CUSTOM_ITEM_KEYS", schema.CustomItemModel),
        ("_MENU_SECTION_KEYS", schema.MenuSectionModel),
    ]
    for const_name, model in pairs:
        allowed = getattr(local, const_name)
        assert isinstance(allowed, frozenset), f"{const_name} must be a frozenset"
        assert set(allowed) == set(model.model_fields.keys()), (
            f"{const_name} drifted from {model.__name__}: "
            f"only-in-stdlib={sorted(set(allowed) - set(model.model_fields))}, "
            f"only-in-pydantic={sorted(set(model.model_fields) - set(allowed))}"
        )

    # globalSettings is the one deliberate exception: extra="allow" stays permissive.
    assert schema.GlobalSettingsModel.model_config["extra"] == "allow"

    # No false positives on the skeletons the script itself ships.
    assert local.validate_resume_dict_stdlib(local.build_initial_resume()) == []
    assert local.validate_resume_dict_stdlib(local.build_sample_resume()) == []


def test_stdlib_validate_rejects_extra_fields_like_pydantic(
    tmp_path: Path, current_local_script: Path
) -> None:
    def run(*args: str):
        return subprocess.run(
            [sys.executable, "-S", str(current_local_script), *args],
            cwd=tmp_path, env={"PATH": "", "HOME": str(tmp_path)},
            capture_output=True, text=True, check=False,
        )

    source = tmp_path / "resume.json"
    result = run("init", "-o", str(source), "--json")
    assert result.returncode == 0, result.stderr
    data = json.loads(source.read_text(encoding="utf-8"))

    data["globalSettings"]["totallyCustomKey"] = {"nested": True}
    data["basic"]["summary"] = "must be rejected"
    data["education"] = [
        {
            "id": "edu_1",
            "school": "示例大学",
            "major": "计算机",
            "degree": "本科",
            "startDate": "2020.09",
            "endDate": "2024.06",
            "logo": "must be rejected",
        }
    ]
    source.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    result = run("validate", str(source), "--json")
    assert result.returncode == 1, result.stdout + result.stderr
    payload = json.loads(result.stdout)
    assert payload["valid"] is False
    errors = {err["path"]: err for err in payload["errors"]}
    for path in ("basic.summary", "education[0].logo"):
        assert path in errors, f"missing extra_forbidden issue at {path}: {payload['errors']}"
        assert errors[path]["type"] == "extra_forbidden"
        assert errors[path]["message"] == "Extra inputs are not permitted"
    assert not [p for p in errors if p.startswith("globalSettings")], (
        f"globalSettings must stay permissive: {payload['errors']}"
    )

    del data["basic"]["summary"]
    data["education"][0].pop("logo")
    source.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    result = run("validate", str(source), "--json")
    assert result.returncode == 0, result.stdout + result.stderr
    assert json.loads(result.stdout)["valid"] is True


def test_cococv_local_handoff_reuses_same_link_across_iterations(tmp_path: Path) -> None:
    """End-to-end stdlib handoff: create -> in-place PUT reuse -> --new -> 404 recovery -> 403 hard error."""
    import http.server
    import shutil
    import threading

    scripts_dst = tmp_path / "standalone_skill" / "scripts"
    shutil.copytree(COMMITTED_SKILL / "scripts", scripts_dst)
    local_script = scripts_dst / "cococv_local.py"

    shares: dict[str, dict] = {}
    counters = {"create": 0}
    hits: list[tuple[str, str]] = []

    class _ShareHandler(http.server.BaseHTTPRequestHandler):
        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length") or 0)
            return json.loads(self.rfile.read(length).decode("utf-8"))

        def _send(self, status: int, payload: dict) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self) -> None:  # noqa: N802 (stdlib handler API)
            payload = self._read_json()
            hits.append(("POST", self.path))
            if self.path != "/api/resume/share":
                self._send(404, {"detail": "not found"})
                return
            counters["create"] += 1
            sid = f"share-{counters['create']}"
            token = f"token-{sid}"
            shares[sid] = {"token": token, "name": payload.get("resume_name"), "data": payload.get("resume_data")}
            self._send(
                200,
                {
                    "share_id": sid,
                    "share_url": f"http://testserver/share/{sid}",
                    "expires_at": "2026-12-14T01:00:00",
                    "write_token": token,
                },
            )

        def do_PUT(self) -> None:  # noqa: N802 (stdlib handler API)
            payload = self._read_json()
            hits.append(("PUT", self.path))
            prefix = "/api/resume/share/"
            sid = self.path[len(prefix):] if self.path.startswith(prefix) else ""
            record = shares.get(sid)
            if record is None:
                self._send(404, {"detail": "分享链接不存在"})
                return
            if payload.get("write_token") != record["token"]:
                self._send(403, {"detail": "write_token 无效，无法原位更新该分享链接"})
                return
            record["name"] = payload.get("resume_name")
            record["data"] = payload.get("resume_data")
            self._send(
                200,
                {
                    "share_id": sid,
                    "share_url": f"http://testserver/share/{sid}",
                    "expires_at": "2026-12-14T02:00:00",
                },
            )

        def log_message(self, *args) -> None:
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), _ShareHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    work_dir = tmp_path / "user_work"
    work_dir.mkdir()
    api_url = f"http://127.0.0.1:{port}"
    clean_env = {"PATH": "", "HOME": str(tmp_path)}

    def _run_isolated(*cli_args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, "-S", str(local_script), *cli_args],
            cwd=str(work_dir),
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )

    try:
        # 1. init + edit cycle: first handoff creates a link and a sidecar state file
        resume_path = work_dir / "resume.json"
        res_init = _run_isolated("init", "-o", str(resume_path), "--title", "迭代测试", "--json")
        assert res_init.returncode == 0, res_init.stderr
        data = json.loads(resume_path.read_text(encoding="utf-8"))
        data["basic"]["name"] = "迭代用户"
        resume_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

        res_first = _run_isolated("handoff", str(resume_path), "--api-url", api_url, "--ttl-minutes", "45", "--json")
        assert res_first.returncode == 0, res_first.stderr
        first = json.loads(res_first.stdout)
        assert first["action"] == "create"
        assert first["share_id"] == "share-1"
        assert first["write_token"] == "token-share-1"
        state_path = work_dir / "resume.handoff.json"
        assert first["state_file"] == str(state_path)
        assert state_path.is_file()
        if os.name != "nt":
            assert oct(state_path.stat().st_mode & 0o777) == "0o600"

        # 2. iterative edit -> second handoff PUTs in place, share URL unchanged
        data["basic"]["title"] = "后端工程师"
        resume_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        res_second = _run_isolated("handoff", str(resume_path), "--api-url", api_url, "--json")
        assert res_second.returncode == 0, res_second.stderr
        second = json.loads(res_second.stdout)
        assert second["action"] == "update"
        assert second["share_id"] == "share-1"
        assert second["share_url"] == first["share_url"]
        assert shares["share-1"]["data"]["basic"]["title"] == "后端工程师"
        assert ("PUT", "/api/resume/share/share-1") in hits

        # 3. --new forces a fresh link
        res_new = _run_isolated("handoff", str(resume_path), "--api-url", api_url, "--new", "--json")
        assert res_new.returncode == 0, res_new.stderr
        third = json.loads(res_new.stdout)
        assert third["action"] == "create"
        assert third["share_id"] == "share-2"

        # 4. server pruned the share -> PUT 404 transparently recreates and reports recovered
        del shares["share-2"]
        res_recover = _run_isolated("handoff", str(resume_path), "--api-url", api_url, "--json")
        assert res_recover.returncode == 0, res_recover.stderr
        recovered = json.loads(res_recover.stdout)
        assert recovered["action"] == "create"
        assert recovered["recovered"] is True
        assert recovered["share_id"] == "share-3"

        # 5. tampered sidecar token -> hard 403 error mentioning --new
        state = json.loads(state_path.read_text(encoding="utf-8"))
        state["write_token"] = "tampered-token"
        state_path.write_text(json.dumps(state), encoding="utf-8")
        res_403 = _run_isolated("handoff", str(resume_path), "--api-url", api_url, "--json")
        assert res_403.returncode != 0
        err_payload = json.loads(res_403.stdout)
        assert err_payload["error"]["code"] == "http_403"
        assert "--new" in err_payload["error"]["message"]

        # 6. --share-id without any token errors before hitting the network
        before = len(hits)
        res_missing = _run_isolated(
            "handoff", str(resume_path), "--api-url", api_url, "--share-id", "share-1", "--json"
        )
        assert res_missing.returncode != 0
        missing_payload = json.loads(res_missing.stdout)
        assert missing_payload["error"]["code"] == "missing_write_token"
        assert len(hits) == before

        # 7. explicit --share-id + --write-token updates in place without sidecar
        res_explicit = _run_isolated(
            "handoff",
            str(resume_path),
            "--api-url",
            api_url,
            "--share-id",
            "share-1",
            "--write-token",
            "token-share-1",
            "--json",
        )
        assert res_explicit.returncode == 0, res_explicit.stderr
        explicit = json.loads(res_explicit.stdout)
        assert explicit["action"] == "update"
        assert explicit["share_id"] == "share-1"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_schema_documents_html_typography_contract() -> None:
    schema = render_schema_markdown(templates_root())
    for key in ("baseFontSize", "headerSize", "subheaderSize", "lineHeight", "fontFamily", "sectionSpacing", "sectionStyles",
                "fontSize.base", "fontSize.headerScale", "customBaseFontSizePx", "--font-size", "--section-title-size"):
        assert f"`{key}`" in schema
    assert "1pt = 4/3px" in schema
    assert "never the input JSON" in schema
    assert "LaTeX engine rejects these flags" in schema
