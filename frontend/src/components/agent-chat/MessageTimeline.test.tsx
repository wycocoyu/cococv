// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Message } from "@/types/chat";
import type { PendingPatch } from "@/contexts/ResumeContext";
import type { ResumeDiagnosisStructuredData } from "@/types/resumeDiagnosis";
import MessageTimeline from "./MessageTimeline";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const BASE_PROPS = {
  loadedResumes: [],
  searchResults: [],
  resumeEditDiffs: [],
  diagnosisToolEvents: [],
  structuredEvents: [],
  copiedId: null,
  stripResumeEditMarkdown: (content: string) => content,
  onSetCopiedId: vi.fn(),
  onOpenSearchPanel: vi.fn(),
  onOpenResume: vi.fn(),
  onOpenResumeSelector: vi.fn(),
};

const dimension = { score: 70, description: "说明", action_label: "查看建议", action_message: "查看建议" };
const diagnosis: ResumeDiagnosisStructuredData = {
  type: "resume_diagnosis", status: "success", tool: "cv_analyzer_agent",
  resume: { id: "resume-1", name: "测试简历", updated_at: "", language: "中文" },
  summary: {
    overall_score: 70, screening_score: 70, content_score: 70, quality_score: 70,
    interview_score: 70, competitiveness_score: 70, matching_score: 70,
  },
  details: {
    overall_evaluation: "测试诊断", strengths: [], issues: { must_fix: [], should_fix: [], optional: [] },
    dimensions: { content: dimension, interview: dimension, matching: dimension },
    analysis_steps: [], actions: [], top_actions: [], next_steps: [],
  },
};

describe("MessageTimeline", () => {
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

  it("collapses JD optimize messages into a one-line summary (issue P3)", () => {
    const jdBody = "负责 AI Agent 平台研发……".repeat(20);
    const messages: Message[] = [
      {
        id: "u-jd",
        role: "user",
        content: `我的目标岗位 JD 如下，请对照它逐条优化我的整份简历：重写各段经历。\n\n【目标岗位 JD】\n${jdBody}`,
        timestamp: "t1",
      },
    ];

    act(() => {
      root.render(<MessageTimeline {...BASE_PROPS} messages={messages} />);
    });

    expect(container.textContent).toContain(
      "我提供了目标岗位 JD，请按它优化整份简历",
    );
    // JD 全文不再刷屏进气泡
    expect(container.textContent).not.toContain(jdBody.slice(0, 40));
  });

  it.each(["legacy", "snapshot"])("forwards exact diagnosis and suggestion IDs from %s history", (source) => {
    const data = {
      type: "resume_suggestions",
      payload: { suggestions: [{
        suggestion_id: "s1", assessment_id: "a1", section: "experience",
        severity: "warning", title: "突出项目结果", original: "负责开发",
        recommendation: "补充项目效果", evidence: "原始经历", requires_facts: [], status: "proposed",
      }] },
    };
    const message: Message = { id: "a1", role: "assistant", content: "建议已就绪", timestamp: "t1" };
    if (source === "snapshot") {
      message.turnSnapshot = {
        version: 1, runId: "run1", messageId: "a1", role: "assistant", process: [],
        response: message.content, completedAt: "t1", suggestions: [],
        artifacts: [
          { artifactId: "diagnosis1", kind: diagnosis.type, payload: { ...diagnosis } },
          { artifactId: "suggestions1", kind: data.type, payload: data },
          { artifactId: "suggestions2", kind: data.type, payload: data },
        ],
      };
    }
    const onOpenArtifact = vi.fn();
    act(() => root.render(
      <MessageTimeline
        {...BASE_PROPS}
        messages={[message]}
        diagnosisToolEvents={source === "legacy" ? [{ messageId: "a1", data: diagnosis }] : []}
        structuredEvents={source === "legacy" ? [{ messageId: "a1", data }, { messageId: "a1", data }] : []}
        preferWorkspaceArtifacts
        onOpenArtifact={onOpenArtifact}
      />,
    ));
    expect(container.textContent).toContain("修改建议清单");
    expect(container.textContent).not.toContain("补充项目效果");
    const opens = [...container.querySelectorAll<HTMLElement>("[data-report-artifact-card]")];
    expect(opens).toHaveLength(3);
    act(() => opens.forEach((item) => item.click()));
    expect(onOpenArtifact.mock.calls).toEqual(source === "snapshot" ? [
      ["diagnosis", "diagnosis1"], ["suggestions", "suggestions1"], ["suggestions", "suggestions2"],
    ] : [
      ["diagnosis", "a1-resume_diagnosis-0"], ["suggestions", "a1-resume_suggestions-1"], ["suggestions", "a1-resume_suggestions-2"],
    ]);
  });

  it.each(["legacy", "snapshot"])("routes compact patch/search entries from %s without duplicate UI", (source) => {
    const patches: PendingPatch[] = [1, 2].map((index) => ({
      patch_id: `p${index}`, message_id: `a${index}`, status: "applied", operation: "set",
      paths: ["basic.title"], before: { "basic.title": "工程师" }, after: { "basic.title": "前端工程师" },
      summary: `修改 ${index}`,
    }));
    const searches = patches.map((patch) => ({
      messageId: patch.message_id,
      data: { query: `搜索 ${patch.patch_id}`, results: [{ title: "招聘结果" }], total_results: 1 },
    }));
    const messages: Message[] = patches.map((patch, index) => ({
      id: patch.message_id, role: "assistant", content: "产物已就绪", timestamp: "t1",
      ...(source === "snapshot" ? { turnSnapshot: {
        version: 1 as const, runId: `run-${index}`, messageId: patch.message_id, role: "assistant" as const,
        process: [], response: "产物已就绪", completedAt: "t1", suggestions: [],
        artifacts: [
          { artifactId: `source-${patch.patch_id}`, kind: "resume_patch", payload: { ...patch } },
          { artifactId: `source-search-${index}`, kind: "search_result", payload: searches[index].data },
        ],
      } } : {}),
    }));
    const onOpenArtifact = vi.fn();
    const onOpenSearchPanel = vi.fn();
    act(() => root.render(<MessageTimeline
      {...BASE_PROPS} messages={messages} pendingPatches={patches} searchResults={searches}
      resumeEditDiffs={patches.map((patch) => ({ messageId: patch.message_id, data: { before: "旧内容", after: "重复 diff" } }))}
      structuredEvents={patches.map((patch) => ({ messageId: patch.message_id, data: { type: "resume_patch", ...patch } }))}
      preferWorkspaceArtifacts onOpenArtifact={onOpenArtifact} onOpenSearchPanel={onOpenSearchPanel}
    />));
    expect(container.querySelectorAll('[data-turn-resume-changes-card]')).toHaveLength(2);
    expect(container.querySelectorAll('section[aria-label="搜索结果"]')).toHaveLength(2);
    expect(container.textContent).not.toContain("招聘结果");
    expect(container.textContent).not.toContain("重复 diff");
    expect(container.textContent).not.toContain("点击查看完整结果列表");
    const opens = [...container.querySelectorAll("button")].filter((item) => item.textContent?.includes("查看产物") || item.textContent === "审阅");
    expect(opens).toHaveLength(4);
    act(() => opens.forEach((item) => item.click()));
    expect(onOpenArtifact.mock.calls).toEqual(source === "snapshot" ? [
      ["search", "source-search-0"], ["diff", "source-p1"],
      ["search", "source-search-1"], ["diff", "source-p2"],
    ] : [
      ["search", "a1-search"], ["diff", "patch:p1"],
      ["search", "a2-search"], ["diff", "patch:p2"],
    ]);
    expect(onOpenSearchPanel).not.toHaveBeenCalled();
  });

  it.each(["", " \n\t "])("omits blank historical thoughts (%j)", (thought) => {
    act(() => root.render(
      <MessageTimeline
        {...BASE_PROPS}
        messages={[{ id: "history", role: "assistant", content: "诊断已完成。", thought }]}
      />,
    ));

    expect(container.textContent).toContain("诊断已完成。");
    expect(container.textContent).not.toContain("思考过程");
    expect(container.querySelector("button[aria-controls]")).toBeNull();
  });

  it("keeps genuine historical thoughts expandable", () => {
    act(() => root.render(
      <MessageTimeline
        {...BASE_PROPS}
        messages={[{
          id: "history", role: "assistant", content: "诊断已完成。",
          thought: "先核对简历中的成果证据。",
        }]}
      />,
    ));

    const toggle = container.querySelector<HTMLButtonElement>("button[aria-controls]");
    expect(toggle?.textContent).toContain("思考过程");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    act(() => toggle!.click());
    expect(container.textContent).toContain("先核对简历中的成果证据。");
  });

  it("keeps ordinary user messages verbatim", () => {
    const messages: Message[] = [
      { id: "u-1", role: "user", content: "帮我优化实习经历", timestamp: "t1" },
    ];
    act(() => {
      root.render(<MessageTimeline {...BASE_PROPS} messages={messages} />);
    });
    expect(container.textContent).toContain("帮我优化实习经历");
  });
});
