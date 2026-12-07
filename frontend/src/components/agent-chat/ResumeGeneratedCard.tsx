import React from 'react'
import { FileText, X } from 'lucide-react'
import { useOptionalResumeContext } from '../../contexts/ResumeContext'
import { useLocale } from '@/contexts/LocaleContext'
import type { ResumeData } from '@/pages/Workspace/v2/types'

interface Props {
  resume:    ResumeData
  summary:   string
  onDismiss?: () => void
  onOpenArtifact?: () => void
}

export function ResumeGeneratedCard({ resume, summary, onDismiss, onOpenArtifact }: Props) {
  const ctx = useOptionalResumeContext()
  const { locale } = useLocale()
  const isEn = locale === 'en'
  const workCount = (resume.workExperience?.length ?? 0) + (resume.experience?.length ?? 0)
  const projectCount = resume.projects?.length ?? 0
  const educationCount = resume.education?.length ?? 0
  const countClass = 'rounded-full bg-slate-100 px-2.5 py-1 text-xs tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300'

  return (
    <div className="my-2 min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-700/80 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50/70 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
          <FileText className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">{summary}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {resume.basic?.name && <span className={`${countClass} break-words`}>{resume.basic.name}</span>}
            {workCount > 0 && <span className={countClass}>{isEn ? `${workCount} work exp` : `${workCount} 段工作经历`}</span>}
            {projectCount > 0 && <span className={countClass}>{isEn ? `${projectCount} projects` : `${projectCount} 个项目`}</span>}
            {educationCount > 0 && <span className={countClass}>{isEn ? `${educationCount} education` : `${educationCount} 段教育经历`}</span>}
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="关闭产物卡片"
            onClick={onDismiss}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="mt-3 pl-[52px]">
        <button
          type="button"
          onClick={() => onOpenArtifact ? onOpenArtifact() : ctx?.setResume(resume)}
          disabled={!onOpenArtifact && !ctx}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900"
        >
          {isEn ? 'View resume' : '查看产物'} <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  )
}
