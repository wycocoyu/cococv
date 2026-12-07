import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { EyeOff, Minus, Plus, RefreshCw, X, Download, Save, Check, Loader2 } from "lucide-react";
import { PDFViewerSelector } from "@/components/PDFEditor";
import CustomScrollbar from "@/components/common/CustomScrollbar";
import { useLocale } from "@/contexts/LocaleContext";
import { DEFAULT_MENU_SECTIONS, type ResumeData } from "@/pages/Workspace/v2/types";
import { toBuilderResumeData } from "@/pages/Builder/adapter";
import { DEFAULT_TEMPLATE_SETTINGS } from "@/pages/Builder/settings";
import { ResumeRenderer } from "@/pages/Builder/templates/ResumeRenderer";
import type { ResumeDiagnosisStructuredData } from "@/types/resumeDiagnosis";
import type { AgentCardAction } from "@/services/agentStream";
import DiagnosisToolCards from "./DiagnosisToolCards";
import { ResumeSuggestionsStructuredCard } from "./StructuredCardRegistry";
import { ResumeDiffCard } from "./ResumeDiffCard";
import SearchSummary from "@/components/chat/SearchSummary";
import type { PendingPatch } from "@/contexts/ResumeContext";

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
  activeArtifactId?: string;
  onSelectArtifact?: (id: string) => void;
  resumeName?: string;
  resumeData?: ResumeData | null;
  diagnosisArtifact?: ResumeDiagnosisStructuredData | null;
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
  resumeName,
  resumeData,
  diagnosisArtifact,
  suggestionsArtifact,
  activeTab,
  onTabChange,
  onArtifactAction,
  pdfBlob,
  loading,
  progress,
  error,
  onRerender,
  onClose,
  onSave,
  justUpdated = false,
  concealed = false,
  onToggleConceal,
}: AgentPdfPreviewPanelProps) {
  const { t } = useLocale();
  const dynamicMode = artifacts !== undefined;
  const [localArtifactId, setLocalArtifactId] = useState<string>();
  const tabs = useMemo<WorkspaceArtifact[]>(() => artifacts ?? [
    ...(resumeData || pdfBlob ? [{ id: "resume", kind: "resume" as const, title: "简历产物", payload: resumeData }] : []),
    ...(diagnosisArtifact ? [{ id: "diagnosis", kind: "diagnosis" as const, title: "诊断报告", payload: diagnosisArtifact }] : []),
    ...(suggestionsArtifact ? [{ id: "suggestions", kind: "suggestions" as const, title: "修改建议", payload: suggestionsArtifact }] : []),
  ], [artifacts, resumeData, pdfBlob, diagnosisArtifact, suggestionsArtifact]);
  const requestedId = (dynamicMode ? activeArtifactId : activeTab) ?? localArtifactId;
  const selectedArtifact = tabs.find((artifact) => artifact.id === requestedId) ?? tabs[0];
  const selectedId = selectedArtifact?.id;
  const isResume = selectedArtifact?.kind === "resume";
  const workspaceId = useId();
  const tabListHasFocus = useRef(false);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const isWorkspace = dynamicMode || resumeData !== undefined || diagnosisArtifact !== undefined || suggestionsArtifact !== undefined;
  const resumePreviews = useMemo(() => {
    const resumes = tabs.filter((artifact) => artifact.kind === "resume");
    return new Map(resumes.map((artifact) => {
      const data = (artifact.payload as ResumeData | null | undefined) ?? resumeData;
      // The legacy PDF belongs to the current resume, not other resume artifacts.
      const blob = (resumeData ? data?.id === resumeData.id : resumes.length === 1) ? pdfBlob : null;
      const structured = data && !blob ? toBuilderResumeData({
        ...data,
        // Builder's fallback section metadata omits full-time work experience.
        menuSections: data.menuSections.length ? data.menuSections : DEFAULT_MENU_SECTIONS,
      }) : null;
      return [artifact.id, { data, blob, structured }] as const;
    }));
  }, [tabs, resumeData, pdfBlob]);
  const selectedPdfBlob = selectedId === undefined ? null : resumePreviews.get(selectedId)?.blob;

  const selectTab = (artifact: WorkspaceArtifact) => {
    setLocalArtifactId(artifact.id);
    if (dynamicMode) onSelectArtifact?.(artifact.id);
    else onTabChange?.(artifact.kind as ArtifactTab);
    tabRefs.current.get(artifact.id)?.focus();
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight": nextIndex = (index + 1) % tabs.length; break;
      case "ArrowLeft": nextIndex = (index - 1 + tabs.length) % tabs.length; break;
      case "Home": nextIndex = 0; break;
      case "End": nextIndex = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectTab(tabs[nextIndex]);
  };

  useEffect(() => {
    if (tabListHasFocus.current && selectedId !== undefined) {
      tabRefs.current.get(selectedId)?.focus();
    }
  }, [selectedId]);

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
        concealed ? "hidden" : "flex w-full min-w-0 lg:w-[45%] lg:min-w-[420px]"
      } ${justUpdated && !concealed ? "ring-2 ring-inset ring-blue-400/70 animate-pulse" : ""}`}
    >
      <div className="sticky top-0 z-20 shrink-0 border-b border-chat-border/80 bg-chat-canvas/95 px-5 py-3.5 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-chat-ink dark:text-slate-100">
              {isWorkspace ? "简历工作台" : t("chat.preview.title")}
            </h2>
            {resumeName && (
              <p className="mt-0.5 truncate text-xs text-chat-ink-muted">{resumeName}</p>
            )}
          </div>
          <div className="inline-flex shrink-0 flex-wrap items-center gap-0.5 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-sm dark:border-slate-700/80 dark:bg-slate-900/95">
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
        {tabs.length > 0 && (
          <div
            role="tablist"
            aria-label="简历产物工作台"
            onFocus={() => { tabListHasFocus.current = true; }}
            onBlur={(event) => { tabListHasFocus.current = event.currentTarget.contains(event.relatedTarget); }}
            className="mt-3 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900"
          >
            {tabs.map((tab, index) => (
              <button
                key={tab.id}
                ref={(node) => {
                  if (node) tabRefs.current.set(tab.id, node);
                  else tabRefs.current.delete(tab.id);
                }}
                id={`${workspaceId}-tab-${encodeURIComponent(tab.id)}`}
                role="tab"
                type="button"
                aria-selected={selectedId === tab.id}
                aria-controls={`${workspaceId}-panel-${encodeURIComponent(tab.id)}`}
                tabIndex={selectedId === tab.id ? 0 : -1}
                onClick={() => selectTab(tab)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  selectedId === tab.id
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {tab.title}
                {tab.badge && <span className="ml-1.5 rounded-full bg-slate-200/70 px-1.5 py-0.5 text-[10px] dark:bg-slate-700">{tab.badge}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {tabs.map((artifact) => {
        const preview = resumePreviews.get(artifact.id);
        const suggestions = artifact.kind === "suggestions" ? artifact.payload as Record<string, unknown> : null;
        return (
          <div
            key={artifact.id}
            ref={artifact.id === selectedId && artifact.kind === "resume" ? containerRef : undefined}
            id={`${workspaceId}-panel-${encodeURIComponent(artifact.id)}`}
            role="tabpanel"
            aria-labelledby={`${workspaceId}-tab-${encodeURIComponent(artifact.id)}`}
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
                        ? "PDF 暂不可用，简历内容已保留"
                        : "PDF 尚未生成，可先查看简历内容"}
                  </span>
                  {!loading && (
                    <button
                      type="button"
                      onClick={onRerender}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="size-3.5" />
                      {error ? t("chat.preview.retry") : "生成 PDF"}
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
            {artifact.kind === "diagnosis" && (
              <DiagnosisToolCards items={[artifact.payload as ResumeDiagnosisStructuredData]} onActionClick={onArtifactAction} />
            )}
            {suggestions && (
              <ResumeSuggestionsStructuredCard
                data={{
                  ...suggestions,
                  type: "resume_suggestions",
                  payload: (suggestions.payload ?? suggestions) as Record<string, unknown>,
                }}
                onAction={onArtifactAction}
              />
            )}
            {artifact.kind === "diff" && <ResumeDiffCard patch={artifact.payload as PendingPatch} />}
            {artifact.kind === "search" && <SearchSummary {...artifact.payload as WorkspaceSearchPayload} />}
          </div>
        );
      })}

      {(!selectedArtifact || (isResume && !resumePreviews.get(selectedArtifact.id)?.data && !selectedPdfBlob)) && (
        <div role="status" className="flex min-h-[320px] flex-1 items-center justify-center px-6 text-center text-sm text-chat-ink-muted">
          {!dynamicMode && loading ? (
            <div>
              <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
              {progress || t("chat.preview.renderingMsg")}
            </div>
          ) : !dynamicMode && error ? (
            <div>
              <p className="text-red-600 dark:text-red-400">{error}</p>
              <button type="button" onClick={onRerender} className="mt-4 rounded-xl px-3 py-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800">
                {t("chat.preview.retry")}
              </button>
            </div>
          ) : "暂无产物，请先在对话中选择或创建简历。"}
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
