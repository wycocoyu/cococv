import { toast } from '@/lib/toast'
/**
 * 导出按钮 + 导出格式弹窗
 * 点「导出」弹出格式选择（PDF / JSON），选中后统一从底部「导出」执行。
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileJson, FileText, Globe, X } from "lucide-react";
import { cn } from "../../../../lib/utils";
import { useLocale } from "@/contexts/LocaleContext";
import { generateHTML } from "../utils/generateHTML";

type ExportFormat = "pdf" | "json" | "html";

interface ExportButtonProps {
  resumeData: Record<string, any>;
  resumeName?: string;
  onExportJSON?: () => void;
  pdfBlob?: Blob | null;
  onDownloadPDF?: () => void | Promise<void>;
}

export function ExportButton({
  resumeData,
  resumeName,
  onExportJSON,
  pdfBlob,
  onDownloadPDF,
}: ExportButtonProps) {
  const { t } = useLocale();
  const effectiveName = resumeName || t("ws.myResumeDefault");
  const [isOpen, setIsOpen] = useState(false);
  const isHtmlTemplate = resumeData?.templateType === "html";
  const [format, setFormat] = useState<ExportFormat>("pdf");

  const getPdfFileName = () => {
    const safeName = (effectiveName || t("share.defaultFilename"))
      .trim()
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ");
    const name = safeName || t("share.defaultFilename");
    const date = new Date().toISOString().split("T")[0];
    return `${name}_${date}.pdf`;
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // 导出 PDF：LaTeX 模板走后端渲染好的 pdfBlob；HTML 模板走前端导出（onDownloadPDF）
  const exportPdf = async () => {
    if (!isHtmlTemplate && !pdfBlob) {
      toast.error(t("ws.export.pdfNeedRenderToast"));
      return;
    }
    setIsOpen(false);
    try {
      if (onDownloadPDF) {
        await onDownloadPDF();
      } else if (pdfBlob) {
        downloadBlob(pdfBlob, getPdfFileName());
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("ws.export.pdfFail"));
    }
  };

  // 导出 JSON（结构化简历数据，本地生成）
  const exportJson = () => {
    setIsOpen(false);
    if (onExportJSON) {
      onExportJSON();
      return;
    }
    try {
      const jsonString = JSON.stringify(resumeData, null, 2);
      const blob = new Blob([jsonString], { type: "application/json" });
      downloadBlob(
        blob,
        `${effectiveName}-${new Date().toISOString().split("T")[0]}.json`,
      );
    } catch (error) {
      console.error("导出 JSON 失败:", error);
      toast.error(t("ws.export.fail"));
    }
  };

  // 导出 HTML（自包含、零网络依赖可编辑文件）
  const exportHtml = () => {
    setIsOpen(false);
    try {
      const htmlContent = generateHTML(
        resumeData as any,
        resumeData?.templateId || "asu-tech",
        { editable: true, autoOnePage: true }
      );
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
      const safeName =
        (effectiveName || t("share.defaultFilename"))
          .trim()
          .replace(/[\\/:*?"<>|]/g, "_")
          .replace(/\s+/g, " ") || t("share.defaultFilename");
      const date = new Date().toISOString().split("T")[0];
      downloadBlob(blob, `${safeName}_${date}.html`);
      toast.success(t("ws.export.htmlSuccess"));
    } catch (error) {
      console.error("导出 HTML 失败:", error);
      toast.error(t("ws.export.htmlFail"));
    }
  };

  const handleExport = () => {
    if (format === "pdf") void exportPdf();
    else if (format === "html") exportHtml();
    else exportJson();
  };

  useEffect(() => {
    if (isOpen) {
      setFormat("pdf");
    }
  }, [isOpen]);

  const formatCardClass = (active: boolean) =>
    cn(
      'flex flex-col items-center gap-2 p-4 text-center transition-[border-color,box-shadow,background-color] duration-150',
      'rounded-xl border border-hairline',
      active
        ? 'border-brand bg-brand-soft shadow-elev-xs neo:rounded-none neo:border-2 neo:border-black neo:bg-[#D4E4FF] neo:shadow-[2px_2px_0px_0px_#000000] dark:bg-[#1a2a4a] dark:shadow-[2px_2px_0px_0px_#ffffff]'
        : 'bg-paper-50 hover:border-paper-300 hover:bg-paper-100 neo:rounded-none neo:border-2 neo:border-black neo:bg-[#F0F0E8] neo:hover:bg-[#E5E5E0] dark:bg-[#2A2A2A] dark:hover:bg-[#3A3A3A]',
    );

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className={cn(
          'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5',
          'text-sm font-semibold text-white',
          'transition-[background-color,transform] duration-150 ease-out',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
          'disabled:opacity-50',
          'bg-brand hover:bg-brand-deep active:scale-[0.98]',
          'neo:rounded-none neo:border neo:border-black neo:bg-blue-700 neo:font-mono neo:font-medium neo:uppercase neo:tracking-wide neo:text-white neo:shadow-[2px_2px_0px_0px_#000000]',
          'neo:hover:bg-blue-800 neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none',
          'dark:border-white dark:shadow-[2px_2px_0px_0px_#ffffff]',
        )}
      >
        <Download className="w-4 h-4" strokeWidth={3} />
        <span>{t("ws.export.btn")}</span>
      </button>

      {isOpen && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && setIsOpen(false)}
        >
          <div className="w-full max-w-md rounded-2xl border border-hairline bg-paper-50 p-5 text-ink shadow-elev-lg neo:rounded-none neo:border-2 neo:border-black neo:bg-[#F0F0E8] neo:shadow-[4px_4px_0px_0px_#000000]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink neo:font-mono neo:uppercase neo:tracking-wide">
                  {t("ws.export.title")}
                </h3>
                <p className="mt-0.5 text-[11px] text-ink-500 neo:font-mono">
                  {t("ws.export.subtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg border border-hairline bg-paper-100 p-1.5 text-ink transition-colors hover:bg-paper-200 neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:shadow-[1px_1px_0px_0px_#000000]"
                aria-label={t("common.close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 grid-cols-3">
              <button
                type="button"
                onClick={() => setFormat("pdf")}
                className={formatCardClass(format === "pdf")}
              >
                <span
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-lg border",
                    format === "pdf"
                      ? "border-brand bg-brand text-white neo:rounded-none neo:border-black neo:bg-blue-700 neo:shadow-[2px_2px_0px_0px_#000000]"
                      : "border-hairline bg-paper-100 text-ink neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:shadow-[1px_1px_0px_0px_#000000]",
                  )}
                >
                  <FileText className="h-5 w-5" strokeWidth={2} />
                </span>
                <span className="text-xs font-bold text-ink neo:font-mono neo:uppercase">
                  PDF
                </span>
                <span className="text-[10px] text-ink-500 neo:font-mono">
                  {t("ws.export.pdfSub")}
                </span>
                <span className="text-[10px] text-ink-500 neo:font-mono">
                  {isHtmlTemplate
                    ? t("ws.export.pdfRealtime")
                    : !pdfBlob
                      ? t("ws.export.pdfNeedRenderHint")
                      : t("ws.export.pdfFreeUnlimited")}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFormat("html")}
                className={formatCardClass(format === "html")}
              >
                <span
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-lg border",
                    format === "html"
                      ? "border-brand bg-brand text-white neo:rounded-none neo:border-black neo:bg-blue-700 neo:shadow-[2px_2px_0px_0px_#000000]"
                      : "border-hairline bg-paper-100 text-ink neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:shadow-[1px_1px_0px_0px_#000000]",
                  )}
                >
                  <Globe className="h-5 w-5" strokeWidth={2} />
                </span>
                <span className="text-xs font-bold text-ink neo:font-mono neo:uppercase">
                  HTML
                </span>
                <span className="text-[10px] text-ink-500 neo:font-mono">
                  {t("ws.export.htmlSub")}
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 neo:font-mono">
                  {t("ws.export.htmlHint")}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFormat("json")}
                className={formatCardClass(format === "json")}
              >
                <span
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-lg border",
                    format === "json"
                      ? "border-brand bg-brand text-white neo:rounded-none neo:border-black neo:bg-blue-700 neo:shadow-[2px_2px_0px_0px_#000000]"
                      : "border-hairline bg-paper-100 text-ink neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:shadow-[1px_1px_0px_0px_#000000]",
                  )}
                >
                  <FileJson className="h-5 w-5" strokeWidth={2} />
                </span>
                <span className="text-xs font-bold text-ink neo:font-mono neo:uppercase">
                  JSON
                </span>
                <span className="text-[10px] text-ink-500 neo:font-mono">
                  {t("ws.export.jsonSub")}
                </span>
                <span className="text-[10px] text-ink-500 neo:font-mono">
                  {t("ws.export.jsonHint")}
                </span>
              </button>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg border border-hairline bg-paper-100 px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-paper-200 neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:font-mono neo:font-bold neo:uppercase neo:shadow-[2px_2px_0px_0px_#000000]"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="rounded-lg bg-brand px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-deep neo:rounded-none neo:border neo:border-black neo:bg-blue-700 neo:font-mono neo:font-bold neo:uppercase neo:shadow-[2px_2px_0px_0px_#000000]"
              >
                {t("ws.export.btn")}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
