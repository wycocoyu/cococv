import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { EyeOff, Minus, Plus, RefreshCw, X, Download, Save, Check, Loader2, Pencil } from "lucide-react";
import { PDFViewerSelector } from "@/components/PDFEditor";
import CustomScrollbar from "@/components/common/CustomScrollbar";
import { useLocale } from "@/contexts/LocaleContext";
import { DEFAULT_MENU_SECTIONS, type ResumeData } from "@/pages/Workspace/v2/types";
import { toBuilderResumeData } from "@/pages/Builder/adapter";
import { DEFAULT_TEMPLATE_SETTINGS } from "@/pages/Builder/settings";
import { ResumeRenderer } from "@/pages/Builder/templates/ResumeRenderer";
import type { ResumeDiagnosisStructuredData } from "@/types/resumeDiagnosis";
import type { AgentCardAction } from "@/services/agentStream";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getReportDocument } from "@/utils/reportArtifact";
import { ResumeDiffCard } from "./ResumeDiffCard";
import SearchSummary from "@/components/chat/SearchSummary";
import { useOptionalResumeContext, type PendingPatch } from "@/contexts/ResumeContext";

export type ArtifactTab = "resume" | "diagnosis" | "suggestions";
export type WorkspaceArtifactKind = ArtifactTab | "diff" | "search";
export interface WorkspaceArtifact {
  id: string;
  kind: WorkspaceArtifactKind;
  title: string;
  badge?: string;
  payload: unknown;
}
export type WorkspaceSearchPayload = React.ComponentProps<typeof SearchSummary>;

interface AgentPdfPreviewPanelProps {
  artifacts?: WorkspaceArtifact[];
  activeArtifactId?: string | null;
  onSelectArtifact?: (id: string) => void;
  onQuoteToChat?: (selectedText: string) => void;
  resumeName?: string;
  resumeData?: ResumeData | null;
  diagnosisArtifact?: ResumeDiagnosisStructuredData | Record<string, unknown> | null;
  suggestionsArtifact?: Record<string, unknown> | null;
  activeTab?: ArtifactTab;
  onTabChange?: (tab: ArtifactTab) => void;
  onArtifactAction?: (message: string, action?: AgentCardAction) => void;
  pdfBlob: Blob | null;
  loading: boolean;
  progress?: string;
  error?: string | null;
  onRerender: () => void;
  onClose: () => void;
  /** 保存当前预览的简历；返回 Promise 以便按钮呈现「保存中 / 已保存 / 保存失败」状态 */
  onSave?: () => Promise<void> | void;
  /** 打开完整工作台编辑器精排当前简历；不传则不渲染该按钮 */
  onGoEditor?: () => void;
  /** 刚应用优化：短暂高亮预览面板，引导视线看「结果在这更新」 */
  justUpdated?: boolean;
  /** 视觉隐藏但保持挂载渲染（display:none）：对话区看起来是纯聊天，
   *  PDF/缩放/滚动状态全保留，展开即时呈现，不重新渲染 */
  concealed?: boolean;
  /** 头部「收起预览」按钮回调；不传则不渲染该按钮 */
  onToggleConceal?: () => void;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;
const ZOOM_STEP = 0.25;
const BASE_PDF_WIDTH = 595;
const STRUCTURED_PREVIEW_SETTINGS = {
  ...DEFAULT_TEMPLATE_SETTINGS,
  template: "swiss-single" as const,
  margins: { top: 5, bottom: 5, left: 5, right: 5 },
};

export default function AgentPdfPreviewPanel({
  artifacts,
  activeArtifactId,
  onSelectArtifact,
  onQuoteToChat,
  resumeName,
  resumeData,
  diagnosisArtifact,
  suggestionsArtifact,
  activeTab,
  onTabChange,
  pdfBlob,
  loading,
  progress,
  error,
  onRerender,
  onClose,
  onSave,
  onGoEditor,
  justUpdated = false,
  concealed = false,
  onToggleConceal,
}: AgentPdfPreviewPanelProps) {
  const { locale, t } = useLocale();
  const isEn = locale === "en";
  const dynamicMode = artifacts !== undefined;
  const resumeContext = useOptionalResumeContext();
  const homeId = dynamicMode ? "resume-live" : "resume";
  const [localArtifactId, setLocalArtifactId] = useState<string>();
  const [artifactListOpen, setArtifactListOpen] = useState(false);
  const workspaceArtifacts = useMemo<WorkspaceArtifact[]>(() => {
    const items = artifacts ?? [
      ...(diagnosisArtifact ? [{ id: "diagnosis", kind: "diagnosis" as const, title: "诊断报告", payload: diagnosisArtifact }] : []),
      ...(suggestionsArtifact ? [{ id: "suggestions", kind: "suggestions" as const, title: "修改建议", payload: suggestionsArtifact }] : []),
    ];
    return items.some((artifact) => artifact.id === homeId && artifact.kind === "resume")
      ? items
      : [{ id: homeId, kind: "resume", title: "当前简历", payload: resumeData }, ...items];
  }, [artifacts, homeId, resumeData, diagnosisArtifact, suggestionsArtifact]);
  const requestedId = activeArtifactId !== undefined ? activeArtifactId : !dynamicMode && activeTab !== undefined ? activeTab : localArtifactId;
  const homeArtifact = workspaceArtifacts.find((artifact) => artifact.id === homeId)!;
  const selectedArtifact = workspaceArtifacts.find((artifact) => artifact.id === requestedId) ?? homeArtifact;
  const selectedId = selectedArtifact.id;
  const isResume = selectedArtifact.kind === "resume";
  const isSecondary = selectedId !== homeId;
  const workspaceId = useId();
  const isWorkspace = dynamicMode || resumeData !== undefined || diagnosisArtifact !== undefined || suggestionsArtifact !== undefined;
  const report = useMemo(() => selectedArtifact.kind === "diagnosis" || selectedArtifact.kind === "suggestions"
    ? getReportDocument(selectedArtifact.payload as Record<string, unknown>, selectedArtifact.kind)
    : null, [selectedArtifact]);
  const patches = selectedArtifact.kind === "diff"
    ? (Array.isArray(selectedArtifact.payload) ? selectedArtifact.payload : [selectedArtifact.payload]) as PendingPatch[]
    : [];
  const currentPatches = patches.map((patch) => resumeContext?.pendingPatches.find((current) => current.patch_id === patch.patch_id) ?? patch);
  const appliedPatchIds = currentPatches.filter((patch) => patch.status === "applied").map((patch) => patch.patch_id);
  const canUndo = appliedPatchIds.length > 0 && resumeContext?.canUndoPatches(appliedPatchIds);
  const resumePreviews = useMemo(() => {
    const resumes = workspaceArtifacts.filter((artifact) => artifact.kind === "resume");
    return new Map(resumes.map((artifact) => {
      const data = (artifact.payload as ResumeData | null | undefined) ?? resumeData;
      // The legacy PDF belongs to the current resume, not other resume artifacts.
      const blob = (resumeData ? data?.id === resumeData.id : artifact.id === homeId) ? pdfBlob : null;
      const structured = data && !blob ? toBuilderResumeData({
        ...data,
        // Builder's fallback section metadata omits full-time work experience.
        menuSections: data.menuSections.length ? data.menuSections : DEFAULT_MENU_SECTIONS,
      }) : null;
      return [artifact.id, { data, blob, structured }] as const;
    }));
  }, [workspaceArtifacts, homeId, resumeData, pdfBlob]);
  const selectedPdfBlob = resumePreviews.get(selectedId)?.blob;

  const selectArtifact = (artifact: WorkspaceArtifact) => {
    setLocalArtifactId(artifact.id);
    setArtifactListOpen(false);
    if (dynamicMode || activeArtifactId !== undefined) onSelectArtifact?.(artifact.id);
    else onTabChange?.(artifact.kind as ArtifactTab);
  };

  const readerRef = useRef<HTMLElement>(null);
  const quotingEnabled = Boolean(onQuoteToChat);
  const [quote, setQuote] = useState<{ id: string; text: string } | null>(null);
  const capturedQuote = useRef<typeof quote>(null);
  const [reportFeedback, setReportFeedback] = useState<{ id: string; message: string; error?: boolean } | null>(null);

  useEffect(() => {
    setQuote(null);
    capturedQuote.current = null;
    setReportFeedback(null);
    setArtifactListOpen(false);
    if (!report || concealed || !quotingEnabled) return;
    const handleSelection = () => {
      const selection = window.getSelection();
      const reader = readerRef.current;
      const text = selection?.toString().trim() || "";
      const inside = reader && selection?.anchorNode && selection.focusNode
        && reader.contains(selection.anchorNode) && reader.contains(selection.focusNode);
      setQuote(inside && text.length >= 2 ? { id: selectedId, text } : null);
    };
    const reader = readerRef.current;
    document.addEventListener("selectionchange", handleSelection);
    return () => {
      document.removeEventListener("selectionchange", handleSelection);
      const selection = window.getSelection();
      if (selection?.anchorNode && selection.focusNode && reader?.contains(selection.anchorNode) && reader.contains(selection.focusNode)) {
        selection.removeAllRanges();
      }
    };
  }, [selectedId, report?.markdown, concealed, quotingEnabled]);

  const captureQuote = (event: React.MouseEvent | React.PointerEvent) => {
    event.preventDefault();
    capturedQuote.current = quote;
  };

  const handleQuote = () => {
    const selected = capturedQuote.current ?? quote;
    capturedQuote.current = null;
    setQuote(null);
    window.getSelection()?.removeAllRanges();
    if (selected?.id === selectedId) onQuoteToChat?.(selected.text);
  };

  const handleReportCopy = async () => {
    if (!report) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(report.markdown);
      setReportFeedback({ id: selectedId, message: "已复制 Markdown" });
    } catch {
      setReportFeedback({ id: selectedId, message: "复制失败，请选择正文手动复制。", error: true });
    }
  };

  const handleReportDownload = () => {
    if (!report) return;
    let url: string | undefined;
    const link = document.createElement("a");
    try {
      url = URL.createObjectURL(new Blob([report.markdown], { type: "text/markdown;charset=utf-8" }));
      const filename = report.title.replace(/\.md$/i, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/^\.+|[. ]+$/g, "").trim().slice(0, 100) || "report";
      link.href = url;
      link.download = `${filename}.md`;
      document.body.appendChild(link);
      link.click();
      setReportFeedback({ id: selectedId, message: "已发起 Markdown 下载" });
    } catch {
      setReportFeedback({ id: selectedId, message: "下载失败，请复制正文后另存为 .md 文件。", error: true });
    } finally {
      link.remove();
      if (url) URL.revokeObjectURL(url);
    }
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const [autoScale, setAutoScale] = useState(1);
  const [userScale, setUserScale] = useState<number | null>(null);
  const [scalePercentInput, setScalePercentInput] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveResetRef = useRef<number | null>(null);

  const effectiveScale = userScale ?? autoScale;
  const displayPercent = Math.round(effectiveScale * 100);

  useEffect(() => {
    if (!containerRef.current || !selectedPdfBlob || concealed) return;

    const updateScale = () => {
      const container = containerRef.current;
      if (!container) return;
      const padding = 48;
      const containerWidth = Math.max(container.clientWidth - padding, 280);
      const nextScale = containerWidth / BASE_PDF_WIDTH;
      setAutoScale((prev) => {
        const clamped = Math.max(MIN_SCALE, Math.min(nextScale, MAX_SCALE));
        // 忽略微小变化：滚动条出现/消失会让容器宽度小幅抖动，
        // 若据此反复改 scale 会触发 PDF 反复重绘（闪烁），加阈值挡掉
        return Math.abs(clamped - prev) < 0.01 ? prev : clamped;
      });
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(containerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [selectedPdfBlob, selectedId, concealed]);

  const applyPercentInput = (raw: string) => {
    const value = parseFloat(raw.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(value)) return;
    setUserScale(Math.max(50, Math.min(250, value)) / 100);
    setScalePercentInput("");
  };

  const handleZoomOut = () => {
    setUserScale(Math.max(MIN_SCALE, effectiveScale - ZOOM_STEP));
    setScalePercentInput("");
  };

  const handleZoomIn = () => {
    setUserScale(Math.min(MAX_SCALE, effectiveScale + ZOOM_STEP));
    setScalePercentInput("");
  };

  const handleFitWidth = () => {
    setUserScale(null);
    setScalePercentInput("");
  };

  useEffect(
    () => () => {
      if (saveResetRef.current) window.clearTimeout(saveResetRef.current);
    },
    [],
  );

  const handleSave = async () => {
    if (!onSave || saveState === "saving") return;
    if (saveResetRef.current) window.clearTimeout(saveResetRef.current);
    setSaveState("saving");
    try {
      await onSave();
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
    saveResetRef.current = window.setTimeout(() => setSaveState("idle"), 2000);
  };

  const handleDownload = () => {
    if (!selectedPdfBlob) return;
    const url = URL.createObjectURL(selectedPdfBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${resumeName || "resume"}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <CustomScrollbar
      as="aside"
      className={`fixed inset-0 z-30 flex-col border-l border-slate-200 bg-chat-canvas transition-shadow duration-500 lg:relative lg:inset-auto lg:z-auto dark:border-slate-800 dark:bg-slate-950 ${
        // concealed：display:none 视觉隐藏但保持挂载——PDF blob、缩放、滚动
        // 位置全保留，展开零等待；对话区随 flex 自动占满整行
        concealed ? "hidden" : "flex w-full min-w-0 lg:w-[48%] xl:w-[50%] lg:min-w-[420px]"
      } ${justUpdated && !concealed ? "ring-2 ring-inset ring-blue-400/70 animate-pulse" : ""}`}
    >
      <div className="sticky top-0 z-20 shrink-0 border-b border-chat-border/80 bg-chat-canvas/95 px-5 py-3.5 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-chat-ink dark:text-slate-100">
              {isWorkspace ? (isEn ? "Resume Workspace" : "简历工作台") : t("chat.preview.title")}
            </h2>
            {resumeName && (
              <p className="mt-0.5 truncate text-xs text-chat-ink-muted">{resumeName}</p>
            )}
          </div>
          <div className="inline-flex shrink-0 flex-wrap items-center gap-0.5 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-sm dark:border-slate-700/80 dark:bg-slate-900/95">
            {workspaceArtifacts.length > 1 && (
              <button
                type="button"
                aria-expanded={artifactListOpen}
                aria-controls={`${workspaceId}-artifacts`}
                onClick={() => setArtifactListOpen((open) => !open)}
                className="rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                {isEn ? `Artifacts ${workspaceArtifacts.length}` : `产物 ${workspaceArtifacts.length}`}
              </button>
            )}
            {isResume && onSave && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saveState === "saving"}
                title={t("chat.preview.saveTitle")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                  saveState === "saved"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : saveState === "error"
                      ? "text-red-500 dark:text-red-400"
                      : "text-chat-ink-muted hover:bg-chat-canvas hover:text-chat-ink dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                }`}
              >
                {saveState === "saving" ? (
                  <Loader2 className="size-3.5 animate-spin" strokeWidth={2.25} />
                ) : saveState === "saved" ? (
                  <Check className="size-3.5" strokeWidth={2.25} />
                ) : (
                  <Save className="size-3.5" strokeWidth={2.25} />
                )}
                {saveState === "saving"
                  ? t("chat.preview.saving")
                  : saveState === "saved"
                    ? t("chat.preview.saved")
                    : saveState === "error"
                      ? t("chat.preview.saveError")
                      : t("chat.preview.save")}
              </button>
            )}
            {isResume && (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!selectedPdfBlob}
                  title={t("chat.preview.downloadTitle")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="size-3.5" strokeWidth={2.25} />
                  {t("chat.preview.download")}
                </button>
                {onGoEditor && (
                  <button
                    type="button"
                    onClick={onGoEditor}
                    title={isEn ? "Edit in Studio" : "去编辑器精排"}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Pencil className="size-3.5" strokeWidth={2.25} />
                    {isEn ? "Edit in Studio" : "去编辑器精排"}
                  </button>
                )}
                <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden />
              </>
            )}
            {onToggleConceal && (
              <button
                type="button"
                onClick={onToggleConceal}
                title={t("chat.preview.conceal")}
                aria-label={t("chat.preview.conceal")}
                className="inline-flex size-8 items-center justify-center rounded-xl text-chat-ink-muted transition-colors hover:bg-chat-canvas hover:text-chat-ink dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <EyeOff className="size-3.5" strokeWidth={2.25} />
              </button>
            )}
            {isResume && (
              <button
                type="button"
                onClick={onRerender}
                disabled={loading}
                title={loading ? t("chat.preview.rendering") : t("chat.preview.rerender")}
                className="inline-flex size-8 items-center justify-center rounded-xl text-chat-ink-muted transition-colors hover:bg-chat-canvas hover:text-chat-ink disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={2.25} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title={t("chat.preview.close")}
              className="inline-flex size-8 items-center justify-center rounded-xl text-chat-ink-muted transition-colors hover:bg-chat-canvas hover:text-chat-ink dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="size-4" strokeWidth={2.25} />
            </button>
          </div>
        </div>
        {artifactListOpen && (
          <nav id={`${workspaceId}-artifacts`} aria-label={isEn ? "Artifact list" : "产物列表"} className="mt-2 max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            {workspaceArtifacts.map((artifact) => (
              <button
                key={artifact.id}
                type="button"
                aria-current={selectedId === artifact.id ? "true" : undefined}
                onClick={() => selectArtifact(artifact)}
                className="block w-full truncate rounded-lg px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {artifact.title}
                {artifact.badge && <span className="ml-2 text-slate-400">{artifact.badge}</span>}
              </button>
            ))}
          </nav>
        )}
      </div>

      {isSecondary && (
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-slate-200 px-3 dark:border-slate-800">
          <button type="button" onClick={() => selectArtifact(homeArtifact)} className="shrink-0 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-400 dark:hover:bg-slate-800">
            {isEn ? "← Back to resume" : "← 返回简历"}
          </button>
          <h3 className="min-w-0 flex-1 truncate text-center text-[13px] font-semibold text-slate-700 dark:text-slate-200" title={report?.title || selectedArtifact.title}>{report?.title || selectedArtifact.title}</h3>
          {report && (
            <div className="flex shrink-0 gap-1">
              <button type="button" onClick={handleReportCopy} className="rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-300 dark:hover:bg-slate-800">{isEn ? "Copy" : "复制"}</button>
              <button type="button" onClick={handleReportDownload} className="rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-300 dark:hover:bg-slate-800">{isEn ? "Download .md" : "下载 .md"}</button>
            </div>
          )}
          {canUndo && (
            <button type="button" onClick={() => resumeContext?.undoPatches(appliedPatchIds)} className="shrink-0 rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-300 dark:hover:bg-slate-800">{isEn ? "Undo" : "撤销修改"}</button>
          )}
        </div>
      )}
      {reportFeedback?.id === selectedId && (
        <p role={reportFeedback.error ? "alert" : "status"} className={`shrink-0 px-5 py-2 text-xs ${reportFeedback.error ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>{reportFeedback.message}</p>
      )}

      {workspaceArtifacts.map((artifact) => {
        const preview = resumePreviews.get(artifact.id);
        return (
          <div
            key={artifact.id}
            ref={artifact.id === selectedId && artifact.kind === "resume" ? containerRef : undefined}
            id={`${workspaceId}-panel-${encodeURIComponent(artifact.id)}`}
            role="region"
            aria-label={artifact.title}
            data-artifact-id={artifact.id}
            tabIndex={0}
            hidden={selectedId !== artifact.id}
            className={`relative min-h-0 flex-1 overflow-auto bg-chat-canvas dark:bg-slate-950 ${artifact.kind === "resume" ? "" : "p-4"}`}
            style={{ scrollbarGutter: "stable" }}
          >
            {preview?.structured && (
              <div className="space-y-3 p-4">
                <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-400">
                  {loading && <Loader2 className="size-3.5 shrink-0 animate-spin" />}
                  <span className="min-w-0 flex-1 break-words" title={error || undefined}>
                    {loading
                      ? progress || t("chat.preview.renderingMsg")
                      : error
                        ? isEn ? "PDF preview unavailable, resume content preserved" : "PDF 暂不可用，简历内容已保留"
                        : isEn ? "PDF not rendered yet, structured content shown below" : "PDF 尚未生成，可先查看简历内容"}
                  </span>
                  {!loading && (
                    <button
                      type="button"
                      onClick={onRerender}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="size-3.5" />
                      {error ? t("chat.preview.retry") : isEn ? "Render PDF" : "生成 PDF"}
                    </button>
                  )}
                </div>
                <article aria-label="简历结构化预览" className="overflow-hidden break-words rounded-2xl border border-slate-200 bg-white/95 shadow-sm dark:border-slate-700 dark:bg-slate-900/95">
                  <ResumeRenderer resumeData={preview.structured} settings={STRUCTURED_PREVIEW_SETTINGS} themeAware />
                </article>
              </div>
            )}
            {preview?.blob && (
              <div className="flex min-h-full justify-center px-4 py-6 pb-20">
                <div className="h-fit overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-sm dark:border-slate-700 dark:bg-slate-900/95">
                  <PDFViewerSelector pdfBlob={preview.blob} scale={effectiveScale} />
                </div>
              </div>
            )}
            {artifact.id === selectedId && report && (
              <article ref={readerRef} data-report-reader aria-label={report.title} className="prose prose-sm prose-slate max-w-none break-words p-2 prose-headings:font-semibold prose-pre:overflow-x-auto dark:prose-invert">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{report.markdown}</ReactMarkdown>
              </article>
            )}
            {artifact.id === selectedId && artifact.kind === "diff" && (
              <div className="space-y-3">
                {currentPatches.map((patch) => <ResumeDiffCard key={patch.patch_id} patch={patch} defaultExpanded />)}
              </div>
            )}
            {artifact.id === selectedId && artifact.kind === "search" && <SearchSummary {...artifact.payload as WorkspaceSearchPayload} />}
            {artifact.id === selectedId && artifact.kind === "resume" && !preview?.data && !preview?.blob && (
              <div role="status" className="flex min-h-[320px] h-full items-center justify-center px-6 text-center text-sm text-chat-ink-muted">
                {loading ? (
                  <div>
                    <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                    {progress || t("chat.preview.renderingMsg")}
                  </div>
                ) : error ? (
                  <div>
                    <p className="text-red-600 dark:text-red-400">{error}</p>
                    <button type="button" onClick={onRerender} className="mt-4 rounded-xl px-3 py-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800">
                      {t("chat.preview.retry")}
                    </button>
                  </div>
                ) : "暂无产物，请先在对话中选择或创建简历。"}
              </div>
            )}
          </div>
        );
      })}

      {!concealed && onQuoteToChat && quote?.id === selectedId && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
          <button type="button" data-testid="quote-to-chat-btn" onPointerDown={captureQuote} onMouseDown={captureQuote} onClick={handleQuote} className="pointer-events-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{isEn ? "Quote to chat" : "引用到对话"}</button>
        </div>
      )}

      {isResume && selectedPdfBlob && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 shadow-sm dark:border-slate-700 dark:bg-slate-900/95">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={effectiveScale <= MIN_SCALE}
              className="inline-flex size-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
              title={t("ws.preview.zoomOut")}
            >
              <Minus className="size-4" />
            </button>

            <div className="flex items-center gap-0.5 text-sm font-medium text-slate-600 dark:text-slate-300">
              <input
                type="text"
                inputMode="numeric"
                value={scalePercentInput !== "" ? scalePercentInput : String(displayPercent)}
                onChange={(e) => setScalePercentInput(e.target.value)}
                onBlur={() => scalePercentInput !== "" && applyPercentInput(scalePercentInput)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                className="w-10 bg-transparent text-center outline-none focus:rounded focus:ring-1 focus:ring-blue-500"
                title={t("ws.preview.zoomInputTitle")}
              />
              <span>%</span>
            </div>

            <button
              type="button"
              onClick={handleZoomIn}
              disabled={effectiveScale >= MAX_SCALE}
              className="inline-flex size-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
              title={t("ws.preview.zoomIn")}
            >
              <Plus className="size-4" />
            </button>

            {userScale !== null && (
              <>
                <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  onClick={handleFitWidth}
                  className="rounded-xl px-2 py-1 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                >
                  {t("ws.preview.fitWidth")}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </CustomScrollbar>
  );
}
