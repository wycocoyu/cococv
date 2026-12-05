/**
 * 顶栏操作按钮群(保存状态 / 皮肤切换 / 导入 / 导出)。
 * 原为整页宽 Header 一整行,现内联进预览工具栏右侧,省掉一整行高度。
 */
import { useEffect, useRef, useState } from 'react'
import { Upload, Sparkles, Palette } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import { ExportButton } from './ExportButton'
import { SaveStatusIndicator } from './SaveStatusIndicator'
import SkinPickerModal from './SkinPickerModal'
import type { AutoSaveStatus } from '../hooks/useAutoSaveResume'

interface HeaderActionsProps {
  saveStatus?: AutoSaveStatus
  saveError?: string | null
  onGlobalAIImport: () => void
  onExportJSON?: () => void
  onImportJSON?: () => void
  resumeData?: Record<string, any>
  resumeName?: string
  pdfBlob?: Blob | null
  onDownloadPDF?: () => void | Promise<void>
}

export function HeaderActions({
  saveStatus,
  saveError,
  onGlobalAIImport,
  onExportJSON,
  onImportJSON,
  resumeData,
  resumeName,
  pdfBlob,
  onDownloadPDF,
}: HeaderActionsProps) {
  const { t } = useLocale()
  const [importMenuOpen, setImportMenuOpen] = useState(false)
  const importMenuRef = useRef<HTMLDivElement>(null)
  const [skinPickerOpen, setSkinPickerOpen] = useState(false)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (importMenuRef.current && !importMenuRef.current.contains(event.target as Node)) {
        setImportMenuOpen(false)
      }
    }
    if (importMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [importMenuOpen])

  return (
    <div className="flex items-center gap-2 flex-wrap justify-start min-w-0 max-w-full">
      {/* 自动保存常驻状态 */}
      {saveStatus !== undefined && <SaveStatusIndicator status={saveStatus} error={saveError} />}

      {/* 界面皮肤:点击弹出选择框 */}
      <button
        onClick={() => setSkinPickerOpen(true)}
        title={t('ws.skinTitle')}
        aria-label={t('ws.skinBtn')}
        className={cn(
          'flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-hairline bg-paper-50 px-2.5 py-2',
          'text-sm font-semibold text-ink-700 transition-all duration-150',
          'hover:border-paper-300 hover:bg-paper-100 hover:text-ink active:scale-95',
          'neo:rounded-none neo:border-black neo:bg-white neo:font-bold neo:text-slate-700 neo:shadow-[2px_2px_0px_0px_#000000] neo:hover:bg-[#F1F2F5]',
          'dark:border-white dark:bg-[#1C1C1C] dark:text-slate-300 dark:shadow-[2px_2px_0px_0px_#ffffff]'
        )}
      >
        <Palette className="h-4 w-4 text-brand neo:text-blue-500" />
        {t('ws.skinBtn')}
      </button>

      <SkinPickerModal
        open={skinPickerOpen}
        onPicked={() => setSkinPickerOpen(false)}
        onClose={() => setSkinPickerOpen(false)}
      />

      {/* 统一导入下拉：AI 导入 / JSON 导入 */}
      {(onGlobalAIImport || onImportJSON) && (
        <div className="relative" ref={importMenuRef}>
          <button
            onClick={() => setImportMenuOpen((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-hairline bg-paper-50 px-3.5 py-2",
              "text-sm font-semibold text-ink-700 transition-all duration-150",
              "hover:border-paper-300 hover:bg-paper-100 hover:text-ink active:scale-95",
              "neo:rounded-none neo:border-black neo:bg-white neo:font-bold neo:text-slate-700 neo:shadow-[2px_2px_0px_0px_#000000] neo:hover:bg-[#F1F2F5]",
              "dark:border-white dark:bg-[#1C1C1C] dark:text-slate-300 dark:shadow-[2px_2px_0px_0px_#ffffff]"
            )}
          >
            <Upload className="h-4 w-4 text-brand neo:text-blue-500" />
            {t('ws.importBtn')}
          </button>

          {importMenuOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-hairline bg-paper-50 shadow-elev-lg neo:rounded-none neo:border-black neo:bg-white neo:shadow-[4px_4px_0px_0px_#000000] dark:border-slate-700/80 dark:bg-[#2A2A2A] dark:shadow-[4px_4px_0px_0px_#ffffff]">
              <button
                onClick={() => {
                  setImportMenuOpen(false)
                  onGlobalAIImport()
                }}
                className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-ink-700 transition-colors hover:bg-paper-100 neo:text-slate-700 neo:hover:bg-[#F1F2F5] dark:text-slate-200 dark:hover:bg-slate-700/50"
              >
                <Sparkles className="h-4 w-4 text-ink-500 neo:text-slate-900 dark:text-slate-100" />
                {t('ws.aiImport')}
              </button>
              {onImportJSON && (
                <button
                  onClick={() => {
                    setImportMenuOpen(false)
                    onImportJSON()
                  }}
                  className="flex w-full items-center gap-2 border-t border-hairline px-4 py-3 text-left text-sm font-medium text-ink-700 transition-colors hover:bg-paper-100 neo:border-black neo:text-slate-700 neo:hover:bg-[#F1F2F5] dark:border-slate-700/50 dark:text-slate-200 dark:hover:bg-slate-700/50"
                >
                  <Upload className="h-4 w-4 text-brand neo:text-blue-500" />
                  {t('ws.jsonImport')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 导出按钮（PDF/JSON） */}
      {resumeData && (
        <ExportButton
          resumeData={resumeData}
          resumeName={resumeName}
          onExportJSON={onExportJSON}
          pdfBlob={pdfBlob}
          onDownloadPDF={onDownloadPDF}
        />
      )}
    </div>
  )
}
