import React from 'react'
import { Minus, Plus, Eye, Download, Sparkles, Maximize2, FileText } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useLocale } from '@/contexts/LocaleContext'

export interface FloatingPreviewToolbarProps {
  engine?: 'latex' | 'html'
  onEngineChange?: (engine: 'latex' | 'html') => void
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFitWidth?: () => void
  isUserScale?: boolean
  showMargin?: boolean
  onToggleMargin?: () => void
  onDownload?: () => void
  onAutoFit?: () => void
  numPages?: number
  className?: string
}

export const FloatingPreviewToolbar: React.FC<FloatingPreviewToolbarProps> = ({
  engine = 'latex',
  onEngineChange,
  scale,
  onZoomIn,
  onZoomOut,
  onFitWidth,
  isUserScale = false,
  showMargin = false,
  onToggleMargin,
  onDownload,
  onAutoFit,
  numPages,
  className,
}) => {
  const { t } = useLocale()
  const percent = Math.round(scale * 100)

  return (
    <div
      className={cn(
        'absolute bottom-6 left-1/2 -translate-x-1/2 z-30',
        'flex items-center gap-2 px-3 py-1.5 rounded-full',
        'backdrop-blur-md bg-paper-50/90 border border-hairline shadow-floating text-xs',
        'text-ink-700 transition-all duration-200 select-none neo:rounded-none neo:border-2 neo:border-black',
        className
      )}
    >
      {/* 引擎切换器 */}
      {onEngineChange && (
        <div className="flex items-center bg-paper-100 rounded-full p-0.5 border border-hairline neo:rounded-none">
          <button
            type="button"
            onClick={() => onEngineChange('latex')}
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all neo:rounded-none',
              engine === 'latex'
                ? 'bg-paper-50 text-brand shadow-elev-xs'
                : 'text-ink-500 hover:text-ink'
            )}
            title={t('ws.preview.switchLatex')}
          >
            LaTeX
          </button>
          <button
            type="button"
            onClick={() => onEngineChange('html')}
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all neo:rounded-none',
              engine === 'html'
                ? 'bg-paper-50 text-brand shadow-elev-xs'
                : 'text-ink-500 hover:text-ink'
            )}
            title={t('ws.preview.switchHtml')}
          >
            HTML
          </button>
        </div>
      )}

      {onEngineChange && <div className="w-px h-4 bg-hairline" />}

      {/* 缩放控制组 */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onZoomOut}
          disabled={scale <= 0.5}
          className="p-1 rounded-full hover:bg-paper-100 disabled:opacity-40 transition-colors"
          title={t('ws.preview.zoomOut')}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono text-[11px] font-semibold min-w-[36px] text-center">
          {percent}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          disabled={scale >= 2.5}
          className="p-1 rounded-full hover:bg-paper-100 disabled:opacity-40 transition-colors"
          title={t('ws.preview.zoomIn')}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        {isUserScale && onFitWidth && (
          <button
            type="button"
            onClick={onFitWidth}
            className="p-1 text-brand hover:bg-brand-soft rounded-full transition-colors"
            title={t('ws.preview.fitWidth')}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 边距参考线切换 */}
      {onToggleMargin && (
        <>
          <div className="w-px h-4 bg-hairline" />
          <button
            type="button"
            onClick={onToggleMargin}
            className={cn(
              'flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium transition-colors neo:rounded-none',
              showMargin
                ? 'bg-brand-soft text-brand-deep font-semibold'
                : 'text-ink-500 hover:bg-paper-100 hover:text-ink'
            )}
            title={t('ws.preview.marginTitle')}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{t('ws.preview.margin')}</span>
          </button>
        </>
      )}

      {/* 页数：由 PDFViewer 加载完成后通过 onNumPagesChange 上报 */}
      {typeof numPages === 'number' && numPages > 0 && (
        <>
          <div className="w-px h-4 bg-hairline" />
          <div
            className="flex items-center gap-1 px-1.5 text-[11px] font-mono text-ink-500 whitespace-nowrap"
            data-testid="floating-toolbar-pages"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{t('ws.preview.pages', { n: numPages })}</span>
          </div>
        </>
      )}

      {/* 自动一页自适应 */}
      {onAutoFit && (
        <>
          <div className="w-px h-4 bg-hairline" />
          <button
            type="button"
            onClick={onAutoFit}
            className="flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
            title={t('ws.preview.autoFitTitle')}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('ws.preview.autoFit')}</span>
          </button>
        </>
      )}

      {/* 快速导出 */}
      {onDownload && (
        <>
          <div className="w-px h-4 bg-hairline" />
          <button
            type="button"
            onClick={onDownload}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-brand text-white hover:bg-brand-deep shadow-sm transition-colors neo:rounded-none"
            title={t('ws.preview.quickExportTitle')}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('ws.export.btn')}</span>
          </button>
        </>
      )}
    </div>
  )
}
