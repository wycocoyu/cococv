/**
 * 预览面板组件（第三列）
 * 支持 LaTeX PDF 渲染和 HTML 模板实时预览
 */
import { useState, useRef, useEffect, type ReactNode } from 'react'
import { Download, RefreshCw, FileText, Sparkles, Minus, Plus, AlertTriangle, Eye } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import { PDFViewerSelector } from '../../../../components/PDFEditor'
import ResumeRenderer from '../../../Builder/templates/ResumeRenderer'
import { PaginatedPreview } from '../../../Builder/components/PaginatedPreview'
import { toBuilderResumeData } from '../../../Builder/adapter'
import { fetchLogos, onLogosLoaded } from '../constants/companyLogos'
import { fetchSchoolLogos } from '../constants/schoolLogos'
import { withSettingsDefaults } from '../../../Builder/settings'
import { PAGE_DIMENSIONS } from '../../../Builder/pageDimensions'
import { FloatingPreviewToolbar } from '../components/FloatingPreviewToolbar'
import type { ResumeData } from '../types'
import type { PDFRenderMode } from '@/services/pdfRenderMode'
import { logPDFRenderModeChange } from '@/services/api'

// 与 backend/latex_generator.py 的 margin_map 保持一致（单位：英寸），用于换算边距参考线的比例
const LATEX_MARGIN_INCHES: Record<string, number> = {
  tight: 0.25,
  compact: 0.3,
  standard: 0.4,
  relaxed: 0.5,
  wide: 0.6,
}
// A4 页面尺寸（英寸），LaTeX 生成器固定用 a4paper
const A4_WIDTH_IN = 8.27
const A4_HEIGHT_IN = 11.69

interface PreviewPanelProps {
  resumeData?: ResumeData
  pdfBlob: Blob | null
  loading: boolean
  progress: string
  renderError?: string | null
  autoRenderPending?: boolean
  renderMode?: PDFRenderMode
  canUseRemoteRender?: boolean
  onRenderModeChange?: (mode: PDFRenderMode) => void
  onRender: () => void
  onDownload: () => void
  onEngineChange?: (engine: 'latex' | 'html') => void
  /** 顶栏操作按钮群(保存/皮肤/导入/导出),内联到工具栏右侧;原来是独立整行 */
  toolbarActions?: ReactNode
}

export function PreviewPanel({
  resumeData,
  pdfBlob,
  loading,
  progress,
  renderError = null,
  autoRenderPending = false,
  renderMode = 'local',
  canUseRemoteRender = false,
  onRenderModeChange = () => {},
  onRender,
  onDownload,
  onEngineChange,
  toolbarActions,
}: PreviewPanelProps) {
  const { t } = useLocale()
  const containerRef = useRef<HTMLDivElement>(null)
  const [autoScale, setAutoScale] = useState(1.0)
  const [userScale, setUserScale] = useState<number | null>(null)
  const [scalePercentInput, setScalePercentInput] = useState('')
  const [numPages, setNumPages] = useState(0)
  const [showMargin, setShowMargin] = useState(false)

  // Logo 加载时机：HTML 模板的公司/学校 Logo 由 adapter 用 getLogoUrl(key) 解析成 URL，
  // 依赖 logos 已缓存。预览可能在"没进过编辑经历面板"时就渲染，此处主动拉取并在到货后
  // bump 触发重渲（adapter 在渲染中内联调用，重渲即重新解析）。
  const [, setLogosVersion] = useState(0)
  useEffect(() => {
    let alive = true
    const bump = () => { if (alive) setLogosVersion((v) => v + 1) }
    void fetchLogos().then(bump).catch(() => {})
    void fetchSchoolLogos().then(bump).catch(() => {})
    const off = onLogosLoaded(bump) // 覆盖"别处已触发加载"的场景
    return () => { alive = false; off() }
  }, [])

  const isHTMLTemplate = resumeData?.templateType === 'html'
  const marginIn = LATEX_MARGIN_INCHES[resumeData?.globalSettings?.latexMargin || 'standard']
  const marginRatio = { x: marginIn / A4_WIDTH_IN, y: marginIn / A4_HEIGHT_IN }

  const MIN_SCALE = 0.5
  const MAX_SCALE = 2.5
  const ZOOM_STEP = 0.25
  const effectiveScale = userScale !== null ? userScale : autoScale

  // 根据容器宽度计算「适应宽度」缩放
  useEffect(() => {
    if (!containerRef.current || !pdfBlob || isHTMLTemplate) return
    const updateScale = () => {
      const container = containerRef.current
      if (!container) return
      const containerWidth = container.clientWidth - 16
      const baseWidth = 595
      const newScale = containerWidth / baseWidth
      setAutoScale((prev) => {
        const clamped = Math.max(MIN_SCALE, Math.min(newScale, MAX_SCALE))
        // 忽略微小变化：滚动条出现/消失会让容器宽度小幅抖动，
        // 若据此反复改 scale 会触发 PDF 反复重绘（闪烁），加阈值把它挡掉
        return Math.abs(clamped - prev) < 0.01 ? prev : clamped
      })
    }
    updateScale()
    const ro = new ResizeObserver(updateScale)
    ro.observe(containerRef.current)
    window.addEventListener('resize', updateScale)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', updateScale)
    }
  }, [pdfBlob, isHTMLTemplate])

  // 换简历/重新渲染时旧页数已不准确，清空等待新 PDF 上报
  useEffect(() => {
    if (!pdfBlob) setNumPages(0)
  }, [pdfBlob])

  const handleZoomOut = () => {
    const next = Math.max(MIN_SCALE, effectiveScale - ZOOM_STEP)
    setUserScale(next)
    setScalePercentInput('')
  }
  const handleZoomIn = () => {
    const next = Math.min(MAX_SCALE, effectiveScale + ZOOM_STEP)
    setUserScale(next)
    setScalePercentInput('')
  }
  const handleFitWidth = () => {
    setUserScale(null)
    setScalePercentInput('')
  }

  const displayPercent = Math.round(effectiveScale * 100)
  // 错误态来自 usePDFOperations 的独立 renderError：失败设置、渲染成功才清除（常驻），
  // 渲染中让位给进度显示，结束后若仍未成功则错误横幅回来——不会被下一次渲染永久顶掉。
  const hasRenderError = !isHTMLTemplate && !loading && !!renderError
  const showStatus = !isHTMLTemplate && (loading || autoRenderPending || hasRenderError)
  const statusText = loading
    ? (progress || t('ws.preview.updatingMsg'))
    : hasRenderError
      ? renderError!
      : t('ws.preview.debounceMsg')

  const applyPercentInput = (raw: string) => {
    const n = parseFloat(raw.replace(/[^\d.]/g, ''))
    if (!Number.isFinite(n)) return
    const scale = Math.max(50, Math.min(250, n)) / 100
    setUserScale(scale)
    setScalePercentInput('')
  }

  return (
    <div className="h-full flex flex-col min-w-0">
      {/* 工具栏 */}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3',
          'border-b border-hairline bg-paper-50',
          'neo:border-black neo:bg-white dark:border-slate-700/50 dark:bg-slate-800/70'
        )}
      >
        {/* 左组: 双引擎切换 (LaTeX / HTML) + 渲染按钮 + 缩放·边距·页数 */}
        <div className="flex items-center gap-3 flex-wrap min-w-0 max-w-full">
          {/* 双引擎切换 Segmented Control */}
          <div className="inline-flex max-w-full flex-wrap items-center rounded-xl border border-hairline bg-paper-100 p-0.5 neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:shadow-[1px_1px_0px_0px_#000000] dark:border-white dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onEngineChange?.('latex')}
              className={cn(
                'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-all neo:rounded-none neo:font-bold',
                !isHTMLTemplate
                  ? 'bg-brand text-white neo:bg-[#4285F4] neo:text-white neo:shadow-[1px_1px_0px_0px_#000000]'
                  : 'text-ink-500 hover:text-ink neo:text-slate-700 neo:hover:text-black dark:text-slate-300 dark:hover:text-white'
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{t('ws.preview.latexEngine')}</span>
            </button>
            <button
              type="button"
              onClick={() => onEngineChange?.('html')}
              className={cn(
                'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-all neo:rounded-none neo:font-bold',
                isHTMLTemplate
                  ? 'bg-emerald-600 text-white neo:shadow-[1px_1px_0px_0px_#000000]'
                  : 'text-ink-500 hover:text-ink neo:text-slate-700 neo:hover:text-black dark:text-slate-300 dark:hover:text-white'
              )}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('ws.preview.htmlEngine')}</span>
            </button>
          </div>

          {/* HTML 模板：显示实时预览标签 */}
          {isHTMLTemplate && (
            <span className="whitespace-nowrap rounded-md border border-emerald-600/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 neo:rounded-none neo:border-black neo:font-mono neo:font-bold neo:uppercase neo:tracking-wide neo:shadow-[1px_1px_0px_0px_#000000] dark:border-white dark:bg-emerald-900/30 dark:text-emerald-400">
              {t('ws.preview.instantBadge')}
            </span>
          )}

          {/* LaTeX 模板：显示渲染按钮 */}
          {!isHTMLTemplate && (
            <div className="flex items-center gap-3 flex-wrap min-w-0 max-w-full">
              {/* 渲染按钮 */}
              <button
                onClick={onRender}
                disabled={loading}
                className={cn(
                  'group relative overflow-hidden whitespace-nowrap rounded-xl bg-brand px-6 py-2.5',
                  'text-sm font-semibold tracking-tight text-white',
                  'disabled:cursor-not-allowed disabled:opacity-60',
                  'transition-all hover:bg-brand-deep active:scale-[0.98]',
                  'neo:rounded-none neo:border-2 neo:border-black neo:bg-[#4285F4] neo:text-white neo:font-bold neo:shadow-[3px_3px_0px_0px_#000000]',
                  'neo:hover:bg-[#3367D6] neo:hover:translate-x-[2px] neo:hover:translate-y-[2px] neo:hover:shadow-none neo:active:translate-x-[3px] neo:active:translate-y-[3px]',
                  'neo:disabled:hover:translate-x-0 neo:disabled:hover:translate-y-0 neo:disabled:hover:shadow-[3px_3px_0px_0px_#000000]',
                  'dark:border-white dark:shadow-[3px_3px_0px_0px_#ffffff]'
                )}
              >
                <span className="relative flex items-center gap-2">
                  <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
                  {loading ? t('ws.preview.updating') : autoRenderPending ? t('ws.preview.updateNow') : t('ws.preview.renderPdf')}
                </span>
              </button>
              {canUseRemoteRender && (
                <label className="relative">
                  <span className="sr-only">{t('ws.preview.selectEnv')}</span>
                  <select
                    value={renderMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as PDFRenderMode
                      console.info('[PDF TRACE][render-mode:change]', {
                        from: renderMode,
                        to: nextMode,
                      })
                      void logPDFRenderModeChange(renderMode, nextMode)
                      onRenderModeChange(nextMode)
                    }}
                    className={cn(
                      'min-w-[120px] rounded-xl border border-hairline bg-paper-50 px-4 py-2.5 pr-8 text-sm font-semibold text-ink',
                      'transition-colors hover:border-paper-300 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20',
                      'dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:border-slate-500'
                    )}
                    title={t('ws.preview.selectEnv')}
                  >
                    <option value="local">{t('ws.preview.localRender')}</option>
                    <option value="remote">{t('ws.preview.remoteRender')}</option>
                  </select>
                </label>
              )}
            </div>
          )}

        </div>

        {/* 右组:保存 / 皮肤 / 导入 / 导出(原独立整行,现内联到此) */}
        {toolbarActions && <div className="min-w-0 max-w-full flex items-center">{toolbarActions}</div>}
      </div>

      {/* 进度提示 */}
      {showStatus && (
        <div className={cn(
          "flex items-center gap-2 px-4 py-2.5 text-sm font-medium",
          hasRenderError
            ? "whitespace-pre-line border-b border-red-500/20 bg-red-500/10 text-red-600 dark:border-red-800/30 dark:text-red-400"
            : loading
              ? "border-b border-brand/20 bg-brand-soft text-brand-deep dark:border-indigo-800/30 dark:text-indigo-400"
              : "border-b border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-800/30 dark:text-amber-300"
        )}>
          {hasRenderError ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : loading ? (
            <Sparkles className="w-4 h-4 animate-pulse" />
          ) : (
            <FileText className="w-4 h-4" />
          )}
          <span className="min-w-0 flex-1">{statusText}</span>
          {hasRenderError && (
            <button
              type="button"
              onClick={onRender}
              className="shrink-0 rounded-md border border-red-300 dark:border-red-700 px-2 py-0.5 text-xs font-medium hover:bg-red-100 dark:hover:bg-red-900/40"
            >
              {t('ws.preview.retry')}
            </button>
          )}
        </div>
      )}

      {/* 预览区域：PDF 时仅 PDF 区域滚动，缩放栏固定在底部；HTML/空状态时整区可滚动 */}
      <div
        ref={isHTMLTemplate || !pdfBlob ? containerRef : undefined}
        className={cn(
          'flex-1 p-2 bg-paper-100 neo:bg-[#F6F3EC]',
          isHTMLTemplate || pdfBlob ? 'flex flex-col min-h-0 overflow-hidden' : 'overflow-auto'
        )}
      >
        {isHTMLTemplate ? (
          // HTML 模板：Builder 真分页预览（消费 globalSettings.builderSettings，
          // 页面按 A4/US Letter 真实尺寸分页，切换纸张有明确的视觉差异）
          (() => {
            const builderSettings = withSettingsDefaults(resumeData!.globalSettings?.builderSettings)
            const builderResumeData = toBuilderResumeData(resumeData!)
            const pageDims = PAGE_DIMENSIONS[builderSettings.pageSize]
            return (
              <>
                <PaginatedPreview resumeData={builderResumeData} settings={builderSettings} />
                {/* 导出源：屏幕外的连续渲染，供 Workspace 的 handleDownloadHtmlPDF 用
                    document.querySelector('.html-template-container') + html2pdf 抓取。
                    分页预览带缩放栏/页码/分页线等编辑态 UI，不适合直接当导出源；
                    这里保留与旧版一致的干净连续容器，导出结果不变。 */}
                <div aria-hidden="true" className="pointer-events-none" style={{ position: 'fixed', left: -9999, top: 0 }}>
                  <div
                    className="html-template-container bg-white shadow-lg"
                    style={{ width: `${pageDims.width}mm`, minHeight: `${pageDims.height}mm` }}
                  >
                    <ResumeRenderer resumeData={builderResumeData} settings={builderSettings} />
                  </div>
                </div>
              </>
            )
          })()
        ) : (
          // LaTeX 模板：PDF 预览（缩放/边距/页数在 PDF 渲染区下方的底部栏）
          <>
            {pdfBlob ? (
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-paper-100 neo:bg-[#F6F3EC]">
                <div
                  ref={containerRef}
                  className="flex-1 min-h-0 overflow-auto p-2"
                  style={{ scrollbarGutter: 'stable' }}
                >
                  <div className="flex justify-center w-full">
                    <PDFViewerSelector
                      pdfBlob={pdfBlob}
                      scale={effectiveScale}
                      onNumPagesChange={setNumPages}
                      showMarginGuides={showMargin}
                      marginRatio={marginRatio}
                    />
                  </div>
                </div>

                {/* 浮动操作栏：支持引擎切换、缩放、边距及快速导出 */}
                <FloatingPreviewToolbar
                  engine="latex"
                  onEngineChange={onEngineChange}
                  scale={effectiveScale}
                  onZoomIn={handleZoomIn}
                  onZoomOut={handleZoomOut}
                  onFitWidth={handleFitWidth}
                  isUserScale={userScale !== null}
                  showMargin={showMargin}
                  onToggleMargin={() => setShowMargin((s) => !s)}
                  onDownload={onDownload}
                />

                {/* 缩放 + 边距 + 页数：从顶部工具栏挪到 PDF 渲染区下方（第三列底部） */}
                <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-t border-hairline bg-paper-50 px-4 py-2 neo:border-black neo:bg-white dark:border-slate-700/50 dark:bg-slate-800/70">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={handleZoomOut}
                      disabled={effectiveScale <= MIN_SCALE}
                      className={cn(
                        'inline-flex h-8 w-8 items-center justify-center rounded-lg',
                        'border-none bg-transparent text-ink-500',
                        'transition-colors hover:bg-paper-100 hover:text-ink neo:rounded-none neo:text-slate-700 neo:hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10',
                        'disabled:opacity-50 disabled:pointer-events-none'
                      )}
                      title={t('ws.preview.zoomOut')}
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={scalePercentInput !== '' ? scalePercentInput : String(displayPercent)}
                      onChange={(e) => setScalePercentInput(e.target.value)}
                      onBlur={() => scalePercentInput !== '' && applyPercentInput(scalePercentInput)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur()
                        }
                      }}
                      className={cn(
                        'w-10 text-center font-mono fresh:font-sans text-xs rounded-none fresh:rounded-md bg-transparent border-none',
                        'text-slate-500 dark:text-slate-400',
                        'focus:outline-none focus:ring-1 focus:ring-blue-700 fresh:focus:ring-blue-200'
                      )}
                      title={t('ws.preview.zoomInputTitle')}
                    />
                    <span className="font-mono fresh:font-sans text-xs text-slate-500 dark:text-slate-400">%</span>
                    <button
                      type="button"
                      onClick={handleZoomIn}
                      disabled={effectiveScale >= MAX_SCALE}
                      className={cn(
                        'inline-flex items-center justify-center h-8 w-8 rounded-none fresh:rounded-md',
                        'bg-transparent border-none text-slate-700 dark:text-slate-300',
                        'hover:bg-slate-100 dark:hover:bg-white/10 transition-colors',
                        'disabled:opacity-50 disabled:pointer-events-none'
                      )}
                      title={t('ws.preview.zoomIn')}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    {userScale !== null && (
                      <button
                        type="button"
                        onClick={handleFitWidth}
                        className="ml-1 font-mono fresh:font-sans text-xs text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {t('ws.preview.fitWidth')}
                      </button>
                    )}
                  </div>

                  <div className="w-px h-5 bg-slate-300 dark:bg-white/20 mx-2" />

                  {/* 边距：虚线框 + 四角标记叠加在 PDF 页面上，随缩放联动 */}
                  <button
                    type="button"
                    onClick={() => setShowMargin((s) => !s)}
                    className={cn(
                      'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-none fresh:rounded-md font-mono fresh:font-sans text-xs transition-colors',
                      showMargin
                        ? 'bg-slate-200 dark:bg-white/10 border border-black fresh:border-slate-200 dark:border-white text-black dark:text-white'
                        : 'bg-transparent border-none text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                    )}
                    title={t('ws.preview.marginTitle')}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t('ws.preview.margin')}
                  </button>

                  <div className="w-px h-5 bg-slate-300 dark:bg-white/20 mx-2" />

                  {/* 页数：由 PDFViewer 加载完成后通过 onNumPagesChange 上报 */}
                  <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <FileText className="w-3.5 h-3.5" />
                    <span className="font-mono fresh:font-sans text-xs whitespace-nowrap">
                      {numPages > 0 ? t('ws.preview.pages', { n: numPages }) : '—'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center">
                <div className="text-center">
                  <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-paper-50 border border-hairline neo:rounded-none neo:border-black flex items-center justify-center">
                    <FileText className="w-10 h-10 text-ink-400" />
                  </div>
                  <p className="text-lg font-medium text-ink-500 mb-2">{t('ws.preview.emptyTitle')}</p>
                  <p className="text-sm text-ink-400">
                    {t('ws.preview.emptyHint')}
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default PreviewPanel
