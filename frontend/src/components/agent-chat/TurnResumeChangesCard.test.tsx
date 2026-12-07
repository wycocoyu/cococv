// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PendingPatch } from "@/contexts/ResumeContext";
import { TurnResumeChangesCard } from "./TurnResumeChangesCard";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const patches: PendingPatch[] = ["basic.title", "education", "workExperience", "projects", "skillContent"].map((path, index) => ({
  patch_id: `p${index}`, message_id: "turn-1", paths: [path],
  before: { _raw: index === 1 ? "<p>12345</p>" : "<p>12</p>" },
  after: { _raw: index === 1 ? "<p>1</p>" : "<p>12345</p>" },
  summary: path, status: "applied",
}));

describe("TurnResumeChangesCard", () => {
  let container: HTMLDivElement;
  let root: Root;
  const button = (text: string) => [...container.querySelectorAll("button")].find((el) => el.textContent?.trim() === text)!;
  beforeEach(() => {
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); });

  it("aggregates formatted character deltas and limits rows to three until expanded", () => {
    act(() => root.render(<TurnResumeChangesCard patches={patches} onReview={vi.fn()} />));
    expect(container.querySelectorAll("[data-turn-resume-changes-card]")).toHaveLength(1);
    expect(container.textContent).toContain("已编辑 5 个模块");
    expect(container.querySelector('[aria-label="总字数变化"]')?.textContent).toBe("+12-4");
    expect(container.textContent).toContain("基本信息");
    expect(container.textContent).toContain("工作经历");
    expect(container.textContent).not.toContain("项目经历");
    act(() => button("再显示 2 个模块").click());
    expect(container.textContent).toContain("项目经历");
    expect(container.textContent).toContain("专业技能");
    expect(button("收起").getAttribute("aria-expanded")).toBe("true");
    act(() => button("收起").click());
    expect(container.textContent).not.toContain("专业技能");
  });

  it("counts full formatted text beyond preview truncation and handles an empty before side", () => {
    act(() => root.render(<TurnResumeChangesCard patches={[
      { ...patches[0], before: { _raw: "甲".repeat(1000) }, after: { _raw: `<p>${"乙".repeat(1500)}</p>` } },
      { ...patches[1], before: {}, after: { _raw: "新增" } },
    ]} onReview={vi.fn()} />));
    expect(container.querySelector('[aria-label="总字数变化"]')?.textContent).toBe("+502-0");
  });

  it("opens review, selects rows by patch ID, and undoes only on explicit click", () => {
    const onReview = vi.fn(), onSelectPatch = vi.fn(), onUndoTurn = vi.fn();
    act(() => root.render(<TurnResumeChangesCard patches={patches} {...{ onReview, onSelectPatch, onUndoTurn }} />));
    act(() => { button("审阅").click(); button("撤销").click(); });
    act(() => container.querySelector<HTMLButtonElement>('button span[title="education"]')!.closest("button")!.click());
    expect(onReview).toHaveBeenCalledTimes(1);
    expect(onUndoTurn).toHaveBeenCalledTimes(1);
    expect(onSelectPatch).toHaveBeenCalledWith("p1");
  });

  it("uses the module label for a single patch and falls back to review on row click", () => {
    const onReview = vi.fn();
    act(() => root.render(<TurnResumeChangesCard patches={[patches[0]]} onReview={onReview} />));
    expect(container.textContent).toContain("已编辑 基本信息");
    act(() => container.querySelector('span[title="basic.title"]')!.closest("button")!.click());
    expect(onReview).toHaveBeenCalledOnce();
    expect(button("撤销")).toBeUndefined();
    expect(container.querySelector("[aria-expanded]")).toBeNull();
  });

  it("shows the undone title and hides undo for non-applied or empty turns", () => {
    act(() => root.render(<TurnResumeChangesCard patches={patches.map((patch) => ({ ...patch, status: "undone" }))} onReview={vi.fn()} onUndoTurn={vi.fn()} />));
    expect(container.textContent).toContain("已撤销 5 个模块的修改");
    expect(button("撤销")).toBeUndefined();
    act(() => root.render(<TurnResumeChangesCard patches={[]} onReview={vi.fn()} />));
    expect(container.textContent).toBe("");
  });

  it("labels two projects edited in one turn with distinct summaries instead of duplicate 项目经历", () => {
    const projectPatches: PendingPatch[] = ["协作平台", "数据看板"].map((name, index) => ({
      patch_id: `project-${index}`, message_id: "turn-1", paths: [`projects[${index}].description`],
      before: { _raw: "旧" }, after: { _raw: `新${name}` },
      summary: `修改了 项目经历「${name}」的描述`, status: "applied",
    }));
    act(() => root.render(<TurnResumeChangesCard patches={projectPatches} onReview={vi.fn()} />));
    const labels = [...container.querySelectorAll<HTMLElement>("button span[title]")].map((item) => item.textContent);
    expect(labels).toEqual(["项目经历「协作平台」的描述", "项目经历「数据看板」的描述"]);
    expect(container.textContent).toContain("已编辑 2 个模块");
    expect(container.textContent).not.toContain("项目经历 / 项目经历");
  });

  it("maps raw summary paths and renders English chrome", () => {
    act(() => root.render(<TurnResumeChangesCard patches={[
      { ...patches[0], summary: "basic.summary", paths: ["basic.summary"] },
      { ...patches[1], summary: "新增了 自我评价", paths: ["selfEvaluation"] },
    ]} onReview={vi.fn()} />));
    expect([...container.querySelectorAll<HTMLElement>("button span[title]")].map((item) => item.textContent))
      .toEqual(["个人总结", "自我评价"]);

    localStorage.setItem("app-language", "en");
    act(() => root.render(<TurnResumeChangesCard patches={[{ ...patches[0], summary: "selfEvaluation", paths: ["selfEvaluation"] }]} onReview={vi.fn()} onUndoTurn={vi.fn()} />));
    expect(container.textContent).toContain("Edited Summary");
    expect(button("Review")).toBeDefined();
    expect(button("Undo")).toBeDefined();
  });
});
