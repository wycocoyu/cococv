// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportPaperArtifactCard } from "./ReportPaperArtifactCard";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("ReportPaperArtifactCard", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onOpen = vi.fn();

  beforeEach(() => {
    onOpen.mockClear();
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<ReportPaperArtifactCard title="简历诊断报告" previewLines={["一", "二", "三", "四", "不应显示"]} onOpen={onOpen} />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("opens on click with an accessible name and visible focus styling", () => {
    const card = container.querySelector<HTMLElement>("[data-report-artifact-card]")!;
    expect(card.getAttribute("role")).toBe("button");
    expect(card.getAttribute("aria-label")).toBe("简历诊断报告");
    expect(card.tabIndex).toBe(0);
    expect(card.className).toContain("focus-visible:ring-2");
    act(() => card.click());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it.each(["Enter", " "])("activates once and prevents default for %s", (key) => {
    const card = container.querySelector<HTMLElement>("[role=button]")!;
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    act(() => card.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);
    act(() => card.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("limits the paper preview to four lines and supports a custom subtitle", () => {
    expect(container.textContent).toContain("Markdown 报告 · 点击阅读");
    expect(container.querySelectorAll("p")).toHaveLength(4);
    expect(container.textContent).not.toContain("不应显示");
    act(() => root.render(<ReportPaperArtifactCard title="建议" subtitle="本轮建议" previewLines={[]} onOpen={onOpen} />));
    expect(container.textContent).toContain("本轮建议");
    expect(container.textContent).not.toContain("Markdown 报告 · 点击阅读");
  });

  it("localizes the default subtitle without overriding an explicit one", () => {
    localStorage.setItem("app-language", "en");
    act(() => root.render(<ReportPaperArtifactCard title="Diagnosis" previewLines={["一"]} onOpen={onOpen} />));
    expect(container.textContent).toContain("Markdown report · Click to read");
    act(() => root.render(<ReportPaperArtifactCard title="Diagnosis" subtitle="Custom" previewLines={[]} onOpen={onOpen} />));
    expect(container.textContent).toContain("Custom");
    expect(container.textContent).not.toContain("Markdown report · Click to read");
  });
});
