import { useState } from "react";
import type { PendingPatch } from "@/contexts/ResumeContext";
import { DEFAULT_MENU_SECTIONS } from "@/pages/Workspace/v2/types";
import { formatPatchDiffSide } from "@/utils/resumePatch";

interface TurnResumeChangesCardProps {
  patches: PendingPatch[];
  onReview: () => void;
  onSelectPatch?: (patchId: string) => void;
  onUndoTurn?: () => void;
}

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

export function TurnResumeChangesCard({ patches, onReview, onSelectPatch, onUndoTurn }: TurnResumeChangesCardProps) {
  const [expanded, setExpanded] = useState(false);
  const rows = patches.map((patch) => {
    const labels = patch.paths.map((path) => {
      const section = path.split(/[.[]/)[0];
      const key = section === "skillContent" ? "skills" : section;
      return DEFAULT_MENU_SECTIONS.find((item) => item.id === key)?.title ?? path;
    });
    const delta = Array.from(formatPatchDiffSide(patch.paths, patch.after, Infinity)).length - Array.from(formatPatchDiffSide(patch.paths, patch.before, Infinity)).length;
    return { patch, label: [...new Set(labels)].join(" / ") || patch.summary, added: Math.max(0, delta), removed: Math.max(0, -delta) };
  });
  if (!rows.length) return null;
  const totalAdded = rows.reduce((sum, row) => sum + row.added, 0);
  const totalRemoved = rows.reduce((sum, row) => sum + row.removed, 0);
  const title = patches.every((patch) => patch.status === "undone")
    ? `已撤销 ${patches.length} 个模块的修改`
    : patches.length === 1 ? `已编辑 ${rows[0].label}` : `已编辑 ${patches.length} 个模块`;

  return (
    <section data-turn-resume-changes-card aria-label={title} className="my-2 min-w-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:border-slate-700/80 dark:bg-slate-900">
      <div className="flex items-center gap-3 p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <span aria-hidden="true" className="text-lg leading-none">±</span>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
          <div className="mt-0.5 flex gap-2 text-xs tabular-nums" aria-label="总字数变化">
            <span className="text-emerald-600 dark:text-emerald-400">+{totalAdded}</span>
            <span className="text-rose-600 dark:text-rose-400">-{totalRemoved}</span>
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={onReview} className={`rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 ${focusRing}`}>审阅</button>
          {onUndoTurn && patches.some((patch) => patch.status === "applied") && (
            <button type="button" onClick={onUndoTurn} className={`rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800 ${focusRing}`}>撤销</button>
          )}
        </div>
      </div>
      <div className="border-t border-slate-100 px-3 py-1 dark:border-slate-800">
        {(expanded ? rows : rows.slice(0, 3)).map(({ patch, label, added, removed }) => (
          <button key={patch.patch_id} type="button" onClick={() => onSelectPatch ? onSelectPatch(patch.patch_id) : onReview()} className={`flex w-full items-center gap-3 rounded-md px-1 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 ${focusRing}`}>
            <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300" title={patch.paths.join(", ")}>{label}</span>
            <span className="text-emerald-600 tabular-nums dark:text-emerald-400">+{added}</span>
            <span className="text-rose-600 tabular-nums dark:text-rose-400">-{removed}</span>
          </button>
        ))}
      </div>
      {rows.length > 3 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className={`w-full border-t border-slate-100 px-4 py-2 text-left text-xs text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 ${focusRing}`}>
          {expanded ? "收起" : `再显示 ${rows.length - 3} 个模块`}
        </button>
      )}
    </section>
  );
}
