// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createConversationRunState } from "@/agent-presentation/ConversationRunReducer";
import type { ConversationRunState } from "@/agent-presentation/model";
import StreamingLane from "./StreamingLane";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const searches: ConversationRunState["artifacts"] = [1, 2].map((index) => ({
  artifactId: `source-search-${index}`, kind: "search_result",
  payload: { query: `前端岗位 ${index}`, results: [{ title: `招聘结果 ${index}` }], total_results: 1 },
}));
const patches: ConversationRunState["artifacts"] = [1, 2].map((index) => ({
  artifactId: `source-patch-${index}`, kind: "resume_patch",
  payload: {
    patch_id: `patch-${index}`, message_id: "current", status: "applied", operation: "update",
    summary: `修改 ${index}`, paths: ["basic.title"],
    before: { "basic.title": "工程师" }, after: { "basic.title": "前端工程师" },
  },
}));
const run: ConversationRunState = {
  ...createConversationRunState("run-1"), sourceStatus: "completed",
  response: { sourceText: "", sourceComplete: true }, artifacts: [...searches, ...patches],
};

describe("StreamingLane artifact routing", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it("forwards each compact diff/search source ID through the live presentation", () => {
    const onOpenArtifact = vi.fn();
    const onOpenSearchPanel = vi.fn();
    act(() => root.render(<StreamingLane
      conversationRun={run} isProcessing preferWorkspaceArtifacts
      onOpenArtifact={onOpenArtifact} onOpenSearchPanel={onOpenSearchPanel}
      stripResumeEditMarkdown={(content) => content} onResponseTypewriterComplete={vi.fn()}
    />));
    act(() => vi.advanceTimersByTime(960));
    const opens = [...container.querySelectorAll("button")].filter((item) => item.textContent?.includes("查看产物") || item.textContent === "审阅");
    expect(opens).toHaveLength(3);
    expect(container.querySelectorAll("[data-turn-resume-changes-card]")).toHaveLength(1);
    expect(container.textContent).toContain("已编辑 2 个模块");
    act(() => opens.forEach((item) => item.click()));
    act(() => container.querySelectorAll<HTMLButtonElement>('[data-turn-resume-changes-card] button span[title]')[1].closest("button")!.click());
    expect(onOpenArtifact.mock.calls).toEqual([
      ["search", "source-search-1"], ["search", "source-search-2"],
      ["diff", "source-patch-1"], ["diff", "source-patch-2"],
    ]);
    expect(onOpenSearchPanel).not.toHaveBeenCalled();
  });

  it("retains legacy search-panel actions outside workspace mode", () => {
    const onOpenArtifact = vi.fn();
    const onOpenSearchPanel = vi.fn();
    act(() => root.render(<StreamingLane
      conversationRun={{ ...run, artifacts: [searches[0]] }} isProcessing
      onOpenArtifact={onOpenArtifact} onOpenSearchPanel={onOpenSearchPanel}
      stripResumeEditMarkdown={(content) => content} onResponseTypewriterComplete={vi.fn()}
    />));
    act(() => vi.advanceTimersByTime(960));
    expect(container.textContent).toContain("招聘结果 1");
    const open = [...container.querySelectorAll("p")].find((item) => item.textContent === "点击查看完整结果列表");
    expect(open).toBeTruthy();
    act(() => open!.click());
    expect(onOpenSearchPanel).toHaveBeenCalledTimes(1);
    expect(onOpenSearchPanel).toHaveBeenCalledWith(searches[0].payload);
    expect(onOpenArtifact).not.toHaveBeenCalled();
  });
});
