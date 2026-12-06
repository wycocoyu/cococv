import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, FilePlus2, FileText, MessageSquare, Upload } from 'lucide-react'
import { getAllResumes } from '@/services/resumeStorage'
import type { SavedResume } from '@/services/storage/StorageAdapter'

interface ResumeSelectorProps {
  onSelect: (resume: SavedResume) => void
  onCreateResume?: () => void
  onImportResume?: () => void
  onFillCreatePrompt?: () => void
  onCancel?: () => void
  onLayoutChange?: () => void
  /** 打开时的初始步骤，默认入口卡片；传 'existing' 直达已有简历列表 */
  initialStep?: 'entry' | 'existing'
}

type SelectorStep = 'entry' | 'existing'
const RESUMES_PER_PAGE = 3
const SHELL_CLASS = 'my-4 min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-700/80 dark:bg-slate-900 sm:p-5'
const FOCUS_CLASS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900'
const ICON_BADGE_CLASS = 'flex shrink-0 items-center justify-center rounded-xl bg-blue-50/70 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400'
const PRIMARY_ACTION_CLASS = `rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 ${FOCUS_CLASS}`
const SECONDARY_ACTION_CLASS = `rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_CLASS}`
const ENTRY_ACTION_CLASS = `group flex min-w-0 items-center justify-center gap-2 rounded-2xl border border-slate-200/90 bg-white px-3 py-3 text-slate-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 dark:hover:text-blue-400 ${FOCUS_CLASS}`
const GHOST_ACTION_CLASS = `shrink-0 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_CLASS}`

export const ResumeSelector: React.FC<ResumeSelectorProps> = ({
  onSelect,
  onCreateResume,
  onImportResume,
  onFillCreatePrompt,
  onCancel,
  onLayoutChange,
  initialStep = 'entry',
}) => {
  const [resumes, setResumes] = useState<SavedResume[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<SelectorStep>(initialStep)
  const [showEmptyResumeDialog, setShowEmptyResumeDialog] = useState(false)
  const [currentPage, setCurrentPage] = useState(0)

  useEffect(() => {
    const loadResumes = async () => {
      try {
        setLoading(true)
        const allResumes = await getAllResumes()
        setResumes(allResumes)
        setError(null)
      } catch (err) {
        console.error('Failed to load resumes:', err)
        setError('加载简历列表失败，请稍后重试。')
      } finally {
        setLoading(false)
      }
    }

    void loadResumes()
  }, [])

  useEffect(() => {
    if (step !== 'existing') return
    if (loading || error) return
    if (resumes.length > 0) return

    // 列表为空时，回到入口并给出明确引导，而不是停留在空白列表页。
    setStep('entry')
    setShowEmptyResumeDialog(true)
  }, [step, loading, error, resumes.length])

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp)
    return `${date.getMonth() + 1}/${date.getDate()}`
  }

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(resumes.length / RESUMES_PER_PAGE)),
    [resumes.length],
  )

  const pagedResumes = useMemo(() => {
    const start = currentPage * RESUMES_PER_PAGE
    return resumes.slice(start, start + RESUMES_PER_PAGE)
  }, [resumes, currentPage])

  useEffect(() => {
    onLayoutChange?.()
  }, [step, loading, resumes.length, error, showEmptyResumeDialog, currentPage, onLayoutChange])

  useEffect(() => {
    setCurrentPage(0)
  }, [step, resumes.length])

  useEffect(() => {
    if (currentPage < totalPages) return
    setCurrentPage(Math.max(0, totalPages - 1))
  }, [currentPage, totalPages])

  const handleSelectExistingClick = () => {
    if (loading || error) {
      setStep('existing')
      return
    }
    if (resumes.length === 0) {
      setShowEmptyResumeDialog(true)
      return
    }
    setStep('existing')
  }

  const noResumeDialog = showEmptyResumeDialog ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="no-resume-title"
      aria-describedby="no-resume-description"
    >
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={() => setShowEmptyResumeDialog(false)}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-sm rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl dark:border-slate-700/80 dark:bg-slate-900">
        <div className={`mb-4 size-11 ${ICON_BADGE_CLASS}`}>
          <FileText className="size-5" />
        </div>
        <h3 id="no-resume-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
          当前没有可用简历
        </h3>
        <p id="no-resume-description" className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          还没有检测到已保存简历，是否前往新建简历页面？
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setShowEmptyResumeDialog(false)}
            className={`flex-1 ${SECONDARY_ACTION_CLASS}`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              setShowEmptyResumeDialog(false)
              onCreateResume?.()
            }}
            className={`flex-1 ${PRIMARY_ACTION_CLASS}`}
          >
            去新建简历
          </button>
        </div>
      </div>
    </div>
  ) : null

  if (step === 'entry') {
    return (
      <>
        <div className={SHELL_CLASS}>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">开始处理简历</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">选择一种方式开始</p>
            </div>
            {onCancel && (
              <button type="button" onClick={onCancel} className={GHOST_ACTION_CLASS}>
                取消
              </button>
            )}
          </div>

          {onFillCreatePrompt && (
            <button
              type="button"
              onClick={onFillCreatePrompt}
              className={`group flex w-full items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/70 dark:border-slate-700/80 dark:bg-slate-900 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 ${FOCUS_CLASS}`}
            >
              <span className={`size-10 ${ICON_BADGE_CLASS}`}>
                <MessageSquare className="size-[18px]" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">对话创建简历</span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">推荐</span>
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">像聊天一样说说经历，我来帮你生成</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-slate-400 transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400" />
            </button>
          )}

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button type="button" onClick={() => onImportResume?.()} className={ENTRY_ACTION_CLASS}>
              <Upload className="size-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={2} />
              <span className="text-xs font-semibold">导入简历</span>
            </button>

            <button type="button" onClick={() => onCreateResume?.()} className={ENTRY_ACTION_CLASS}>
              <FilePlus2 className="size-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={2} />
              <span className="text-xs font-semibold">新建简历</span>
            </button>

            <button type="button" onClick={handleSelectExistingClick} className={ENTRY_ACTION_CLASS}>
              <FileText className="size-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={2} />
              <span className="text-xs font-semibold">选择已有</span>
            </button>
          </div>
        </div>
        {noResumeDialog}
      </>
    )
  }

  if (loading) {
    return (
      <div className={SHELL_CLASS} role="status">
        <div className="flex items-center gap-3 text-blue-600 dark:text-blue-400">
          <div className={`size-10 ${ICON_BADGE_CLASS}`}>
            <div className="size-5 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
          </div>
          <span className="text-sm">正在加载简历列表...</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <>
        <div className={SHELL_CLASS}>
          <p role="alert" className="text-sm leading-relaxed text-amber-700 dark:text-amber-300">
            暂时无法读取远端简历列表。你可以先新建简历，或稍后重试。
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {onCreateResume && (
              <button type="button" onClick={onCreateResume} className={`flex-1 ${PRIMARY_ACTION_CLASS}`}>
                去新建简历
              </button>
            )}
            <button type="button" onClick={() => setStep('entry')} className={`flex-1 ${SECONDARY_ACTION_CLASS}`}>
              返回
            </button>
          </div>
        </div>
        {noResumeDialog}
      </>
    )
  }

  if (resumes.length === 0) {
    return (
      <>
        <div className={SHELL_CLASS}>
          <div className="py-4 text-center">
            <div className={`mx-auto mb-3 size-10 ${ICON_BADGE_CLASS}`}>
              <FileText className="size-5" />
            </div>
            <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-200">暂无可用简历</p>
            <p className="text-pretty text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              请先创建一份简历，再回到 Agent 中加载。
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {onCreateResume && (
              <button type="button" onClick={onCreateResume} className={`flex-1 ${PRIMARY_ACTION_CLASS}`}>
                去创建
              </button>
            )}
            <button type="button" onClick={() => setStep('entry')} className={`flex-1 ${SECONDARY_ACTION_CLASS}`}>
              返回
            </button>
          </div>
        </div>
        {noResumeDialog}
      </>
    )
  }

  return (
    <>
      <div className={SHELL_CLASS}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
            <div className={`size-10 ${ICON_BADGE_CLASS}`}>
              <FileText className="size-[18px]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-balance text-base font-semibold text-slate-900 dark:text-slate-100">选择一份简历</h3>
              <p className="mt-1 text-pretty text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                点击卡片后会在右侧展示 PDF 预览。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {totalPages > 1 && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-50 p-1 dark:border-slate-700/80 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.max(0, prev - 1))}
                  disabled={currentPage === 0}
                  className={`size-8 rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-blue-400 ${FOCUS_CLASS}`}
                  aria-label="上一页"
                  title="上一页"
                >
                  <ChevronLeft className="mx-auto size-4" />
                </button>
                <span className="px-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {currentPage + 1}/{totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages - 1, prev + 1))}
                  disabled={currentPage >= totalPages - 1}
                  className={`size-8 rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-blue-400 ${FOCUS_CLASS}`}
                  aria-label="下一页"
                  title="下一页"
                >
                  <ChevronRight className="mx-auto size-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setStep('entry')}
              className={`inline-flex items-center gap-1 ${GHOST_ACTION_CLASS}`}
            >
              <ArrowLeft className="size-3.5" />
              返回
            </button>
            {onCancel && (
              <button type="button" onClick={onCancel} className={GHOST_ACTION_CLASS}>
                取消
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {pagedResumes.map((resume) => (
            <button
              key={resume.id}
              type="button"
              onClick={() => onSelect(resume)}
              className={`group/card flex min-w-0 flex-col items-center rounded-2xl border border-slate-200/90 bg-white p-4 text-center shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/70 dark:border-slate-700/80 dark:bg-slate-900 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 ${FOCUS_CLASS}`}
            >
              <div className={`mb-3 size-11 ${ICON_BADGE_CLASS}`}>
                <FileText className="size-5" />
              </div>

              <h4 title={resume.name || '未命名简历'} className="w-full truncate text-sm font-semibold text-slate-900 transition-colors group-hover/card:text-blue-600 dark:text-slate-100 dark:group-hover/card:text-blue-400">
                {resume.name || '未命名简历'}
              </h4>

              <div className="mt-1.5 flex min-h-[18px] w-full items-center justify-center">
                {resume.alias && resume.alias.trim() !== '' ? (
                  <span className="max-w-full break-words rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {resume.alias.trim()}
                  </span>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">简历</span>
                )}
              </div>

              <div className="mt-3 w-full border-t border-slate-200/90 pt-2.5 dark:border-slate-700/80">
                <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  更新于 {formatDate(resume.updatedAt)}
                </p>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">共 {resumes.length} 份简历可选</p>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              {Array.from({ length: totalPages }).map((_, idx) => (
                <button
                  key={`page-dot-${idx}`}
                  type="button"
                  onClick={() => setCurrentPage(idx)}
                  className={`group flex size-7 items-center justify-center rounded-full ${FOCUS_CLASS}`}
                  aria-label={`第 ${idx + 1} 页`}
                  aria-current={idx === currentPage ? 'page' : undefined}
                  title={`第 ${idx + 1} 页`}
                >
                  <span className={`h-1.5 rounded-full transition-colors ${
                    idx === currentPage ? 'w-4 bg-blue-600 dark:bg-blue-400' : 'w-1.5 bg-slate-300 group-hover:bg-slate-400 dark:bg-slate-600 dark:group-hover:bg-slate-500'
                  }`} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {noResumeDialog}
    </>
  )
}

export default ResumeSelector
