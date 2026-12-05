import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Check,
  Copy,
  Eye,
  FileJson,
  LayoutGrid,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Terminal,
  Upload,
  X,
} from 'lucide-react'
import WorkspaceLayout from '@/pages/WorkspaceLayout'
import {
  applyRequestedTemplate,
  parseImportedResumeJson,
  resolveBuilderTemplateType,
  TEMPLATE_METADATA,
  type TemplateMetadata,
} from '@/data/templates'
import { DEFAULT_RESUME_TEMPLATE } from '@/data/defaultTemplate'
import { toBuilderResumeData } from '@/pages/Builder/adapter'
import {
  applyTemplatePreset,
  DEFAULT_TEMPLATE_SETTINGS,
  type TemplateSettings,
} from '@/pages/Builder/settings'
import ResumeRenderer from '@/pages/Builder/templates/ResumeRenderer'
import { fetchLogos, onLogosLoaded } from '@/pages/Workspace/v2/constants/companyLogos'
import { fetchSchoolLogos } from '@/pages/Workspace/v2/constants/schoolLogos'
import { useAuth } from '@/contexts/AuthContext'
import { saveResume, setCurrentResumeId } from '@/services/resumeStorage'
import type { ResumeData } from '@/pages/Workspace/v2/types'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import type { DictKey } from '@/i18n/dict'

const A4_PREVIEW_WIDTH = 794
const A4_PREVIEW_HEIGHT = 1123

type FilterTab = 'all' | 'recommended' | 'LaTeX' | '单栏' | '侧栏' | '双栏' | '双页'

const FILTER_TABS: { id: FilterTab; labelKey: DictKey }[] = [
  { id: 'all', labelKey: 'tpl.tab.all' },
  { id: 'recommended', labelKey: 'tpl.tab.recommended' },
  { id: 'LaTeX', labelKey: 'tpl.tab.latex' },
  { id: '单栏', labelKey: 'tpl.tab.single' },
  { id: '侧栏', labelKey: 'tpl.tab.sidebar' },
  { id: '双栏', labelKey: 'tpl.tab.twoCol' },
  { id: '双页', labelKey: 'tpl.tab.twoPage' },
]

function buildSkillPrompt(templateId: string): string {
  return `用 $resume-agent 按模板 ${templateId} 做一份简历`
}

function buildCliCommand(templateId: string): string {
  const engineFlag = templateId === 'default' ? ' --engine latex' : ''
  return `cococv render resume.json --template ${templateId}${engineFlag} -o resume.pdf`
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 退回 textarea 方案，兼容 http 本地预览与无剪贴板权限环境
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.left = '-9999px'
    textarea.style.top = '-9999px'
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

function matchesFilter(tpl: TemplateMetadata, tab: FilterTab, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (q) {
    const haystack = [tpl.id, tpl.name, tpl.description, tpl.category || '', ...(tpl.tags || [])]
      .join(' ')
      .toLowerCase()
    if (!haystack.includes(q)) return false
  }
  if (tab === 'all') return true
  if (tab === 'recommended') return Boolean(tpl.recommended)
  if (tab === 'LaTeX') return tpl.type === 'latex'
  return tpl.category === tab || (tpl.tags || []).includes(tab)
}

interface ScaledResumePreviewProps {
  builderData: ReturnType<typeof toBuilderResumeData>
  settings: TemplateSettings
  fallbackScale?: number
  aspectClip?: boolean
}

function ScaledResumePreview({
  builderData,
  settings,
  fallbackScale = 0.32,
  aspectClip = true,
}: ScaledResumePreviewProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(fallbackScale)
  const [contentHeight, setContentHeight] = useState(A4_PREVIEW_HEIGHT)

  useEffect(() => {
    const el = boxRef.current
    const inner = contentRef.current
    if (!el) return
    const update = () => {
      if (el.clientWidth > 0) {
        const nextScale = aspectClip
          ? el.clientWidth / A4_PREVIEW_WIDTH
          : Math.min(1, el.clientWidth / A4_PREVIEW_WIDTH)
        setScale(nextScale)
      }
      if (inner && inner.scrollHeight > 0) {
        setContentHeight(inner.scrollHeight)
      }
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    if (inner) ro.observe(inner)
    return () => ro.disconnect()
  }, [aspectClip])

  return (
    <div
      ref={boxRef}
      className={cn(
        'relative w-full bg-white text-left',
        aspectClip
          ? 'aspect-[210/297] overflow-hidden select-none pointer-events-none'
          : 'overflow-hidden mx-auto max-w-[794px]',
      )}
      style={!aspectClip && scale < 1 ? { height: `${Math.ceil(contentHeight * scale)}px` } : undefined}
    >
      <div
        ref={contentRef}
        style={{
          width: `${A4_PREVIEW_WIDTH}px`,
          minHeight: `${A4_PREVIEW_HEIGHT}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <ResumeRenderer resumeData={builderData} settings={settings} />
      </div>
    </div>
  )
}

export default function TemplatesPage() {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()
  const { t } = useLocale()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [activeTab, setActiveTab] = useState<FilterTab>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [importedResume, setImportedResume] = useState<ResumeData | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [previewTemplate, setPreviewTemplate] = useState<TemplateMetadata | null>(null)
  const [tryingId, setTryingId] = useState<string | null>(null)
  const [logosVersion, setLogosVersion] = useState(0)

  // 拉取公司与学校 Logo，确保模板广场与工作台预览一致显示品牌图标
  useEffect(() => {
    let alive = true
    const bump = () => {
      if (alive) setLogosVersion((v) => v + 1)
    }
    void fetchLogos().then(bump).catch(() => {})
    void fetchSchoolLogos().then(bump).catch(() => {})
    const off = onLogosLoaded(bump)
    return () => {
      alive = false
      off()
    }
  }, [])

  const previewResume = importedResume || DEFAULT_RESUME_TEMPLATE
  const builderPreviewData = useMemo(() => toBuilderResumeData(previewResume), [previewResume, logosVersion])

  const filteredTemplates = useMemo(
    () => TEMPLATE_METADATA.filter((tpl) => matchesFilter(tpl, activeTab, searchQuery)),
    [activeTab, searchQuery],
  )

  const handleCopy = useCallback(async (key: string, text: string, successMessage: string) => {
    const ok = await copyTextToClipboard(text)
    if (ok) {
      setCopiedKey(key)
      toast.success(successMessage)
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 2000)
    } else {
      toast.error(t('tpl.copyFail'))
    }
  }, [t])

  const handleTryTemplate = useCallback(
    async (templateId: string) => {
      if (tryingId) return
      if (!importedResume) {
        navigate(`/workspace/new?template=${encodeURIComponent(templateId)}`)
        return
      }
      setTryingId(templateId)
      try {
        const prepared = applyRequestedTemplate(importedResume, templateId)
        const saved = await saveResume(prepared)
        setCurrentResumeId(saved.id)
        toast.success(
          isAuthenticated
            ? t('tpl.savedCloud')
            : t('tpl.savedLocal'),
        )
        navigate(`/workspace/${saved.id}`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('tpl.loadFail'))
      } finally {
        setTryingId(null)
      }
    },
    [importedResume, isAuthenticated, navigate, t, tryingId],
  )

  const handleFileSelected = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const raw = await file.text()
      const parsed = parseImportedResumeJson(raw)
      setImportedResume(parsed)
      toast.success(t('tpl.importSuccess', { name: parsed.basic.name || t('tpl.localResumeFallback') }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('tpl.importFail'))
    }
  }, [t])

  const settingsForTemplate = useCallback((templateId: string): TemplateSettings => {
    return applyTemplatePreset(DEFAULT_TEMPLATE_SETTINGS, resolveBuilderTemplateType(templateId))
  }, [])

  const useStaticXeLatexPreview = useCallback(
    (tpl: TemplateMetadata) => Boolean(tpl.type === 'latex' && tpl.thumbnail && !importedResume),
    [importedResume],
  )

  const recommendedInView = useMemo(
    () => filteredTemplates.filter((tpl) => tpl.recommended),
    [filteredTemplates],
  )
  const otherInView = useMemo(
    () => filteredTemplates.filter((tpl) => !tpl.recommended),
    [filteredTemplates],
  )
  const singleColumnOtherInView = useMemo(
    () => otherInView.filter((tpl) => tpl.layout !== 'two-column'),
    [otherInView],
  )
  const twoColumnOtherInView = useMemo(
    () => otherInView.filter((tpl) => tpl.layout === 'two-column'),
    [otherInView],
  )

  const renderTemplateGrid = (items: TemplateMetadata[], sectionTestId?: string) => (
    <div
      data-testid={sectionTestId}
      className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {items.map((tpl) => {
        const promptKey = `prompt:${tpl.id}`
        const isCopied = copiedKey === promptKey
        const supportsCli = tpl.supportsCli !== false
        const isXeLatexStatic = useStaticXeLatexPreview(tpl)
        return (
          <article
            key={tpl.id}
            data-testid={`template-card-${tpl.id}`}
            className="ed-card group flex flex-col overflow-hidden transition-[box-shadow,border-color,transform] duration-150 hover:-translate-y-0.5"
          >
            {/* 顶部标签条（不遮挡简历正文抬头） */}
            <div className="flex items-center justify-between gap-2 border-b border-hairline bg-paper-100/80 px-3 py-2 neo:border-black">
              <span
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[10px] font-semibold neo:rounded-none',
                  tpl.type === 'latex'
                    ? 'border-amber-700/30 bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                    : supportsCli
                      ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-hairline bg-paper-50 text-ink-700',
                )}
              >
                {tpl.type === 'latex' ? t('tpl.tagLatex') : supportsCli ? t('tpl.tagCli') : t('tpl.tagWebOnly')}
              </span>
              {tpl.recommended && (
                <span className="rounded-md border border-brand bg-brand px-2 py-0.5 text-[10px] font-bold text-white neo:rounded-none neo:border-black">
                  {t('tpl.recommendedBadge')}
                </span>
              )}
            </div>

            {/* 真实渲染缩略图区 */}
            <div className="relative border-b border-hairline bg-paper-100 p-3 neo:border-black">
              <button
                type="button"
                onClick={() => setPreviewTemplate(tpl)}
                className="relative block w-full overflow-hidden border border-hairline bg-white text-left shadow-elev-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                aria-label={t('tpl.zoomAria', { name: tpl.name })}
              >
                {isXeLatexStatic ? (
                  <img
                    src={tpl.thumbnail}
                    alt={`${tpl.name} XeLaTeX`}
                    className="w-full aspect-[210/297] object-cover object-top bg-white"
                  />
                ) : (
                  <ScaledResumePreview
                    builderData={builderPreviewData}
                    settings={settingsForTemplate(tpl.id)}
                  />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900/0 opacity-0 transition-all group-hover:bg-slate-900/20 group-hover:opacity-100">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-900 shadow">
                    <Eye className="h-3.5 w-3.5" />
                    {t('tpl.zoomPreview')}
                  </span>
                </div>
              </button>
            </div>

            {/* 信息与操作 */}
            <div className="flex flex-1 flex-col justify-between gap-3 p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate text-base font-bold text-ink">
                    {tpl.name}
                  </h2>
                  <code className="shrink-0 rounded bg-paper-100 px-1.5 py-0.5 text-[11px] font-mono text-ink-700">
                    {tpl.id}
                  </code>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-ink-500">
                  {tpl.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleTryTemplate(tpl.id)}
                  disabled={tryingId === tpl.id}
                  className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-brand px-2.5 py-2 text-xs font-bold text-white transition-colors hover:bg-brand-deep disabled:opacity-60 neo:rounded-none neo:border neo:border-black"
                >
                  <Play className="h-3.5 w-3.5 shrink-0" />
                  <span>{importedResume ? t('tpl.applyTemplate') : t('tpl.tryOnline')}</span>
                </button>
                {supportsCli ? (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        promptKey,
                        buildSkillPrompt(tpl.id),
                        t('tpl.copyPromptToast', { text: buildSkillPrompt(tpl.id) }),
                      )
                    }
                    className={cn(
                      'inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors neo:rounded-none',
                      isCopied
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-hairline bg-paper-50 text-ink-700 hover:bg-paper-100 hover:text-ink neo:border-black',
                    )}
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('tpl.copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('tpl.copyPrompt')}</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(tpl)}
                    className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-paper-50 px-2.5 py-2 text-xs font-bold text-ink-700 transition-colors hover:bg-paper-100 hover:text-ink neo:rounded-none neo:border-black"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('tpl.zoomPreview')}</span>
                  </button>
                )}
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )

  return (
    <WorkspaceLayout>
      <div className="h-full overflow-y-auto ed-canvas text-ink">
        <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
          {/* 顶部说明与导入区 */}
          <section className="ed-card p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-deep neo:rounded-none neo:border-black">
                    <LayoutGrid className="h-3.5 w-3.5" />
                    {t('tpl.badgeCount', { n: TEMPLATE_METADATA.length })}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 neo:rounded-none">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {isAuthenticated ? t('tpl.authCloud') : t('tpl.authLocal')}
                  </span>
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  {t('tpl.heroTitle')}
                </h1>
                <p className="text-sm text-ink-500 max-w-3xl leading-relaxed">
                  {t('tpl.heroDesc')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  aria-label={t('tpl.fileAria')}
                  onChange={handleFileSelected}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-hairline bg-paper-50 px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-paper-100 neo:rounded-none neo:border-2 neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]"
                >
                  <FileJson className="h-4 w-4 text-brand" />
                  <span>{t('tpl.importJson')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/create-new', { state: { from: '/templates' } })}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-deep neo:rounded-none neo:border-2 neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]"
                >
                  <Upload className="h-4 w-4" />
                  <span>{t('tpl.importOrCreate')}</span>
                </button>
              </div>
            </div>

            {importedResume && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-sm neo:rounded-none neo:border-black">
                <div className="flex items-center gap-2 text-ink">
                  <Sparkles className="h-4 w-4 shrink-0 text-brand" />
                  <span>
                    {t('tpl.importingBanner', {
                      name: importedResume.basic.name || importedResume.title || t('tpl.localResumeFallback'),
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setImportedResume(null)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t('tpl.resetSample')}
                </button>
              </div>
            )}
          </section>

          {/* 筛选条与搜索 */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label={t('tpl.filterAria')}>
              {FILTER_TABS.map((tab) => {
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all neo:rounded-none',
                      active
                        ? 'border-brand bg-brand text-white shadow-elev-xs neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]'
                        : 'border-hairline bg-paper-50 text-ink-700 hover:border-paper-300 hover:text-ink neo:border-black/40',
                    )}
                  >
                    {t(tab.labelKey)}
                  </button>
                )
              })}
            </div>

            <label className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('tpl.searchPlaceholder')}
                className="w-full rounded-lg border border-hairline bg-paper-50 py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-400 focus:border-brand focus:outline-none neo:rounded-none neo:border-black/40"
              />
            </label>
          </div>

          {/* 模板卡片网格 */}
          {filteredTemplates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-paper-50/70 py-16 text-center neo:rounded-none">
              <p className="text-sm text-ink-500">{t('tpl.empty')}</p>
            </div>
          ) : activeTab === 'all' && recommendedInView.length > 0 && otherInView.length > 0 ? (
            <div className="space-y-6">
              <section className="space-y-3" aria-label={t('tpl.tab.recommended')}>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-700">
                    {t('tpl.sectionRecommended', { n: recommendedInView.length })}
                  </span>
                  <div className="h-px flex-1 bg-hairline" />
                </div>
                {renderTemplateGrid(recommendedInView, 'recommended-templates-section')}
              </section>

              <div data-testid="other-templates-section" className="space-y-6">
                {singleColumnOtherInView.length > 0 && (
                  <section className="space-y-3" aria-label={t('tpl.preferSingleCol')}>
                    <div className="flex items-center gap-2.5 py-1" role="separator" aria-label={t('tpl.preferSingleCol')}>
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-700">
                        {t('tpl.sectionSingleCol', { n: singleColumnOtherInView.length })}
                      </span>
                      <span className="rounded border border-brand/30 bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-deep neo:rounded-none">
                        {t('tpl.preferSingleCol')}
                      </span>
                      <div className="h-px flex-1 bg-hairline" />
                    </div>
                    {renderTemplateGrid(singleColumnOtherInView, 'single-column-templates-section')}
                  </section>
                )}

                {twoColumnOtherInView.length > 0 && (
                  <section className="space-y-3" aria-label={t('tpl.tab.twoCol')}>
                    <div className="flex items-center gap-2.5 py-1" role="separator" aria-label={t('tpl.tab.twoCol')}>
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-500">
                        {t('tpl.sectionTwoCol', { n: twoColumnOtherInView.length })}
                      </span>
                      <div className="h-px flex-1 bg-hairline" />
                    </div>
                    {renderTemplateGrid(twoColumnOtherInView, 'two-column-templates-section')}
                  </section>
                )}
              </div>
            </div>
          ) : (
            renderTemplateGrid(filteredTemplates)
          )}
        </div>
      </div>

      {/* 放大预览弹窗 */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={t('tpl.modalAria', { name: previewTemplate.name })}
          onClick={() => setPreviewTemplate(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-2xl border border-hairline bg-paper-50 shadow-elev-lg neo:rounded-none neo:border-2 neo:border-black neo:bg-white neo:shadow-[8px_8px_0px_0px_#000000]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-3.5 neo:border-black">
              <div className="flex items-center gap-2.5 min-w-0">
                <h3 className="truncate text-lg font-bold text-ink">
                  {previewTemplate.name}
                </h3>
                <code className="rounded bg-paper-100 px-2 py-0.5 text-xs font-mono text-ink-700">
                  {previewTemplate.id}
                </code>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {previewTemplate.supportsCli !== false && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        `modal-prompt:${previewTemplate.id}`,
                        buildSkillPrompt(previewTemplate.id),
                        t('tpl.copyPromptToast', { text: buildSkillPrompt(previewTemplate.id) }),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-paper-50 px-3 py-1.5 text-xs font-bold text-ink hover:bg-paper-100 neo:rounded-none neo:border-black"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t('tpl.modalCopyAgent')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleTryTemplate(previewTemplate.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-deep neo:rounded-none neo:border neo:border-black"
                >
                  <Play className="h-3.5 w-3.5" />
                  {importedResume ? t('tpl.modalApply') : t('tpl.modalTry')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  aria-label={t('tpl.modalClose')}
                  className="p-1.5 text-ink-500 hover:text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] flex-1 min-h-0 overflow-hidden">
              <div className="flex justify-center overflow-y-auto bg-paper-100 p-4 sm:p-6">
                <div className="w-full max-w-[794px] border border-hairline bg-white shadow-elev-md">
                  {useStaticXeLatexPreview(previewTemplate) ? (
                    <img
                      src={previewTemplate.thumbnail}
                      alt={`${previewTemplate.name} XeLaTeX`}
                      className="w-full h-auto block bg-white"
                    />
                  ) : (
                    <ScaledResumePreview
                      builderData={builderPreviewData}
                      settings={settingsForTemplate(previewTemplate.id)}
                      fallbackScale={1}
                      aspectClip={false}
                    />
                  )}
                </div>
              </div>

              <aside className="space-y-4 overflow-y-auto border-t border-hairline bg-paper-50 p-5 lg:border-t-0 lg:border-l neo:border-black">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-ink-400">{t('tpl.modalDescTitle')}</h4>
                  <p className="mt-1.5 text-sm text-ink-700">
                    {previewTemplate.description}
                  </p>
                  {previewTemplate.type === 'latex' && importedResume && (
                    <p className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                      {t('tpl.modalLatexImportedNote')}
                    </p>
                  )}
                  {previewTemplate.tags && previewTemplate.tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {previewTemplate.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-paper-100 px-2 py-0.5 text-xs text-ink-700"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {previewTemplate.supportsCli !== false ? (
                  <>
                    {previewTemplate.type === 'latex' && (
                      <div
                        data-testid="latex-remote-first-banner"
                        className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200"
                      >
                        <div className="font-bold">{t('tpl.modalCloudTitle')}</div>
                        <p className="leading-relaxed">
                          {t('tpl.modalCloudDesc', {
                            btn: importedResume ? t('tpl.modalApply') : t('tpl.modalTry'),
                          })}
                        </p>
                      </div>
                    )}

                    <div className="space-y-2 border-t border-hairline pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-ink-700">
                          <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand" />
                          {t('tpl.modalSendTo')}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              `side-prompt:${previewTemplate.id}`,
                              buildSkillPrompt(previewTemplate.id),
                              t('tpl.modalCopyPromptToast'),
                            )
                          }
                          className="shrink-0 whitespace-nowrap text-xs font-bold text-brand hover:underline"
                        >
                          {copiedKey === `side-prompt:${previewTemplate.id}` ? t('tpl.copiedBtn') : t('tpl.copyBtn')}
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-2.5 text-xs text-slate-100 font-mono">
                        {buildSkillPrompt(previewTemplate.id)}
                      </pre>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-ink-700">
                          <Terminal className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          {previewTemplate.type === 'latex'
                            ? t('tpl.modalCliLatex')
                            : t('tpl.modalCliHtml')}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              `side-cli:${previewTemplate.id}`,
                              buildCliCommand(previewTemplate.id),
                              t('tpl.modalCopyCliToast'),
                            )
                          }
                          className="shrink-0 whitespace-nowrap text-xs font-bold text-brand hover:underline"
                        >
                          {copiedKey === `side-cli:${previewTemplate.id}` ? t('tpl.copiedBtn') : t('tpl.copyBtn')}
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-2.5 text-xs text-emerald-300 font-mono">
                        {buildCliCommand(previewTemplate.id)}
                      </pre>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5 rounded-lg border border-hairline bg-paper-100 p-3 text-xs text-ink-700">
                    <div className="font-bold text-ink">{t('tpl.modalWebOnlyTitle')}</div>
                    <p>
                      {t('tpl.modalWebOnlyDesc')}
                    </p>
                  </div>
                )}

                <div className="border-t border-hairline pt-4 space-y-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-hairline bg-paper-100 px-3 py-2 text-xs font-bold text-ink hover:bg-paper-200 neo:rounded-none neo:border-black"
                  >
                    <FileJson className="h-3.5 w-3.5 text-brand" />
                    {t('tpl.modalImportJson')}
                  </button>
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}
    </WorkspaceLayout>
  )
}
