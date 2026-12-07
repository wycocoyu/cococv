// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResumeDiffCard, ApplyAllPatchesBar } from "./ResumeDiffCard";
import * as ResumeContext from "@/contexts/ResumeContext";
import type { PendingPatch } from "@/contexts/ResumeContext";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const patch = (id: string, status: PendingPatch["status"] = "pending"): PendingPatch => ({
  patch_id: id,
  message_id: "current",
  paths: ["basic.email"],
  before: { "basic.email": "123456@qq.com" },
  after: { "basic.email": "example@cococv.cn" },
  summary: "更换更专业的联系邮箱",
  operation: "set",
  status,
});

function button(container: HTMLElement, label: string) {
  return [...container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label,
  );
}

function expectModernStyles(container: HTMLElement) {
  const classes = [...container.querySelectorAll("[class]")]
    .map((element) => element.getAttribute("class"))
    .join(" ");
  expect(classes).not.toMatch(/border-black|rounded-none|shadow-\[|translate-[xy]|border-2/);
  expect(container.firstElementChild?.classList.contains("rounded-2xl")).toBe(true);
}

function mockContext(canUndo = true) {
  const context = {
    resume: null,
    pendingPatches: [],
    patchAppliedAt: 0,
    setResume: vi.fn(),
    pushPatch: vi.fn(),
    receiveAppliedPatch: vi.fn(),
    applyPatch: vi.fn(),
    applyPatches: vi.fn(),
    rejectPatch: vi.fn(),
    undoPatch: vi.fn(),
    canUndoPatch: vi.fn(() => canUndo),
    supersedePendingPatches: vi.fn(),
    clearAllPatches: vi.fn(),
    restorePatches: vi.fn(),
    rebindCurrentPatches: vi.fn(),
  };
  vi.spyOn(ResumeContext, "useOptionalResumeContext").mockReturnValue(context);
  return context;
}

describe("ResumeDiffCard", () => {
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
    localStorage.removeItem("app-language");
    vi.restoreAllMocks();
  });

  it.each([false, true])("disables pending actions without a provider (collapsed: %s)", (collapsed) => {
    expect(() => act(() => {
      root.render(<ResumeDiffCard patch={patch("p1")} defaultCollapsed={collapsed} />);
    })).not.toThrow();
    expect(container.textContent).toContain("更换更专业的联系邮箱");
    expect(button(container, "应用")?.disabled).toBe(true);
    expect(button(container, "拒绝")?.disabled).toBe(true);
    expectModernStyles(container);

    if (collapsed) {
      const expand = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("看修改"));
      expect(expand?.disabled).toBe(false);
      act(() => expand!.click());
    }
    expect(container.textContent).toContain("123456@qq.com");
    expect(container.textContent).toContain("example@cococv.cn");
    expectModernStyles(container);
  });

  it.each([false, true])("preserves pending apply/reject callbacks (collapsed: %s)", (collapsed) => {
    const context = mockContext();
    act(() => root.render(<ResumeDiffCard patch={patch("p1")} defaultCollapsed={collapsed} />));
    act(() => button(container, "应用")!.click());
    act(() => button(container, "拒绝")!.click());
    expect(context.applyPatch).toHaveBeenCalledTimes(1);
    expect(context.applyPatch).toHaveBeenCalledWith("p1");
    expect(context.rejectPatch).toHaveBeenCalledTimes(1);
    expect(context.rejectPatch).toHaveBeenCalledWith("p1");
    expectModernStyles(container);
  });

  it("invokes explicit undo without a provider", () => {
    const onUndo = vi.fn();
    act(() => root.render(<ResumeDiffCard patch={patch("p1", "applied")} onUndo={onUndo} />));
    const undo = button(container, "撤销");
    expect(undo).toBeDefined();
    expect(undo?.type).toBe("button");
    expect(undo?.classList.contains("focus-visible:ring-2")).toBe(true);
    expectModernStyles(container);
    act(() => undo!.click());
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("localizes undo and undone in English", () => {
    localStorage.setItem("app-language", "en");
    const onUndo = vi.fn();
    act(() => root.render(<ResumeDiffCard patch={patch("p1", "applied")} onUndo={onUndo} />));
    act(() => button(container, "Undo")!.click());
    expect(onUndo).toHaveBeenCalledTimes(1);
    act(() => root.render(<ResumeDiffCard patch={patch("p1", "undone")} onUndo={onUndo} />));
    expect(container.textContent).toContain("Undone");
    expect(button(container, "Undo")).toBeUndefined();
  });

  it("uses context undo only when the applied patch is undoable", () => {
    const context = mockContext();
    act(() => root.render(<ResumeDiffCard patch={patch("p1", "applied")} />));
    expect(context.canUndoPatch).toHaveBeenCalledWith("p1");
    act(() => button(container, "撤销")!.click());
    expect(context.undoPatch).toHaveBeenCalledTimes(1);
    expect(context.undoPatch).toHaveBeenCalledWith("p1");

    context.canUndoPatch.mockReturnValue(false);
    act(() => root.render(<ResumeDiffCard patch={patch("p1", "applied")} />));
    expect(button(container, "撤销")).toBeUndefined();
  });

  it("prefers explicit undo over context undo", () => {
    const context = mockContext(false);
    const onUndo = vi.fn();
    act(() => root.render(<ResumeDiffCard patch={patch("p1", "applied")} onUndo={onUndo} />));
    act(() => button(container, "撤销")!.click());
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(context.undoPatch).not.toHaveBeenCalled();
  });

  it.each([
    ["applied", "已应用"],
    ["rejected", "已拒绝"],
    ["superseded", "已跳过"],
    ["undone", "已撤销"],
  ] as const)("renders modern, readable %s cards with no unavailable actions", (status, label) => {
    act(() => root.render(<ResumeDiffCard patch={patch("p1", status)} />));
    expect(container.textContent).toContain(label);
    expect(button(container, "撤销")).toBeUndefined();
    expect(button(container, "应用")).toBeUndefined();
    expect(button(container, "拒绝")).toBeUndefined();
    expectModernStyles(container);

    act(() => button(container, "展开")!.click());
    expect(container.textContent).toContain("123456@qq.com");
    expect(container.textContent).toContain("example@cococv.cn");
    expectModernStyles(container);
    act(() => button(container, "收起")!.click());
    expect(container.textContent).not.toContain("example@cococv.cn");
  });

  it.each(["pending", "rejected", "superseded", "undone"] as const)("never offers undo for %s, even with an explicit callback", (status) => {
    const onUndo = vi.fn();
    act(() => root.render(<ResumeDiffCard patch={patch("p1", status)} onUndo={onUndo} />));
    expect(button(container, "撤销")).toBeUndefined();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("preserves rich diff formatting and sanitizes unsafe HTML", () => {
    const richPatch: PendingPatch = {
      ...patch("rich"),
      summary: "改进 **项目描述**",
      paths: ["projects[0].description"],
      before: { "projects[0].description": '<p onclick="evil()">旧描述</p><iframe src="https://example.com"></iframe>' },
      after: { "projects[0].description": '<ul><li><strong onclick="evil()">新描述</strong></li></ul><script>evil()</script><img src=x onerror="evil()">' },
    };
    act(() => root.render(<ResumeDiffCard patch={richPatch} />));
    expect(container.querySelector("strong")?.textContent).toBe("项目描述");
    expect(container.querySelector(".diff-rich-content p")?.textContent).toBe("旧描述");
    expect(container.querySelector(".diff-rich-content ul li strong")?.textContent).toBe("新描述");
    expect(container.querySelector("script, img, iframe, [onclick], [onerror]")).toBeNull();
  });

  it("can expand long content and collapse back to the summary", () => {
    const longPatch = { ...patch("long"), after: { "basic.email": "Long content ".repeat(40) } };
    act(() => root.render(<ResumeDiffCard patch={longPatch} defaultCollapsed />));
    act(() => [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("看修改"))!.click());
    expect(container.querySelector(".max-h-48")).not.toBeNull();
    act(() => button(container, "展开全部")!.click());
    expect(container.querySelector(".max-h-48")).toBeNull();
    act(() => button(container, "收起卡片")!.click());
    expect(container.textContent).not.toContain("Long content");
    expectModernStyles(container);
  });

  it("ApplyAllPatchesBar degrades to null without a provider", () => {
    act(() => root.render(<ApplyAllPatchesBar patches={[patch("p1"), patch("p2")]} />));
    expect(container.textContent).toBe("");
  });

  it("applies only pending patches with a modern bulk action", () => {
    const context = mockContext();
    act(() => root.render(<ApplyAllPatchesBar patches={[patch("p1"), patch("p2"), patch("p3", "applied")]} />));
    const applyAll = container.querySelector("button")!;
    expect(applyAll.textContent).toContain("2");
    expect(applyAll.className).not.toMatch(/border-black|rounded-none|shadow-\[|translate-[xy]|border-2/);
    expect(applyAll.classList.contains("rounded-xl")).toBe(true);
    act(() => applyAll.click());
    expect(context.applyPatches).toHaveBeenCalledTimes(1);
    expect(context.applyPatches).toHaveBeenCalledWith(["p1", "p2"]);

    act(() => root.render(<ApplyAllPatchesBar patches={[patch("p1"), patch("p2", "applied")]} />));
    expect(container.textContent).toBe("");
  });
});
