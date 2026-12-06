import React from 'react'
import { FileText } from 'lucide-react'
import { useOptionalResumeContext } from '../../contexts/ResumeContext'
import type { ResumeData } from '@/pages/Workspace/v2/types'

interface Props {
  resume:    ResumeData
  summary:   string
  onDismiss: () => void
}

export function ResumeGeneratedCard({ resume, summary, onDismiss }: Props) {
  // 可选 context：缺失时「使用这份简历」按钮 no-op，不抛错崩溃
  const ctx = useOptionalResumeContext()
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
          {resume.basic?.name && (
            <div className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">{resume.basic.name}</div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <span className={countClass}>{workCount} 段工作经历</span>
            {projectCount > 0 && <span className={countClass}>{projectCount} 个项目</span>}
            {educationCount > 0 && <span className={countClass}>{educationCount} 段教育经历</span>}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200/90 pt-4 dark:border-slate-700/80">
        <button
          type="button"
          onClick={() => { ctx?.setResume(resume); onDismiss() }}
          className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
        >
          导入到编辑器
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex-1 rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:focus-visible:ring-offset-slate-900"
        >
          放弃
        </button>
      </div>
    </div>
  )
}
