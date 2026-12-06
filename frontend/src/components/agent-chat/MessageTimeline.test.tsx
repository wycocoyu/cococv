// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Message } from "@/types/chat";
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

describe("MessageTimeline · 用户气泡长文折叠", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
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

  it.each(["legacy", "snapshot"])("opens workspace suggestions from %s history", (source) => {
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
        artifacts: [{ artifactId: "suggestions1", kind: data.type, payload: data }],
      };
    }
    const onOpenArtifact = vi.fn();
    act(() => root.render(
      <MessageTimeline
        {...BASE_PROPS}
        messages={[message]}
        structuredEvents={source === "legacy" ? [{ messageId: "a1", data }] : []}
        preferWorkspaceArtifacts
        onOpenArtifact={onOpenArtifact}
      />,
    ));
    expect(container.textContent).toContain("修改建议清单");
    expect(container.textContent).not.toContain("补充项目效果");
    const open = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("查看产物"));
    expect(open).toBeTruthy();
    act(() => open!.click());
    expect(onOpenArtifact).toHaveBeenCalledWith("suggestions");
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
