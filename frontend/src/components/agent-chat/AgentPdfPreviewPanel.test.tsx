// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Keep real resume, Markdown and diff rendering without PDF workers or network calls.
vi.mock("@/components/PDFEditor", () => ({
  PDFViewerSelector: ({ scale }: { scale: number }) => <div data-testid="pdf-viewer" data-scale={scale} />,
}));
vi.mock("@/pages/Workspace/v2/constants/schoolLogos", () => ({ getSchoolLogoUrl: () => undefined }));
vi.mock("@/services/resumeStorage", () => ({ saveResume: vi.fn(async () => ({})) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() } }));

import AgentPdfPreviewPanel, { type WorkspaceArtifact, type WorkspaceSearchPayload } from "./AgentPdfPreviewPanel";
import { ResumeProvider, useResumeContext, type PendingPatch } from "@/contexts/ResumeContext";
import type { ResumeData } from "@/pages/Workspace/v2/types";
import { getReportDocument } from "@/utils/reportArtifact";
import { saveResume } from "@/services/resumeStorage";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BASE_PROPS = {
  resumeName: "李四", pdfBlob: null, loading: false, error: null,
  onRerender: vi.fn(), onClose: vi.fn(),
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
const DIAGNOSIS = {
  details: {
    overall_evaluation: "经历完整，建议补充量化成果", strengths: ["技术方向明确"],
    issues: { must_fix: ["补充任职日期"], should_fix: ["缺少项目规模"], optional: ["精简描述"] },
  },
};
const SUGGESTIONS = [
  { title: "突出项目成果", original: "负责开发", recommendation: "明确个人贡献", proposed: "交付协作功能", evidence: "已有项目经历", requires_facts: [] },
  { title: "补充项目规模", original: "参与项目", recommendation: "补充用户数量", evidence: "缺少规模数据", requires_facts: ["用户数量"] },
];
const REPORT_MARKDOWN = "# 经历诊断\n\n经历完整，建议补充量化成果。\n\n## 技能\n\n- **保留真实事实**\n\n| 模块 | 建议 |\n| --- | --- |\n| 项目 | 补充规模 |";
const REPORT = { report_title: "经历诊断报告", report_markdown: REPORT_MARKDOWN, preview_lines: ["摘要"] };
const ARTIFACTS: WorkspaceArtifact[] = [
  { id: "turn:1/diagnosis", kind: "diagnosis", title: "首次诊断", payload: DIAGNOSIS },
  { id: "turn 2 diagnosis", kind: "diagnosis", title: "岗位诊断", badge: "78", payload: REPORT },
];
const PATCH: PendingPatch = {
  patch_id: "patch-1", message_id: "message-1", paths: ["basic.title"],
  before: { "basic.title": "前端工程师" }, after: { "basic.title": "高级前端工程师" },
  summary: "明确求职方向", status: "pending",
};
const SECOND_PATCH: PendingPatch = {
  ...PATCH, patch_id: "patch-2", before: PATCH.after, after: { "basic.title": "资深前端工程师" }, summary: "补充职级",
};
const observe = vi.fn();
const disconnect = vi.fn();

// The helper is shared with the conversation stack, including report-only events.
describe("getReportDocument", () => {
  it.each(["diagnosis", "suggestions"] as const)("extracts %s reports from root, details and envelopes without dashboard fields", (kind) => {
    for (const payload of [REPORT, { details: REPORT }, { payload: REPORT }, { payload: { details: REPORT } }, { payload: { payload: REPORT } }]) {
      expect(getReportDocument(payload, kind)).toEqual({ title: REPORT.report_title, markdown: REPORT_MARKDOWN, previewLines: ["摘要"] });
    }
  });

  it("preserves provided Markdown whitespace for faithful copy and download", () => {
    const markdown = `\n${REPORT_MARKDOWN}\n\n`;
    expect(getReportDocument({ report_markdown: markdown }, "diagnosis").markdown).toBe(markdown);
  });

  it("prefers explicit previews and cleans at most four Markdown fallback lines", () => {
    const markdown = "# 报告\n\n- **优势**\n> [证据](https://example.com)\n`行动`\n第五行";
    expect(getReportDocument({ report_markdown: markdown }, "diagnosis").previewLines).toEqual(["报告", "优势", "证据", "行动"]);
    expect(getReportDocument({ report_markdown: markdown, preview_lines: ["显式摘要", 5, "", "二", "三", "四", "五"] }, "diagnosis").previewLines).toEqual(["显式摘要", "二", "三", "四"]);
  });

  it("synthesizes meaningful legacy diagnosis and suggestions instead of serializing objects", () => {
    const diagnosis = getReportDocument(DIAGNOSIS, "diagnosis");
    expect(diagnosis.title).toBe("简历诊断报告");
    for (const text of ["经历完整", "技术方向明确", "补充任职日期", "缺少项目规模", "精简描述"]) expect(diagnosis.markdown).toContain(text);
    const suggestions = getReportDocument({ payload: { suggestions: SUGGESTIONS } }, "suggestions");
    expect(suggestions.title).toBe("修改建议清单");
    for (const text of ["突出项目成果", "负责开发", "明确个人贡献", "交付协作功能", "已有项目经历", "需补充真实细节", "用户数量"]) expect(suggestions.markdown).toContain(text);
    expect(suggestions.previewLines).toEqual(["突出项目成果", "补充项目规模"]);
  });

  it("ignores malformed external fields and falls back to usable root fields", () => {
    const document = getReportDocument({ payload: { report_title: {}, report_markdown: 5, preview_lines: [null], suggestions: [null, {}] }, ...REPORT }, "suggestions");
    expect(document.markdown).toBe(REPORT_MARKDOWN);
    expect(document.title).toBe(REPORT.report_title);
    expect(getReportDocument({ details: { strengths: [3, {}], issues: null } }, "diagnosis").markdown).toContain("暂无报告正文");
  });
});

describe("AgentPdfPreviewPanel · live resume and on-demand readers", () => {
  let container: HTMLDivElement;
  let root: Root;
  const button = (label: string) => Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((item) => item.textContent?.trim() === label)!;
  const panel = (id: string) => Array.from(container.querySelectorAll<HTMLElement>("[data-artifact-id]")).find((item) => item.dataset.artifactId === id)!;
  const reader = () => container.querySelector<HTMLElement>("[data-report-reader]")!;
  const quoteButton = () => container.querySelector<HTMLButtonElement>('[data-testid="quote-to-chat-btn"]');
  const openArtifact = (label: string) => {
    act(() => Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((item) => /^产物 \d+$/.test(item.textContent || ""))!.click());
    act(() => button(label).click());
  };
  const selectText = (start: Node, startOffset = 0, end = start, endOffset = end.textContent!.length) => {
    act(() => {
      const range = document.createRange();
      range.setStart(start, startOffset);
      range.setEnd(end, endOffset);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe = observe; disconnect = disconnect; });
    localStorage.setItem("app-language", "zh");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    window.getSelection()?.removeAllRanges();
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([undefined, null, "resume-live"])("starts on the live resume for selection %s, never the first secondary artifact", (activeArtifactId) => {
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} resumeData={RESUME} activeArtifactId={activeArtifactId} />));
    expect(panel("resume-live").hidden).toBe(false);
    expect(panel("resume-live").textContent).toContain("张三");
    expect(panel(ARTIFACTS[0].id).hidden).toBe(true);
    expect(reader()).toBeNull();
    expect(container.querySelector('[role="tablist"], [role="tab"]')).toBeNull();
    expect(container.querySelector('nav[aria-label="产物列表"]')).toBeNull();
    expect(button("← 返回简历")).toBeUndefined();
  });

  it("uses a supplied live resume and has an empty home when only reports exist", () => {
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} />));
    expect(panel("resume-live").hidden).toBe(false);
    expect(container.textContent).toContain("暂无产物");
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={[...ARTIFACTS, { id: "resume-live", kind: "resume", title: "我的简历", payload: RESUME }]} />));
    expect(panel("resume-live").textContent).toContain("张三");
    expect(container.querySelectorAll('[data-artifact-id="resume-live"]')).toHaveLength(1);
  });

  it("opens exact same-kind IDs from normal buttons and returns home without tabs", () => {
    const onSelectArtifact = vi.fn();
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} resumeData={RESUME} onSelectArtifact={onSelectArtifact} />));
    openArtifact("岗位诊断78");
    expect(onSelectArtifact).toHaveBeenLastCalledWith("turn 2 diagnosis");
    expect(panel("turn 2 diagnosis").hidden).toBe(false);
    expect(reader().textContent).toContain("经历完整");
    expect(container.querySelector('nav[aria-label="产物列表"]')).toBeNull();
    expect(container.querySelector("h3")?.textContent).toBe("经历诊断报告");
    act(() => button("← 返回简历").click());
    expect(onSelectArtifact).toHaveBeenLastCalledWith("resume-live");
    expect(panel("resume-live").hidden).toBe(false);
    expect(reader()).toBeNull();
  });

  it("keeps controlled IDs authoritative including null, reorder, removal and return", () => {
    const onSelectArtifact = vi.fn();
    const props = { ...BASE_PROPS, artifacts: ARTIFACTS, resumeData: RESUME, onSelectArtifact };
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId={null} />));
    openArtifact("首次诊断");
    expect(onSelectArtifact).toHaveBeenLastCalledWith(ARTIFACTS[0].id);
    expect(panel("resume-live").hidden).toBe(false);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId="turn 2 diagnosis" />));
    act(() => button("← 返回简历").click());
    expect(onSelectArtifact).toHaveBeenLastCalledWith("resume-live");
    expect(panel("turn 2 diagnosis").hidden).toBe(false);
    act(() => root.render(<AgentPdfPreviewPanel {...props} artifacts={[...ARTIFACTS].reverse()} activeArtifactId="turn 2 diagnosis" />));
    expect(panel("turn 2 diagnosis").hidden).toBe(false);
    act(() => root.render(<AgentPdfPreviewPanel {...props} artifacts={ARTIFACTS.slice(0, 1)} activeArtifactId="turn 2 diagnosis" />));
    expect(panel("resume-live").hidden).toBe(false);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId="missing" />));
    expect(panel("resume-live").hidden).toBe(false);
  });

  it("preserves legacy controlled and uncontrolled activeTab callbacks without legacy dashboards", () => {
    const onTabChange = vi.fn();
    const props = { ...BASE_PROPS, resumeData: RESUME, diagnosisArtifact: DIAGNOSIS, suggestionsArtifact: { suggestions: SUGGESTIONS }, onTabChange };
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    openArtifact("修改建议");
    expect(onTabChange).toHaveBeenLastCalledWith("suggestions");
    expect(reader().textContent).toContain("交付协作功能");
    expect(button("全部按建议修改")).toBeUndefined();
    act(() => button("← 返回简历").click());
    expect(onTabChange).toHaveBeenLastCalledWith("resume");
    expect(panel("resume").hidden).toBe(false);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeTab="diagnosis" />));
    act(() => button("← 返回简历").click());
    expect(panel("diagnosis").hidden).toBe(false);
    expect(reader().textContent).toContain("补充任职日期");
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeTab="resume" />));
    expect(panel("resume").hidden).toBe(false);
  });

  it.each([
    { loading: false, error: null, progress: undefined, status: "PDF 尚未生成", retry: "生成 PDF" },
    { loading: true, error: null, progress: "正在排版", status: "正在排版", retry: null },
    { loading: false, error: "编译失败", progress: undefined, status: "PDF 暂不可用，简历内容已保留", retry: "点击重试" },
  ])("renders the real structured fallback while PDF status is $status", ({ loading, error, progress, status, retry }) => {
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} loading={loading} error={error} progress={progress} />));
    const article = container.querySelector('article[aria-label="简历结构化预览"]')!;
    for (const text of ["张三", "前端工程师", "示例大学", "计算机科学", "主修数据结构", "正式科技", "交付企业应用", "实习科技", "编写自动化测试", "协作平台", "实现多人协作", "TypeScript", "React"]) expect(article.textContent).toContain(text);
    expect(article.querySelector("script, [onerror]")).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain(status);
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBeNull();
    if (retry) {
      act(() => button(retry).click());
      expect(BASE_PROPS.onRerender).toHaveBeenCalledTimes(1);
    } else expect(container.querySelector('[role="status"] button')).toBeNull();
  });

  it("preserves the PDF mount and zoom across report return and conceal", () => {
    const props = { ...BASE_PROPS, artifacts: ARTIFACTS, resumeData: RESUME, pdfBlob: new Blob(["pdf"]), onSave: vi.fn() };
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    const viewer = container.querySelector<HTMLElement>('[data-testid="pdf-viewer"]')!;
    expect(viewer).not.toBeNull();
    expect(observe).toHaveBeenLastCalledWith(panel("resume-live"));
    act(() => container.querySelector<HTMLButtonElement>('button[title="放大"]')!.click());
    const scale = viewer.dataset.scale;
    expect(Number(scale)).toBeGreaterThan(0.5);
    openArtifact("首次诊断");
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(viewer.closest<HTMLElement>("[data-artifact-id]")?.hidden).toBe(true);
    for (const title of ["保存简历", "下载 PDF", "刷新预览", "放大"]) expect(container.querySelector(`button[title="${title}"]`)).toBeNull();
    act(() => button("← 返回简历").click());
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBe(viewer);
    expect(viewer.dataset.scale).toBe(scale);
    act(() => root.render(<AgentPdfPreviewPanel {...props} concealed />));
    expect(container.querySelector("aside")!.className).toContain("hidden");
    expect(disconnect).toHaveBeenCalledTimes(2);
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBe(viewer);
    expect(viewer.dataset.scale).toBe(scale);
    expect(observe).toHaveBeenCalledTimes(3);
  });

  it("never uses the current PDF for another resume artifact", () => {
    const otherResume = { ...RESUME, id: "resume-2", basic: { ...RESUME.basic, name: "王五" } };
    const artifacts: WorkspaceArtifact[] = [{ id: "other", kind: "resume", title: "另一份简历", payload: otherResume }];
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={artifacts} resumeData={RESUME} pdfBlob={new Blob(["pdf"])} />));
    const viewer = panel("resume-live").querySelector('[data-testid="pdf-viewer"]');
    openArtifact("另一份简历");
    expect(panel("other").textContent).toContain("王五");
    expect(panel("other").querySelector('[data-testid="pdf-viewer"]')).toBeNull();
    expect(container.querySelector<HTMLButtonElement>('button[title="下载 PDF"]')?.disabled).toBe(true);
    act(() => button("← 返回简历").click());
    expect(panel("resume-live").querySelector('[data-testid="pdf-viewer"]')).toBe(viewer);
  });

  it("keeps standalone loading, error, close and optional conceal controls", () => {
    const onToggleConceal = vi.fn();
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} loading progress="正在排版" onToggleConceal={onToggleConceal} />));
    expect(container.textContent).toContain("正在排版");
    act(() => container.querySelector<HTMLButtonElement>('button[title="收起预览"]')!.click());
    expect(onToggleConceal).toHaveBeenCalledTimes(1);
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} error="编译失败" />));
    expect(container.textContent).toContain("编译失败");
    expect(container.querySelector('button[title="收起预览"]')).toBeNull();
    act(() => button("点击重试").click());
    expect(BASE_PROPS.onRerender).toHaveBeenCalledTimes(1);
    act(() => container.querySelector<HTMLButtonElement>('button[title="关闭预览"]')!.click());
    expect(BASE_PROPS.onClose).toHaveBeenCalledTimes(1);
  });

  it("reports save pending, success and failure without closing the preview", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const props = { ...BASE_PROPS, resumeData: RESUME, onSave };
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    act(() => container.querySelector<HTMLButtonElement>('button[title="保存简历"]')!.click());
    expect(button("保存中").disabled).toBe(true);
    await act(async () => finish());
    expect(button("已保存")).toBeDefined();
    expect(BASE_PROPS.onClose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2000));
    act(() => root.render(<AgentPdfPreviewPanel {...props} onSave={vi.fn().mockRejectedValue(new Error("save failed"))} />));
    await act(async () => container.querySelector<HTMLButtonElement>('button[title="保存简历"]')!.click());
    expect(button("保存失败")).toBeDefined();
  });

  it("opens the full editor from the toolbar in both locales and hides the entry without a handler", () => {
    const onGoEditor = vi.fn();
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} onGoEditor={onGoEditor} />));
    act(() => button("去编辑器精排").click());
    expect(onGoEditor).toHaveBeenCalledTimes(1);

    localStorage.setItem("app-language", "en");
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} onGoEditor={onGoEditor} />));
    act(() => button("Edit in Studio").click());
    expect(onGoEditor).toHaveBeenCalledTimes(2);

    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} />));
    expect(button("Edit in Studio")).toBeUndefined();
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} onGoEditor={onGoEditor} artifacts={ARTIFACTS} activeArtifactId="turn 2 diagnosis" />));
    expect(button("Edit in Studio")).toBeUndefined();
  });

  it("renders report-only payloads as ordinary GFM Markdown, not resume or diagnosis cards", () => {
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} activeArtifactId="turn 2 diagnosis" />));
    expect(reader().querySelector("h1")?.textContent).toBe("经历诊断");
    expect(reader().querySelector("strong")?.textContent).toBe("保留真实事实");
    expect(reader().querySelector("table")?.textContent).toContain("补充规模");
    expect(reader().querySelector("button, [data-report-artifact-card]")).toBeNull();
    expect(button("查看修改建议")).toBeUndefined();
  });

  it.each(["direct", "event"])("renders a legacy %s suggestions payload as a Markdown document", (shape) => {
    const payload = shape === "event" ? { type: "resume_suggestions", payload: { suggestions: SUGGESTIONS } } : { suggestions: SUGGESTIONS };
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={[{ id: "suggestions", kind: "suggestions", title: "本轮建议", payload }]} activeArtifactId="suggestions" />));
    expect(reader().querySelectorAll("h2")).toHaveLength(2);
    for (const text of ["突出项目成果", "交付协作功能", "已有项目经历", "用户数量"]) expect(reader().textContent).toContain(text);
  });

  it("copies the actual Markdown and honestly reports clipboard failures or unavailability", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} activeArtifactId="turn 2 diagnosis" />));
    await act(async () => button("复制").click());
    expect(writeText).toHaveBeenCalledWith(REPORT_MARKDOWN);
    expect(container.querySelector('[role="status"]')?.textContent).toBe("已复制 Markdown");
    writeText.mockRejectedValueOnce(new Error("denied"));
    await act(async () => button("复制").click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("复制失败");
    vi.stubGlobal("navigator", {});
    await act(async () => button("复制").click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("复制失败");
  });

  it("downloads actual Markdown with a sanitized filename and cleans up browser resources", async () => {
    const createObjectURL = vi.fn().mockReturnValue("blob:report");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", class extends URL { static createObjectURL = createObjectURL; static revokeObjectURL = revokeObjectURL; });
    let link!: HTMLAnchorElement;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { link = this; });
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} diagnosisArtifact={{ ...REPORT, report_title: '诊断/报告:*?"<>|\\' }} activeTab="diagnosis" />));
    act(() => button("下载 .md").click());
    expect(link.download).toMatch(/^诊断-报告-+\.md$/);
    expect(link.isConnected).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe("text/markdown;charset=utf-8");
    const content = await new Promise((resolve) => { const file = new FileReader(); file.onload = () => resolve(file.result); file.readAsText(blob); });
    expect(content).toBe(REPORT_MARKDOWN);
    createObjectURL.mockImplementationOnce(() => { throw new Error("unavailable"); });
    act(() => button("下载 .md").click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("下载失败");
  });

  it("quotes an actual reader DOM range once and preserves it through pointer focus changes", () => {
    const onQuoteToChat = vi.fn();
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} activeArtifactId="turn 2 diagnosis" onQuoteToChat={onQuoteToChat} />));
    const text = reader().querySelector("p")!.firstChild!;
    selectText(text, 0, text, 4);
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} activeArtifactId="turn 2 diagnosis" onQuoteToChat={(text) => onQuoteToChat(text)} />));
    const quote = quoteButton()!;
    expect(quote.textContent).toBe("引用到对话");
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    act(() => {
      quote.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
      quote.dispatchEvent(down);
      window.getSelection()?.removeAllRanges();
      quote.click();
    });
    expect(down.defaultPrevented).toBe(true);
    expect(onQuoteToChat).toHaveBeenCalledTimes(1);
    expect(onQuoteToChat).toHaveBeenCalledWith("经历完整");
    expect(quoteButton()).toBeNull();
    expect(window.getSelection()?.rangeCount).toBe(0);
  });

  it("rejects short, outside and cross-boundary selections, and ignores selections without a handler", () => {
    const props = { ...BASE_PROPS, artifacts: ARTIFACTS, activeArtifactId: "turn 2 diagnosis", onQuoteToChat: vi.fn() };
    act(() => root.render(<AgentPdfPreviewPanel {...props} />));
    const inside = reader().querySelector("p")!.firstChild!;
    selectText(inside, 0, inside, 1);
    expect(quoteButton()).toBeNull();
    const outside = container.querySelector("h2")!.firstChild!;
    selectText(outside);
    expect(quoteButton()).toBeNull();
    selectText(outside, 0, inside, 4);
    expect(quoteButton()).toBeNull();
    const afterReader = document.createTextNode("阅读器外部文字");
    container.appendChild(afterReader);
    selectText(inside, 0, afterReader);
    expect(quoteButton()).toBeNull();
    afterReader.remove();
    selectText(inside, 0, inside, 4);
    expect(quoteButton()).not.toBeNull();
    selectText(outside);
    expect(quoteButton()).toBeNull();
    act(() => root.render(<AgentPdfPreviewPanel {...props} onQuoteToChat={undefined} />));
    selectText(inside, 0, inside, 4);
    expect(quoteButton()).toBeNull();
  });

  it("clears stale quotes on artifact changes, return and conceal without reviving them on reveal", () => {
    const props = { ...BASE_PROPS, artifacts: ARTIFACTS, onQuoteToChat: vi.fn() };
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId="turn 2 diagnosis" />));
    selectText(reader().querySelector("p")!.firstChild!);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId={ARTIFACTS[0].id} />));
    expect(quoteButton()).toBeNull();
    selectText(reader().querySelector("p")!.firstChild!);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId={ARTIFACTS[0].id} concealed />));
    expect(quoteButton()).toBeNull();
    expect(window.getSelection()?.rangeCount).toBe(0);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId={ARTIFACTS[0].id} />));
    act(() => document.dispatchEvent(new Event("selectionchange")));
    expect(quoteButton()).toBeNull();
    selectText(reader().querySelector("p")!.firstChild!);
    act(() => root.render(<AgentPdfPreviewPanel {...props} activeArtifactId={null} />));
    expect(quoteButton()).toBeNull();
  });

  it("renders every turn diff and still supports a single legacy patch and search summary", () => {
    const search: WorkspaceSearchPayload = { query: "前端职位", searchTime: "10:30", results: [{ title: "前端工程师招聘", url: "https://example.com/jobs", source: "示例公司" }] };
    const artifacts: WorkspaceArtifact[] = [
      { id: "diff", kind: "diff", title: "本轮修改", payload: [PATCH, SECOND_PATCH] },
      { id: "search", kind: "search", title: "岗位搜索", payload: search },
    ];
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={artifacts} activeArtifactId="diff" />));
    for (const text of ["明确求职方向", "补充职级", "高级前端工程师", "资深前端工程师", "应用", "拒绝"]) expect(panel("diff").textContent).toContain(text);
    expect(button("撤销修改")).toBeUndefined();
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={[{ ...artifacts[0], payload: PATCH }]} activeArtifactId="diff" />));
    expect(panel("diff").textContent).not.toContain("补充职级");
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={artifacts} activeArtifactId="search" />));
    for (const text of ["搜索摘要", "前端工程师招聘", "示例公司", "10:30"]) expect(panel("search").textContent).toContain(text);
    for (const title of ["保存简历", "下载 PDF", "刷新预览", "放大"]) expect(container.querySelector(`button[title="${title}"]`)).toBeNull();
  });

  it("resolves current patch statuses, expands applied diffs and undoes an atomic chronological batch", () => {
    let context!: ReturnType<typeof useResumeContext>;
    function CaptureContext() { context = useResumeContext(); return null; }
    const artifacts: WorkspaceArtifact[] = [{ id: "diff", kind: "diff", title: "本轮修改", payload: [PATCH, SECOND_PATCH] }];
    act(() => root.render(<ResumeProvider><CaptureContext /><AgentPdfPreviewPanel {...BASE_PROPS} artifacts={artifacts} activeArtifactId="diff" /></ResumeProvider>));
    act(() => {
      context.setResume(RESUME);
      context.receiveAppliedPatch(PATCH);
      context.receiveAppliedPatch(SECOND_PATCH);
    });
    expect(panel("diff").textContent?.match(/已应用/g)).toHaveLength(2);
    expect(panel("diff").textContent?.match(/修改前/g)).toHaveLength(2);
    expect(panel("diff").textContent?.match(/修改后/g)).toHaveLength(2);
    expect(panel("diff").textContent).toContain("前端工程师");
    expect(panel("diff").textContent).toContain("资深前端工程师");
    expect(button("撤销修改")).toBeDefined();
    act(() => button("撤销修改").click());
    expect(context.resume?.basic.title).toBe(RESUME.basic.title);
    expect(context.pendingPatches.map((patch) => patch.status)).toEqual(["undone", "undone"]);
    expect(saveResume).toHaveBeenCalledTimes(1);
    expect(button("撤销修改")).toBeUndefined();
    expect(panel("diff").textContent?.match(/已撤销/g)).toHaveLength(2);
  });

  it("localizes the workspace chrome and balances the desktop split", () => {
    localStorage.setItem("app-language", "en");
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} artifacts={ARTIFACTS} resumeData={RESUME} activeArtifactId="turn 2 diagnosis" />));
    expect(container.querySelector("h2")?.textContent).toBe("Resume Workspace");
    expect(container.querySelector("aside")!.className).toContain("lg:w-[48%] xl:w-[50%]");
    expect(button("← Back to resume")).toBeDefined();
    expect(button("Copy")).toBeDefined();
    expect(button("Download .md")).toBeDefined();
    act(() => Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((item) => /^Artifacts \d+$/.test(item.textContent || ""))!.click());
    expect(container.querySelector('nav[aria-label="Artifact list"]')).not.toBeNull();

    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} error="编译失败" />));
    expect(container.querySelector('[role="status"]')?.textContent).toContain("PDF preview unavailable, resume content preserved");
    act(() => root.render(<AgentPdfPreviewPanel {...BASE_PROPS} resumeData={RESUME} />));
    expect(container.querySelector('[role="status"]')?.textContent).toContain("PDF not rendered yet, structured content shown below");
    expect(button("Render PDF")).toBeDefined();
  });
});
