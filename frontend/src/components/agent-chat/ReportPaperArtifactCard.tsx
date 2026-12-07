import { useLocale } from "@/contexts/LocaleContext";

interface ReportPaperArtifactCardProps {
  title: string;
  subtitle?: string;
  previewLines: string[];
  onOpen: () => void;
}

export function ReportPaperArtifactCard({
  title,
  subtitle,
  previewLines,
  onOpen,
}: ReportPaperArtifactCardProps) {
  const { locale } = useLocale();
  const resolvedSubtitle = subtitle ?? (locale === "en" ? "Markdown report · Click to read" : "Markdown 报告 · 点击阅读");
  return (
    <div
      data-report-artifact-card
      role="button"
      aria-label={title}
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen();
      }}
      className="group relative h-44 w-[220px] max-w-full cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600 dark:focus-visible:ring-offset-slate-950"
    >
      <div className="truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100" title={title}>{title}</div>
      <div className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{resolvedSubtitle}</div>
      <div className="absolute inset-x-3.5 top-[70px] min-h-28 rounded-t-md border border-slate-200 bg-white p-2.5 shadow-sm transition-transform group-hover:-translate-y-1 motion-reduce:transform-none motion-reduce:transition-none">
        {previewLines.slice(0, 4).map((line, index) => (
          <p key={index} className="line-clamp-1 text-[10.5px] leading-4 text-slate-600">{line}</p>
        ))}
      </div>
    </div>
  );
}
