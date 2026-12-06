// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createHistoryConversationPresentation } from "@/agent-presentation/ConversationSnapshotAdapter";
import type { ConversationRunState } from "@/agent-presentation/model";
import { ResumeProvider } from "@/contexts/ResumeContext";
import type { ResumeData } from "@/pages/Workspace/v2/types";
import type { DiagnosisDimension, ResumeDiagnosisStructuredData, ResumeSuggestion } from "@/types/resumeDiagnosis";
import ConversationArtifactStack from "./ConversationArtifactStack";
import ConversationTurnView from "./ConversationTurnView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const dimension: DiagnosisDimension = {
  score: 72,
  description: "维度说明",
  action_label: "查看修改建议",
  action_message: "查看这次诊断的修改建议",
};
const diagnosis: ResumeDiagnosisStructuredData = {
  type: "resume_diagnosis",
  status: "success",
  tool: "cv_analyzer_agent",
  resume: { id: "r1", name: "张三", updated_at: "", language: "中文" },
  summary: {
    overall_score: 79, screening_score: 65, content_score: 72, quality_score: 70,
    interview_score: 78, competitiveness_score: 79, matching_score: 82,
  },
  details: {
    overall_evaluation: "经历扎实，技术堆叠清晰。",
    strengths: ["项目证据完整"],
    issues: { must_fix: [], should_fix: [], optional: [] },
    dimensions: { content: dimension, interview: dimension, matching: dimension },
    analysis_steps: [], actions: [], top_actions: [], next_steps: [],
  },
};
const proposed: ResumeSuggestion = {
  suggestion_id: "s1", assessment_id: "a1", section: "experience", severity: "warning",
  title: "量化实习成果", original: "负责后端开发", recommendation: "补充具体指标",
  evidence: "经历里无量化数据", requires_facts: [], status: "proposed",
};
const needsFact: ResumeSuggestion = {
  ...proposed, suggestion_id: "s2", title: "补充院校信息", section: "education",
  requires_facts: ["院校全称"], status: "needs_fact",
};
const resume: ResumeData = {
  id: "generated-resume", title: "前端工程师", createdAt: "2026-12-01", updatedAt: "2026-12-01",
  templateId: null,
  basic: { name: "张三", title: "", email: "", phone: "", location: "" },
  workExperience: [], experience: [], projects: [], education: [], openSource: [], awards: [],
  customData: {}, selfEvaluation: "", skillContent: "", activeSection: "basic",
  draggingProjectId: null, menuSections: [], globalSettings: {},
};
const artifacts: ConversationRunState["artifacts"] = [
  { artifactId: "diagnosis-1", kind: "resume_diagnosis", payload: { ...diagnosis } },
  {
    artifactId: "suggestions-1", kind: "resume_suggestions",
    payload: {
      type: "resume_suggestions",
      payload: { assessment_id: "a1", suggestions: [proposed, needsFact] },
    },
  },
  {
    artifactId: "generated-1", kind: "resume_generated",
    payload: { resume, summary: "简历已生成" },
  },
];

function button(container: HTMLElement, text: string) {
  const found = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes(text));
  expect(found, `button: ${text}`).toBeTruthy();
  return found!;
}

function entry(container: HTMLElement, title: string) {
  const found = container.querySelector<HTMLElement>(`section[aria-label="${title}"]`);
  expect(found).toBeTruthy();
  return found!;
}

const workspaceModes = [
  { preferWorkspaceArtifacts: true, compactArtifacts: false },
  { preferWorkspaceArtifacts: false, compactArtifacts: true },
];

describe("ConversationArtifactStack · artifact workspace", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each(workspaceModes)("opens all three tabs without a provider in mode %j", (mode) => {
    const onAction = vi.fn();
    act(() => root.render(<ConversationArtifactStack artifacts={artifacts} onAction={onAction} {...mode} />));

    const diagnosisEntry = entry(container, "简历诊断报告");
    expect(diagnosisEntry.textContent).toContain("综合评分 79/100");
    expect(diagnosisEntry.querySelector("p")?.textContent).toBe(diagnosis.details.overall_evaluation);
    expect(diagnosisEntry.querySelector("p")?.classList.contains("truncate")).toBe(true);
    expect(entry(container, "修改建议清单").textContent).toContain("2 条建议");
    expect(container.textContent).not.toContain("项目证据完整");
    expect(container.textContent).not.toContain("量化实习成果");
    const opens = [...container.querySelectorAll("button")].filter((item) => item.textContent?.includes("查看产物"));
    expect(opens).toHaveLength(3);
    act(() => opens.forEach((item) => item.click()));
    expect(onAction.mock.calls).toEqual([
      [{ type: "artifact.open", tab: "diagnosis" }],
      [{ type: "artifact.open", tab: "suggestions" }],
      [{ type: "artifact.open", tab: "resume" }],
    ]);
    expect(container.textContent).toContain("简历已生成");
  });

  it("peeks through the original cards and preserves structured send_message actions and state on rerender", () => {
    const onAction = vi.fn();
    act(() => root.render(<ConversationArtifactStack artifacts={artifacts} onAction={onAction} preferWorkspaceArtifacts />));
    const diagnosisEntry = entry(container, "简历诊断报告");
    const suggestionsEntry = entry(container, "修改建议清单");
    const diagnosisToggle = button(diagnosisEntry, "展开");
    const suggestionsToggle = button(suggestionsEntry, "展开");
    const previewId = suggestionsToggle.getAttribute("aria-controls");
    expect(diagnosisToggle.getAttribute("aria-expanded")).toBe("false");
    act(() => { diagnosisToggle.click(); suggestionsToggle.click(); });
    expect(diagnosisToggle.getAttribute("aria-expanded")).toBe("true");
    expect(diagnosisEntry.textContent).toContain("项目证据完整");
    expect([...container.querySelectorAll("button")].filter((item) => item.textContent?.includes("全部按建议修改"))).toHaveLength(1);
    act(() => button(diagnosisEntry, "查看修改建议").click());
    act(() => button(suggestionsEntry, "帮我改这条").click());
    act(() => button(suggestionsEntry, "全部按建议修改").click());
    act(() => button(suggestionsEntry, "下一条").click());

    act(() => root.render(<ConversationArtifactStack artifacts={[...artifacts].reverse()} onAction={onAction} preferWorkspaceArtifacts />));
    expect(button(entry(container, "修改建议清单"), "收起").getAttribute("aria-controls")).toBe(previewId);
    expect(button(entry(container, "修改建议清单"), "收起").getAttribute("aria-expanded")).toBe("true");
    act(() => button(entry(container, "修改建议清单"), "补充信息并修改").click());
    expect(onAction.mock.calls).toEqual([
      [{ type: "send_message", message: "查看这次诊断的修改建议", action: { type: "view_suggestions" } }],
      [{ type: "send_message", message: "按建议第1条修改：量化实习成果", action: { type: "apply_suggestion", index: 1 } }],
      [{ type: "send_message", message: "按照诊断建议帮我修改简历", action: { type: "apply_all" } }],
      [{ type: "send_message", message: "补充第2条建议需要的信息：补充院校信息", action: { type: "collect_facts", index: 2 } }],
    ]);
    act(() => { button(diagnosisEntry, "收起").click(); button(suggestionsEntry, "收起").click(); });
    expect(diagnosisToggle.getAttribute("aria-expanded")).toBe("false");
    expect(suggestionsToggle.getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent).not.toContain("项目证据完整");
    expect(container.textContent).not.toContain("院校全称");
  });

  it("keeps each diagnosis entry's expansion tied to its artifact ID", () => {
    const first = artifacts[0];
    const second = {
      ...first, artifactId: "diagnosis-2",
      payload: { ...diagnosis, details: { ...diagnosis.details, overall_evaluation: "另一份诊断" } },
    };
    act(() => root.render(<ConversationArtifactStack artifacts={[first]} onAction={vi.fn()} compactArtifacts />));
    const firstToggle = button(container, "展开");
    const previewId = firstToggle.getAttribute("aria-controls");
    act(() => firstToggle.click());
    act(() => root.render(<ConversationArtifactStack artifacts={[second, first]} onAction={vi.fn()} compactArtifacts />));
    const entries = container.querySelectorAll('section[aria-label="简历诊断报告"]');
    expect(entries).toHaveLength(2);
    expect(entries[0].querySelector("[aria-expanded]")?.getAttribute("aria-expanded")).toBe("false");
    expect(entries[1].querySelector("[aria-expanded]")?.getAttribute("aria-expanded")).toBe("true");
    expect(entries[1].querySelector("[aria-controls]")?.getAttribute("aria-controls")).toBe(previewId);
  });

  it.each([false, true])("preserves default inline cards (provider: %s)", (withProvider) => {
    const onAction = vi.fn();
    const stack = <ConversationArtifactStack artifacts={artifacts} onAction={onAction} />;
    act(() => root.render(withProvider ? <ResumeProvider>{stack}</ResumeProvider> : stack));
    expect(container.textContent).toContain("项目证据完整");
    expect(container.textContent).toContain("量化实习成果");
    expect(container.querySelector("[aria-expanded]")).toBeNull();
    expect(container.textContent?.includes("简历已生成")).toBe(withProvider);
    act(() => button(container, "帮我改这条").click());
    expect(onAction).toHaveBeenCalledWith({
      type: "send_message", message: "按建议第1条修改：量化实习成果", action: { type: "apply_suggestion", index: 1 },
    });
    if (withProvider) {
      act(() => button(container, "查看产物").click());
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain("简历已生成");
    }
  });

  it("dismisses only the selected generated artifact across rerenders", () => {
    const render = (items: ConversationRunState["artifacts"]) => root.render(
      <ConversationArtifactStack artifacts={items} onAction={vi.fn()} preferWorkspaceArtifacts />,
    );
    act(() => render(artifacts));
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="关闭产物卡片"]')!.click());
    act(() => render([...artifacts, {
      ...artifacts[2], artifactId: "generated-2", payload: { resume, summary: "新的简历" },
    }]));
    expect(container.textContent).not.toContain("简历已生成");
    expect(container.textContent).toContain("新的简历");
    expect(container.textContent).toContain("简历诊断报告");
  });

  it.each(workspaceModes)("forwards workspace mode from ConversationTurnView: %j", (mode) => {
    const onAction = vi.fn();
    act(() => root.render(
      <ConversationTurnView
        model={createHistoryConversationPresentation({
          version: 1, runId: "run-1", messageId: "message-1", role: "assistant",
          process: [], response: "", artifacts, suggestions: [], completedAt: "2026-12-01T12:00:00Z",
        })}
        mode="history"
        onAction={onAction}
        onPresentationSignal={vi.fn()}
        {...mode}
      />,
    ));
    act(() => button(entry(container, "修改建议清单"), "查看产物").click());
    expect(onAction).toHaveBeenCalledWith({ type: "artifact.open", tab: "suggestions" });
    expect(container.textContent).toContain("简历已生成");
    expect(container.textContent).not.toContain("量化实习成果");
  });
});
