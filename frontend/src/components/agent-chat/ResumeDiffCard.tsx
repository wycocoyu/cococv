import React, { useState } from 'react'
import { Check, ChevronDown, ChevronUp, X, SkipForward, Undo2 } from 'lucide-react'
import { useOptionalResumeContext, type PendingPatch } from '../../contexts/ResumeContext'
import { useLocale } from '@/contexts/LocaleContext'
import { sanitizeRichText } from '@/pages/Workspace/v2/utils/generateHTML'
import { formatPatchDiffSide, getPatchDiffDisplay } from '../../utils/resumePatch'
import DiffRichContent from './DiffRichContent'

function renderPatchSummary(summary: string): React.ReactNode {
  if (!summary.includes('**')) return summary
  const parts = summary.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    const match = part.match(/^\*\*(.+)\*\*$/)
    if (match) {
      return (
        <strong key={`bold-${index}`} className="font-semibold">
          {match[1]}
        </strong>
      )
    }
    return <React.Fragment key={`text-${index}`}>{part}</React.Fragment>
  })
}

const COLLAPSE_THRESHOLD = 300

const cardShell = 'min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-700/80 dark:bg-slate-900'
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900'

const resolvedVariantStyles = {
  success: {
    header: 'bg-blue-50/50 dark:bg-blue-500/10',
    title: 'text-blue-800 dark:text-blue-300',
    icon: 'text-blue-600 dark:text-blue-400',
  },
  default: {
    header: 'bg-slate-50/60 dark:bg-slate-800/40',
    title: 'text-slate-700 dark:text-slate-200',
    icon: 'text-slate-500 dark:text-slate-400',
  },
  muted: {
    header: 'bg-slate-50/40 dark:bg-slate-800/20',
    title: 'text-slate-500 dark:text-slate-400',
    icon: 'text-slate-400 dark:text-slate-500',
  },
} as const

function ResolvedPatchCard({
  patch,
  variant,
  icon,
  label,
  onUndo,
  defaultExpanded = false,
}: {
  defaultExpanded?: boolean
  patch: PendingPatch
  variant: keyof typeof resolvedVariantStyles
  icon: React.ReactNode
  label: string
  onUndo?: () => void
}) {
  const { t, locale } = useLocale()
  const undoLabel = t('chat.diff.undo')
  const [detailsExpanded, setDetailsExpanded] = useState(defaultExpanded)
  const [contentExpanded, setContentExpanded] = useState(false)
  const styles = resolvedVariantStyles[variant]

  return (
    <div className={cardShell}>
      <div className={`flex flex-wrap items-center gap-2.5 px-4 py-3 ${styles.header}`}>
        <span className={`shrink-0 ${styles.icon}`}>{icon}</span>
        <span className={`shrink-0 text-sm font-semibold ${styles.title}`}>{label}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-slate-500 dark:text-slate-400">
          {renderPatchSummary(patch.summary)}
        </span>
        {onUndo && (
          <button
            type="button"
            onClick={onUndo}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            {undoLabel === 'chat.diff.undo' ? (locale === 'en' ? 'Undo' : '撤销') : undoLabel}
          </button>
        )}
        <button
          type="button"
          onClick={() => setDetailsExpanded((value) => !value)}
          aria-expanded={detailsExpanded}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10 ${focusRing}`}
        >
          {detailsExpanded ? (
            <>
              {t('chat.diff.collapse')}
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              {t('chat.diff.expand')}
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {detailsExpanded && (
        <div className="border-t border-slate-200/70 p-4 dark:border-slate-700/70">
          <PatchDiffGrid
            patch={patch}
            expanded={contentExpanded}
            onToggleExpand={() => setContentExpanded((value) => !value)}
          />
        </div>
      )}
    </div>
  )
}

function PatchDiffGrid({
  patch,
  expanded,
  onToggleExpand,
}: {
  patch: PendingPatch
  expanded: boolean
  onToggleExpand?: () => void
}) {
  const { t } = useLocale()
  const beforeDisplay = getPatchDiffDisplay(patch.paths, patch.before)
  const afterDisplay = getPatchDiffDisplay(patch.paths, patch.after)
  if (beforeDisplay.mode === 'html') beforeDisplay.content = sanitizeRichText(beforeDisplay.content)
  if (afterDisplay.mode === 'html') afterDisplay.content = sanitizeRichText(afterDisplay.content)
  const beforeText = formatPatchDiffSide(patch.paths, patch.before)
  const afterText = formatPatchDiffSide(patch.paths, patch.after)
  const isLong = beforeText.length > COLLAPSE_THRESHOLD || afterText.length > COLLAPSE_THRESHOLD
  const showFull = expanded || !isLong

  return (
    <>
      {isLong && onToggleExpand && (
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            className={`flex items-center gap-1 rounded-lg text-xs text-blue-700 transition-colors hover:text-blue-600 dark:text-blue-400 ${focusRing}`}
          >
            {expanded ? (
              <>{t('chat.diff.collapse')} <ChevronUp className="h-3.5 w-3.5" /></>
            ) : (
              <>{t('chat.diff.expandAll')} <ChevronDown className="h-3.5 w-3.5" /></>
            )}
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 divide-x divide-chat-border/70">
        <div className="pr-4">
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-chat-ink-muted">
            {t('chat.diff.before')}
          </div>
          <div className={`${!showFull ? 'relative max-h-48 overflow-hidden' : ''}`}>
            <DiffRichContent display={beforeDisplay} variant="before" />
            {!showFull && (
              <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-chat-surface to-transparent" />
            )}
          </div>
        </div>
        <div className="bg-blue-50/40 pl-4 dark:bg-blue-950/20">
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-blue-700">
            {t('chat.diff.after')}
          </div>
          <div className={`${!showFull ? 'relative max-h-48 overflow-hidden' : ''}`}>
            <DiffRichContent display={afterDisplay} variant="after" />
            {!showFull && (
              <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-blue-50/40 to-transparent" />
            )}
          </div>
        </div>
      </div>
    </>
  )
}

/** 「全部应用」条：同一批 ≥2 个待确认 patch 时显示，一键全部合并写回简历。置顶常驻（sticky），滚动浏览卡片时不消失。 */
export function ApplyAllPatchesBar({ patches }: { patches: PendingPatch[] }) {
  const { t } = useLocale()
  // 用可选 context：ResumeProvider 缺失时（HMR context 失配、Provider 外渲染
  // 如历史快照）优雅返回 null，而非抛错崩掉整棵卡片子树。
  const ctx = useOptionalResumeContext()
  const pending = patches.filter(p => p.status === 'pending')
  if (!ctx || pending.length < 2) return null
  return (
    <button
      type="button"
      onClick={() => ctx.applyPatches(pending.map(p => p.patch_id))}
      className={`sticky top-2 z-10 mb-1 flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 ${focusRing}`}
    >
      <Check className="h-4 w-4" />
      {t('chat.diff.applyAll', { n: pending.length })}
    </button>
  )
}

export function ResumeDiffCard({ patch, defaultCollapsed = false, defaultExpanded = false, onUndo }: {
  patch: PendingPatch
  defaultCollapsed?: boolean
  defaultExpanded?: boolean
  onUndo?: () => void
}) {
  const { t, locale } = useLocale()
  // Provider 外保留可读 diff，禁用无法执行的应用/拒绝操作。
  const ctx = useOptionalResumeContext()
  const applyPatch = ctx?.applyPatch
  const rejectPatch = ctx?.rejectPatch
  const [expanded, setExpanded] = useState(false)
  const [collapsed, setCollapsed] = useState(defaultCollapsed)

  if (patch.status === 'applied') {
    const undo = onUndo ?? (ctx?.canUndoPatch?.(patch.patch_id) ? () => ctx.undoPatch(patch.patch_id) : undefined)
    return (
      <ResolvedPatchCard
        patch={patch}
        defaultExpanded={defaultExpanded}
        variant="success"
        icon={<Check className="h-4 w-4" />}
        label={t('chat.diff.applied')}
        onUndo={undo}
      />
    )
  }
  if (patch.status === 'undone') {
    const undoneLabel = t('chat.diff.undone')
    return (
      <ResolvedPatchCard
        patch={patch}
        defaultExpanded={defaultExpanded}
        variant="muted"
        icon={<Undo2 className="h-4 w-4" />}
        label={undoneLabel === 'chat.diff.undone' ? (locale === 'en' ? 'Undone' : '已撤销') : undoneLabel}
      />
    )
  }
  if (patch.status === 'rejected') {
    return (
      <ResolvedPatchCard
        patch={patch}
        defaultExpanded={defaultExpanded}
        variant="default"
        icon={<X className="h-4 w-4" />}
        label={t('chat.diff.rejected')}
      />
    )
  }
  if (patch.status === 'superseded') {
    return (
      <ResolvedPatchCard
        patch={patch}
        defaultExpanded={defaultExpanded}
        variant="muted"
        icon={<SkipForward className="h-4 w-4" />}
        label={t('chat.diff.skipped')}
      />
    )
  }

  // 折叠态：一行摘要 + 小号应用/拒绝按钮，点摘要展开看 diff（整份优化多卡时降低 review 负担）
  if (collapsed) {
    return (
      <div className={cardShell}>
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-expanded={false}
            className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-lg text-left ${focusRing}`}
          >
            <span className="min-w-0 flex-1 truncate text-sm text-chat-ink">
              {renderPatchSummary(patch.summary)}
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-chat-accent-deep">
              {t('chat.diff.viewChange')} <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => applyPatch?.(patch.patch_id)}
            disabled={!applyPatch}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
          >
            <Check className="h-3.5 w-3.5" />
            {t('chat.diff.apply')}
          </button>
          <button
            type="button"
            onClick={() => rejectPatch?.(patch.patch_id)}
            disabled={!rejectPatch}
            className={`inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
            aria-label={t('chat.diff.reject')}
            title={t('chat.diff.reject')}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    )
  }

  const beforeText = formatPatchDiffSide(patch.paths, patch.before)
  const afterText = formatPatchDiffSide(patch.paths, patch.after)
  const isLong = beforeText.length > COLLAPSE_THRESHOLD || afterText.length > COLLAPSE_THRESHOLD

  return (
    <div className={cardShell}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 bg-blue-50/40 px-4 py-3 dark:border-slate-700/70 dark:bg-blue-500/5">
        <div className="min-w-0 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">
          {renderPatchSummary(patch.summary)}
        </div>
        {(isLong || defaultCollapsed) && (
          <div className="flex items-center gap-2">
            {isLong && (
              <button
                type="button"
                onClick={() => setExpanded(!expanded)}
                aria-expanded={expanded}
                className={`flex items-center gap-1 rounded-lg text-xs text-blue-700 transition-colors hover:text-blue-600 dark:text-blue-400 ${focusRing}`}
              >
                {expanded ? (
                  <>{t('chat.diff.collapse')} <ChevronUp className="h-3.5 w-3.5" /></>
                ) : (
                  <>{t('chat.diff.expandAll')} <ChevronDown className="h-3.5 w-3.5" /></>
                )}
              </button>
            )}
            {defaultCollapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-expanded={true}
                className={`flex items-center gap-1 rounded-lg text-xs text-slate-500 transition-colors hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 ${focusRing}`}
              >
                {t('chat.diff.collapseCard')} <ChevronUp className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="p-4">
        <PatchDiffGrid patch={patch} expanded={expanded} />
      </div>
      <div className="flex gap-3 border-t border-slate-200/70 bg-slate-50/40 px-4 py-3 dark:border-slate-700/70 dark:bg-slate-800/20">
        <button
          type="button"
          onClick={() => applyPatch?.(patch.patch_id)}
          disabled={!applyPatch}
          className={`flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
        >
          <Check className="-mt-0.5 mr-1 inline-block h-4 w-4" />
          {t('chat.diff.apply')}
        </button>
        <button
          type="button"
          onClick={() => rejectPatch?.(patch.patch_id)}
          disabled={!rejectPatch}
          className={`flex-1 rounded-lg border border-slate-200 bg-white py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
        >
          <X className="-mt-0.5 mr-1 inline-block h-4 w-4" />
          {t('chat.diff.reject')}
        </button>
      </div>
    </div>
  )
}
