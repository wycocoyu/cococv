// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Keep real resume rendering and artifact actions, without PDF workers or logo HTTP requests.
vi.mock("@/components/PDFEditor", () => ({
  PDFViewerSelector: ({ scale }: { scale: number }) => <div data-testid="pdf-viewer" data-scale={scale} />,
}));
vi.mock("@/pages/Workspace/v2/constants/schoolLogos", () => ({
  getSchoolLogoUrl: () => undefined,
}));

import AgentPdfPreviewPanel from "./AgentPdfPreviewPanel";
import type { ResumeData } from "@/pages/Workspace/v2/types";
import type { ResumeDiagnosisStructuredData, ResumeSuggestion } from "@/types/resumeDiagnosis";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const BASE_PROPS = {
  resumeName: "李四",
  pdfBlob: null,
  loading: false,
  error: null,
  onRerender: vi.fn(),
  onClose: vi.fn(),
};

const RESUME: ResumeData = {
  id: "resume-1", title: "求职简历", createdAt: "", updatedAt: "", templateId: null,
  basic: { name: "张三", title: "前端工程师", email: "zhang@example.com", phone: "", location: "上海" },
  education: [{ id: "edu-1", school: "示例大学", major: "计算机科学", degree: "本科", startDate: "2018", endDate: "2022", description: "<p>主修数据结构</p>" }],
  workExperience: [{ id: "work-1", company: "正式科技", position: "软件工程师", date: "2022 - 2025", details: "<p>交付企业应用</p>" }],
  experience: [{ id: "intern-1", company: "实习科技", position: "研发实习生", date: "2021", details: "<p>编写自动化测试</p>" }],
  projects: [{ id: "project-1", name: "协作平台", role: "核心开发", date: "2024", visible: true, description: "<p>实现多人协作</p>" }],
  skillContent: '<p>熟悉 <strong>TypeScript</strong> 与 React</p><img src="x" onerror="alert(1)"><script>alert(1)</script>',
  openSource: [], awards: [], customData: {}, selfEvaluation: "",
  activeSection: "basic", draggingProjectId: null, menuSections: [], globalSettings: {},
};

const SUGGESTIONS: ResumeSuggestion[] = [
  {
    suggestion_id: "s-1", assessment_id: "a-1", section: "experience", severity: "warning",
    title: "突出项目成果", original: "负责开发", recommendation: "明确个人贡献", proposed: "交付协作功能",
    evidence: "已有项目经历", requires_facts: [], status: "proposed",
  },
  {
    suggestion_id: "s-2", assessment_id: "a-1", section: "projects", severity: "suggestion",
    title: "补充项目规模", original: "参与项目", recommendation: "补充用户数量",
    evidence: "缺少规模数据", requires_facts: ["用户数量"], status: "needs_fact",
  },
];

const DIAGNOSIS: ResumeDiagnosisStructuredData = {
  type: "resume_diagnosis", status: "success", tool: "cv_analyzer_agent",
  resume: { id: "resume-1", name: "张三", updated_at: "", language: "zh" },
  summary: { overall_score: 78, screening_score: 80, content_score: 75, quality_score: 76, interview_score: 79, competitiveness_score: 70, matching_score: 72 },
  details: {
    overall_evaluation: "经历完整，建议补充量化成果", strengths: ["技术方向明确"],
    issues: { must_fix: [], should_fix: ["缺少项目规模"], optional: [] },
    dimensions: {
      content: { score: 75, description: "内容可继续完善", action_label: "查看修改建议", action_message: "查看这次诊断的修改建议" },
      interview: { score: 79, description: "面试准备充分", action_label: "查看面试指导", action_message: "查看面试指导" },
      matching: { score: 72, description: "匹配前端岗位", action_label: "查看投递方向", action_message: "查看投递方向" },
    },
    analysis_steps: [], actions: [], top_actions: [], next_steps: [],
  },
};

const observe = vi.fn();
const disconnect = vi.fn();

describe("AgentPdfPreviewPanel · Artifact Workspace", () => {
  let container: HTMLDivElement;
  let root: Root;

  const tab = (label: string) => Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((button) => button.textContent === label)!;
  const button = (label: string) => Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((item) => item.textContent?.trim() === label)!;
  const panel = (label: string) => document.getElementById(tab(label).getAttribute("aria-controls")!)!;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class {
      observe = observe;
      disconnect = disconnect;
    });
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("stays mounted with display:none when concealed (content preserved, visually hidden)", () => {
    act(() => {
      root.render(
        <AgentPdfPreviewPanel
          {...BASE_PROPS}
          concealed
          onToggleConceal={vi.fn()}
        />,
      );
    });

    const aside = container.querySelector("aside");
    expect(aside).not.toBeNull();
    // 内容仍在 DOM（标题/简历名保持挂载），只是视觉隐藏
    expect(container.textContent).toContain("简历 PDF 预览");
    expect(container.textContent).toContain("李四");
    // display:none（Tailwind hidden）在视觉与可访问性树上都隐藏，DOM 保留
    expect(aside!.className).toContain("hidden");
  });

  it("shows the conceal button only when a handler is provided and fires it on click", () => {
    const onToggleConceal = vi.fn();
    act(() => {
      root.render(
        <AgentPdfPreviewPanel {...BASE_PROPS} onToggleConceal={onToggleConceal} />,
      );
    });

    const aside = container.querySelector("aside")!;
    expect(aside.className).not.toContain("hidden");
    const button = container.querySelector<HTMLButtonElement>(
      'button[title="收起预览"]',
    );
    expect(button).not.toBeNull();
    act(() => button!.click());
    expect(onToggleConceal).toHaveBeenCalledTimes(1);

    // 不传回调则不渲染按钮（旧调用方零影响）
    act(() => {
      root.render(<AgentPdfPreviewPanel {...BASE_PROPS} />);
    });
    expect(
      container.querySelector('button[title="收起预览"]'),
    ).toBeNull();
  });

  it("switches uncontrolled tabs with pointer and keyboard, keeping active focus", () => {
    const onTabChange = vi.fn();
    act(() => root.render(
      <AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} diagnosisArtifact={DIAGNOSIS} suggestionsArtifact={{ suggestions: SUGGESTIONS }} onTabChange={onTabChange} />,
    ));
    expect(container.querySelector('[role="tablist"]')?.textContent).toBe("简历产物诊断报告修改建议");
    expect(container.querySelector("h2")?.textContent).toBe("简历工作台");
    expect(tab("简历产物").tabIndex).toBe(0);

    act(() => tab("诊断报告").click());
    expect(tab("诊断报告").getAttribute("aria-selected")).toBe("true");
    expect(panel("诊断报告").hidden).toBe(false);
    expect(panel("简历产物").hidden).toBe(true);
    expect(document.activeElement).toBe(tab("诊断报告"));

    for (const [key, label] of [["ArrowRight", "修改建议"], ["ArrowRight", "简历产物"], ["ArrowLeft", "修改建议"], ["Home", "简历产物"], ["End", "修改建议"]]) {
      act(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
      expect(document.activeElement).toBe(tab(label));
      expect(tab(label).getAttribute("aria-selected")).toBe("true");
      expect(tab(label).tabIndex).toBe(0);
      expect(onTabChange).toHaveBeenLastCalledWith(label === "修改建议" ? "suggestions" : "resume");
    }
  });

  it("respects controlled selection and falls back when the selected artifact disappears", () => {
    const onTabChange = vi.fn();
    const props = { ...BASE_PROPS, diagnosisArtifact: DIAGNOSIS, suggestionsArtifact: { suggestions: SUGGESTIONS }, onTabChange };
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeTab="resume" />));
    act(() => tab("诊断报告").click());
    expect(onTabChange).toHaveBeenLastCalledWith("diagnosis");
    expect(tab("简历产物").getAttribute("aria-selected")).toBe("true");
    expect(panel("诊断报告").hidden).toBe(true);

    act(() => root.render(<AgentPdfPreviewPanel {...props} activeTab="diagnosis" />));
    expect(panel("诊断报告").hidden).toBe(false);
    expect(document.activeElement).toBe(tab("诊断报告"));
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeTab="suggestions" />));
    expect(document.activeElement).toBe(tab("修改建议"));
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeTab="suggestions" suggestionsArtifact={null} />));
    expect(tab("修改建议")).toBeUndefined();
    expect(document.activeElement).toBe(tab("简历产物"));
    expect(tab("简历产物").getAttribute("aria-selected")).toBe("true");
    expect(panel("简历产物").hidden).toBe(false);
    expect(panel("简历产物").textContent).toContain("暂无简历产物");
  });

  it.each(["diagnosis", "suggestions"] as const)("omits unavailable optional tabs and falls back from %s", (activeTab) => {
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} activeTab={activeTab} />));
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(1);
    expect(tab("简历产物").getAttribute("aria-selected")).toBe("true");
    expect(container.textContent).toContain("简历 PDF 预览");
    expect(container.querySelector('button[title="保存简历"]')).toBeNull();
  });

  it.each([
    { state: "idle", loading: false, error: null, progress: undefined, status: "PDF 尚未生成", retry: "生成 PDF" },
    { state: "loading", loading: true, error: null, progress: "正在排版", status: "正在排版", retry: null },
    { state: "error", loading: false, error: "编译失败", progress: undefined, status: "PDF 暂不可用，简历内容已保留", retry: "点击重试" },
  ])("renders the real structured resume while PDF is $state", ({ loading, error, progress, status, retry }) => {
    const onRerender = vi.fn();
    act(() => root.render(
      <AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} loading={loading} error={error} progress={progress} onRerender={onRerender} />,
    ));
    const article = container.querySelector('article[aria-label="简历结构化预览"]')!;
    expect(article).not.toBeNull();
    for (const text of ["张三", "前端工程师", "示例大学", "计算机科学", "主修数据结构", "正式科技", "交付企业应用", "实习科技", "编写自动化测试", "协作平台", "实现多人协作", "TypeScript", "React"]) {
      expect(article.textContent).toContain(text);
    }
    expect(article.querySelector("script, [onerror]")).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain(status);
    expect(container.querySelector('[class*="min-h-[320px]"]')).toBeNull();
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBeNull();
    if (retry) {
      act(() => button(retry).click());
      expect(onRerender).toHaveBeenCalledTimes(1);
    } else {
      expect(container.querySelector('[role="status"] button')).toBeNull();
    }
  });

  it.each(["direct", "event"])("forwards real suggestion actions from the %s payload shape", (shape) => {
    const onArtifactAction = vi.fn();
    const suggestionsArtifact = shape === "event"
      ? { type: "resume_suggestions", payload: { suggestions: SUGGESTIONS } }
      : { suggestions: SUGGESTIONS };
    act(() => root.render(
      <AgentPdfPreviewPanel {...BASE_PROPS} suggestionsArtifact={suggestionsArtifact} onArtifactAction={onArtifactAction} />,
    ));
    expect(panel("简历产物").textContent).toContain("暂无简历产物");
    act(() => tab("修改建议").click());
    expect(panel("修改建议").textContent).toContain("突出项目成果");
    act(() => button("全部按建议修改").click());
    expect(onArtifactAction).toHaveBeenLastCalledWith("按照诊断建议帮我修改简历", { type: "apply_all" });
    act(() => button("帮我改这条").click());
    expect(onArtifactAction).toHaveBeenLastCalledWith("按建议第1条修改：突出项目成果", { type: "apply_suggestion", index: 1 });
    act(() => button("下一条").click());
    act(() => button("补充信息并修改").click());
    expect(onArtifactAction).toHaveBeenLastCalledWith("补充第2条建议需要的信息：补充项目规模", { type: "collect_facts", index: 2 });
  });

  it("renders diagnosis details and forwards view_suggestions", () => {
    const onArtifactAction = vi.fn();
    act(() => root.render(
      <AgentPdfPreviewPanel {...BASE_PROPS} diagnosisArtifact={DIAGNOSIS} activeTab="diagnosis" onArtifactAction={onArtifactAction} onSave={vi.fn()} />,
    ));
    expect(panel("诊断报告").hidden).toBe(false);
    expect(panel("诊断报告").textContent).toContain("经历完整，建议补充量化成果");
    act(() => button("查看修改建议").click());
    expect(onArtifactAction).toHaveBeenCalledWith("查看这次诊断的修改建议", { type: "view_suggestions" });
    for (const title of ["保存简历", "下载 PDF", "刷新预览", "放大"]) {
      expect(container.querySelector(`button[title="${title}"]`)).toBeNull();
    }
  });

  it("uses the PDF viewer when ready, preserving its mount and zoom across tabs and conceal", () => {
    const props = { ...BASE_PROPS, resumeData: RESUME, pdfBlob: new Blob(["pdf"]), diagnosisArtifact: DIAGNOSIS, onSave: vi.fn() };
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    const viewer = container.querySelector<HTMLElement>('[data-testid="pdf-viewer"]')!;
    expect(viewer).not.toBeNull();
    expect(container.querySelector('article[aria-label="简历结构化预览"]')).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenLastCalledWith(panel("简历产物"));
    act(() => container.querySelector<HTMLButtonElement>('button[title="放大"]')!.click());
    const scale = viewer.dataset.scale;
    expect(Number(scale)).toBeGreaterThan(0.5);

    act(() => tab("诊断报告").click());
    expect(disconnect).toHaveBeenCalledTimes(1);
    for (const title of ["保存简历", "下载 PDF", "刷新预览", "放大"]) {
      expect(container.querySelector(`button[title="${title}"]`)).toBeNull();
    }
    expect(viewer.closest('[role="tabpanel"]')?.hasAttribute("hidden")).toBe(true);
    act(() => tab("简历产物").click());
    expect(observe).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBe(viewer);
    expect(viewer.dataset.scale).toBe(scale);
    expect(container.querySelector('button[title="保存简历"]')).not.toBeNull();

    act(() => root.render(<AgentPdfPreviewPanel {...props} concealed />));
    expect(container.querySelector("aside")!.className).toContain("hidden");
    expect(disconnect).toHaveBeenCalledTimes(2);
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBe(viewer);
    expect(viewer.dataset.scale).toBe(scale);
    expect(observe).toHaveBeenCalledTimes(3);
  });
});
