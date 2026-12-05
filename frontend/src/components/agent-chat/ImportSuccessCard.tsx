import { CheckCircle2, Download, PenLine } from "lucide-react";
import { useLocale } from "@/contexts/LocaleContext";

const CHIP_CLASS =
  "rounded-full border border-hairline bg-paper-50 px-3 py-1 text-xs font-medium text-ink-700 transition-colors hover:border-brand/40 hover:bg-brand-soft/60 hover:text-brand-deep active:scale-95 neo:rounded-none neo:border-black";

const GHOST_ACTION_CLASS =
  "inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-paper-50 px-3 py-1.5 text-xs font-medium text-ink-700 transition-colors hover:bg-paper-100 hover:text-ink active:scale-[0.98] neo:rounded-none neo:border-black";

/**
 * 简历导入/解析成功卡片：替代原来干巴巴的「已通过 AI 解析导入简历「X」…」纯文本。
 * ✓ + 简历名 + 一句引导 + 可点的下一步建议 chip（点击填入输入框）。
 */
export function ImportSuccessCard({
  name,
  suggestions,
  onSuggestionClick,
}: {
  name: string;
  suggestions?: string[];
  onSuggestionClick?: (msg: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="ed-card p-4">
      <div className="flex items-start gap-3">
        <CheckCircle2
          className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500"
          strokeWidth={2.25}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            {t("chat.importCard.title", { name })}
          </p>
          <p className="mt-0.5 text-xs text-ink-500">
            {t("chat.importCard.subtitle")}
          </p>
          {suggestions && suggestions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSuggestionClick?.(s)}
                  className={CHIP_CLASS}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 优化应用完成的收尾卡片：闭环终点——引导用户拿到结果（下载 PDF）或去编辑器精修。
 */
export function ApplyDoneCard({
  count,
  onDownloadPdf,
  onGoEditor,
}: {
  count: number;
  onDownloadPdf?: () => void;
  onGoEditor?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="ed-card p-4">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" strokeWidth={2.25} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            {t("chat.applyCard.title", { n: count })}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 active:scale-[0.98] neo:rounded-none neo:border neo:border-black"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={2.25} />
              {t("chat.applyCard.downloadPdf")}
            </button>
            <button type="button" onClick={onGoEditor} className={GHOST_ACTION_CLASS}>
              <PenLine className="h-3.5 w-3.5 text-ink-400" strokeWidth={2.25} />
              {t("chat.applyCard.goEditor")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
