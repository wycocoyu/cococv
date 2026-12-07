// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHistoryConversationPresentation } from "@/agent-presentation/ConversationSnapshotAdapter";
import type { ConversationRunState } from "@/agent-presentation/model";
import { ResumeProvider, useResumeContext, type PendingPatch } from "@/contexts/ResumeContext";
import * as ResumeStorage from "@/services/resumeStorage";
import type { ResumeData } from "@/pages/Workspace/v2/types";
import type { DiagnosisDimension, ResumeDiagnosisStructuredData, ResumeSuggestion } from "@/types/resumeDiagnosis";
import ConversationArtifactStack from "./ConversationArtifactStack";
import ConversationTurnView from "./ConversationTurnView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const dimension: DiagnosisDimension = { score: 72, description: "维度说明", action_label: "查看修改建议", action_message: "查看这次诊断的修改建议" };
const diagnosis: ResumeDiagnosisStructuredData = {
  type: "resume_diagnosis", status: "success", tool: "cv_analyzer_agent",
  resume: { id: "r1", name: "张三", updated_at: "", language: "中文" },
  summary: { overall_score: 79, screening_score: 65, content_score: 72, quality_score: 70, interview_score: 78, competitiveness_score: 79, matching_score: 82 },
  details: {
    overall_evaluation: "经历扎实，技术堆叠清晰。", strengths: ["项目证据完整"],
    issues: { must_fix: [], should_fix: [], optional: [] },
    dimensions: { content: dimension, interview: dimension, matching: dimension },
    analysis_steps: [], actions: [], top_actions: [], next_steps: [],
  },
};
const proposed: ResumeSuggestion = {
  suggestion_id: "s1", assessment_id: "a1", section: "experience", severity: "warning", title: "量化实习成果",
  original: "负责后端开发", recommendation: "补充具体指标", evidence: "经历里无量化数据", requires_facts: [], status: "proposed",
};
const resume: ResumeData = {
  id: "generated-resume", title: "前端工程师", createdAt: "", updatedAt: "", templateId: null,
  basic: { name: "张三", title: "工程师", email: "", phone: "", location: "" },
  workExperience: [], experience: [], projects: [], education: [], openSource: [], awards: [],
  customData: {}, selfEvaluation: "", skillContent: "", activeSection: "basic", draggingProjectId: null, menuSections: [], globalSettings: {},
};
const artifacts: ConversationRunState["artifacts"] = [
  { artifactId: "diagnosis-1", kind: "resume_diagnosis", payload: { ...diagnosis } },
  { artifactId: "suggestions-1", kind: "resume_suggestions", payload: { type: "resume_suggestions", payload: { assessment_id: "a1", suggestions: [proposed] } } },
  { artifactId: "generated-1", kind: "resume_generated", payload: { resume, summary: "简历已生成" } },
];
const patches: PendingPatch[] = ["basic.title", "selfEvaluation", "skillContent", "basic.location"].map((path, index) => ({
  patch_id: `p${index}`, message_id: "message-1", paths: [path], before: { _raw: "旧" }, after: { _raw: `新内容${index}` },
  summary: `修改${index}`, operation: "update", status: "applied",
}));
const patchArtifacts = patches.map((patch) => ({ artifactId: `source-${patch.patch_id}`, kind: "resume_patch", payload: { ...patch } }));
const searchArtifact = { artifactId: "search-1", kind: "search_result", payload: { query: "前端岗位", results: [{ title: "前端招聘结果", url: "https://example.com" }], total_results: 1 } };

describe("ConversationArtifactStack · artifact workspace", () => {
  let container: HTMLDivElement;
  let root: Root;
  const button = (text: string) => [...container.querySelectorAll("button")].find((item) => item.textContent?.trim() === text)!;
  const paper = (title: string) => container.querySelector<HTMLElement>(`[data-report-artifact-card][aria-label="${title}"]`)!;
  beforeEach(() => {
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

  it.each([{ preferWorkspaceArtifacts: true }, { compactArtifacts: true }])("opens paper reports by exact source ID in workspace mode %j", (mode) => {
    const onAction = vi.fn();
    act(() => root.render(<ConversationArtifactStack artifacts={artifacts} onAction={onAction} {...mode} />));
    expect(container.querySelectorAll("[data-report-artifact-card]")).toHaveLength(2);
    expect(paper("简历诊断报告").textContent).toContain(diagnosis.details.overall_evaluation);
    expect(paper("修改建议清单").textContent).toContain(proposed.title);
    expect(container.textContent).not.toContain("帮我改这条");
    act(() => {
      paper("简历诊断报告").click();
      paper("修改建议清单").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      button("查看产物 →").click();
    });
    expect(onAction.mock.calls).toEqual([
      [{ type: "artifact.open", tab: "diagnosis", artifactId: "diagnosis-1" }],
      [{ type: "artifact.open", tab: "suggestions", artifactId: "suggestions-1" }],
      [{ type: "artifact.open", tab: "resume", artifactId: "generated-1" }],
    ]);
  });

  it("renders report-only payloads and previews, even without old dashboard or suggestion schemas", () => {
    const report = { report_title: "诊断文档", report_markdown: "# 正文\n\n内容", preview_lines: ["第一行", "第二行", "第三行", "第四行", "隐藏第五行"] };
    act(() => root.render(<ConversationArtifactStack artifacts={[
      { artifactId: "d", kind: "resume_diagnosis", payload: { details: report } },
      { artifactId: "s", kind: "resume_suggestions", payload: { payload: { ...report, report_title: "建议文档" } } },
    ]} onAction={vi.fn()} preferWorkspaceArtifacts />));
    expect(paper("诊断文档").textContent).toContain("第四行");
    expect(paper("建议文档").textContent).toContain("第二行");
    expect(container.textContent).not.toContain("隐藏第五行");
  });

  it("aggregates a turn, deduplicates patches, expands rows and routes review or row clicks", () => {
    const onAction = vi.fn();
    act(() => root.render(<ConversationArtifactStack artifacts={[...patchArtifacts, patchArtifacts[0], { artifactId: "old-diff", kind: "resume_edit_diff", payload: { before: "旧内容", after: "重复 diff" } }]} onAction={onAction} preferWorkspaceArtifacts />));
    expect(container.querySelectorAll("[data-turn-resume-changes-card]")).toHaveLength(1);
    expect(container.textContent).toContain("已编辑 4 个模块");
    expect(container.querySelector('span[title="basic.location"]')).toBeNull();
    expect(container.textContent).not.toContain("重复 diff");
    act(() => { button("审阅").click(); button("再显示 1 个模块").click(); });
    act(() => container.querySelector('span[title="basic.location"]')!.closest("button")!.click());
    expect(onAction.mock.calls).toEqual([
      [{ type: "artifact.open", tab: "diff", artifactId: "source-p0" }],
      [{ type: "artifact.open", tab: "diff", artifactId: "source-p3" }],
    ]);
  });

  it("rewinds the entire live turn atomically and reconciles persisted snapshot statuses", () => {
    const save = vi.spyOn(ResumeStorage, "saveResume").mockResolvedValue({ id: resume.id, name: resume.basic.name, data: resume, createdAt: 0, updatedAt: 0 });
    let context: ReturnType<typeof useResumeContext>;
    function History() {
      context = useResumeContext();
      return <ConversationTurnView model={createHistoryConversationPresentation({ version: 1, runId: "run-1", messageId: "message-1", role: "assistant", process: [], response: "", artifacts: patchArtifacts, suggestions: [], completedAt: "t1" })} mode="history" preferWorkspaceArtifacts onAction={vi.fn()} onPresentationSignal={vi.fn()} />;
    }
    act(() => root.render(<ResumeProvider><History /></ResumeProvider>));
    expect(button("撤销")).toBeUndefined();
    act(() => {
      context.setResume(resume);
      patches.forEach(context.receiveAppliedPatch);
      context.pushPatch({ ...patches[0], patch_id: "other-turn", message_id: "other" });
    });
    expect(context!.resume?.basic.title).toBe("新内容0");
    act(() => button("撤销").click());
    expect(context!.resume).toEqual(resume);
    expect(context!.pendingPatches.filter((patch) => patch.status === "undone")).toHaveLength(4);
    expect(context!.pendingPatches.find((patch) => patch.patch_id === "other-turn")?.status).toBe("pending");
    expect(container.textContent).toContain("已撤销 4 个模块的修改");
    expect(button("撤销")).toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not offer unsafe turn undo after a newer turn changes the resume", () => {
    let context: ReturnType<typeof useResumeContext>;
    function Stack() { context = useResumeContext(); return <ConversationArtifactStack artifacts={patchArtifacts} onAction={vi.fn()} preferWorkspaceArtifacts />; }
    act(() => root.render(<ResumeProvider><Stack /></ResumeProvider>));
    act(() => { context.setResume(resume); patches.forEach(context.receiveAppliedPatch); });
    expect(button("撤销")).toBeDefined();
    act(() => context.receiveAppliedPatch({ ...patches[0], patch_id: "later", message_id: "later", after: { _raw: "另一轮" } }));
    expect(button("撤销")).toBeUndefined();
  });

  it("preserves search details and routing without duplicate legacy cards", () => {
    const onAction = vi.fn();
    act(() => root.render(<ConversationArtifactStack artifacts={[searchArtifact]} onAction={onAction} preferWorkspaceArtifacts />));
    act(() => button("展开").click());
    expect(container.textContent).toContain("前端招聘结果");
    act(() => button("查看产物 →").click());
    expect(onAction).toHaveBeenCalledWith({ type: "artifact.open", tab: "search", artifactId: "search-1" });
    act(() => root.render(<ConversationArtifactStack artifacts={[searchArtifact]} onAction={onAction} />));
    act(() => [...container.querySelectorAll("p")].find((item) => item.textContent === "点击查看完整结果列表")!.click());
    expect(onAction).toHaveBeenLastCalledWith({ type: "search.open", data: searchArtifact.payload });
  });

  it.each([false, true])("preserves legacy inline cards and their actions (provider: %s)", (withProvider) => {
    const onAction = vi.fn();
    const stack = <ConversationArtifactStack artifacts={artifacts} onAction={onAction} />;
    act(() => root.render(withProvider ? <ResumeProvider>{stack}</ResumeProvider> : stack));
    expect(container.querySelector("[data-report-artifact-card]")).toBeNull();
    expect(container.textContent).toContain("项目证据完整");
    expect(container.textContent?.includes("简历已生成")).toBe(withProvider);
    act(() => button("帮我改这条").click());
    expect(onAction).toHaveBeenCalledWith({ type: "send_message", message: "按建议第1条修改：量化实习成果", action: { type: "apply_suggestion", index: 1 } });
  });

  it("keeps generated resume cards in workspace history but still dismisses legacy inline cards", () => {
    const withGenerated = [...artifacts, { ...artifacts[2], artifactId: "generated-2", payload: { resume, summary: "新的简历" } }];
    act(() => root.render(<ConversationArtifactStack artifacts={artifacts} onAction={vi.fn()} preferWorkspaceArtifacts />));
    expect(container.querySelector('[aria-label="关闭产物卡片"]')).toBeNull();
    act(() => root.render(<ConversationArtifactStack artifacts={withGenerated} onAction={vi.fn()} preferWorkspaceArtifacts />));
    expect(container.textContent).toContain("简历已生成");
    expect(container.textContent).toContain("新的简历");

    act(() => root.render(
      <ResumeProvider>
        <ConversationArtifactStack artifacts={withGenerated} onAction={vi.fn()} />
      </ResumeProvider>,
    ));
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="关闭产物卡片"]')!.click());
    expect(container.textContent).not.toContain("简历已生成");
    expect(container.textContent).toContain("新的简历");
  });
});
