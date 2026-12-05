import React, { useState, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Copy, Pin } from 'lucide-react'
import { Card, CardContent, CardTitle, CardDescription, CardFooter } from './ui/card'
import { Button } from './ui/button'
import { FileText, Trash2 } from './Icons'
import { cn } from '@/lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import type { SavedResumeSummary } from '@/services/resumeStorage'

// 格式化时间为 年/月/日 时:分
const formatDateTime = (timestamp: number): string => {
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}/${month}/${day} ${hours}:${minutes}`
}

interface ResumeCardProps {
  resume: SavedResumeSummary
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onDuplicate?: (id: string) => void
  /** 卡片序号（从 1 开始） */
  index?: number
  /** 是否处于多选模式 */
  isMultiSelectMode?: boolean
  /** 是否被选中（用于批量删除） */
  isSelected?: boolean
  /** 选中状态变化回调 */
  onSelectChange?: (id: string, selected: boolean) => void
  /** 备注/别名变化回调 */
  onAliasChange?: (id: string, alias: string) => void
  /** 置顶切换回调 */
  onTogglePin?: (id: string) => void
}

export const ResumeCard: React.FC<ResumeCardProps> = ({
  resume,
  onEdit,
  onDelete,
  onDuplicate,
  index,
  isMultiSelectMode = false,
  isSelected = false,
  onSelectChange,
  onAliasChange,
  onTogglePin
}) => {
  const [isEditingAlias, setIsEditingAlias] = useState(false)
  const [aliasValue, setAliasValue] = useState(resume.alias || '')
  const inputRef = useRef<HTMLInputElement>(null)
  const { t } = useLocale()

  // 当进入编辑模式时，聚焦输入框
  useEffect(() => {
    if (isEditingAlias && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditingAlias])

  // 保存备注
  const saveAlias = () => {
    const trimmedAlias = aliasValue.trim()
    if (trimmedAlias !== (resume.alias || '')) {
      onAliasChange?.(resume.id, trimmedAlias)
    }
    setIsEditingAlias(false)
  }

  // 处理键盘事件
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      saveAlias()
    } else if (e.key === 'Escape') {
      setAliasValue(resume.alias || '')
      setIsEditingAlias(false)
    }
  }

  return (
    <div className="relative group">
      {typeof index === 'number' && index > 0 && (
        <div
          className={cn(
            'absolute top-4 z-20 pointer-events-none',
            isMultiSelectMode ? 'left-12' : 'left-4'
          )}
        >
          <div
            className={cn(
              'flex h-7 min-w-7 items-center justify-center rounded-lg px-2',
              'border border-hairline bg-paper-100 text-xs font-mono font-semibold tracking-tight text-ink-500',
              'neo:rounded-none neo:border-black neo:bg-slate-100 neo:text-slate-600 neo:shadow-[2px_2px_0px_0px_#000000]'
            )}
            title={`第 ${index} 个`}
          >
            {index}
          </div>
        </div>
      )}

      {/* 复选框容器 - 只在多选模式下显示 */}
      {isMultiSelectMode && onSelectChange && (
        <motion.div 
          className="absolute top-4 left-4 z-20"
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2 }}
        >
          <input
            type="checkbox"
            checked={isSelected}
            onChange={(e) => onSelectChange(resume.id, e.target.checked)}
            className={cn(
              "h-5 w-5 cursor-pointer rounded-md border border-hairline bg-paper-50 transition-all duration-200",
              "checked:border-brand checked:bg-brand",
              "focus:outline-none focus:ring-2 focus:ring-brand/40",
              "neo:rounded-none neo:border-2 neo:border-black neo:checked:bg-sky-500"
            )}
            title="选择此简历"
          />
        </motion.div>
      )}

      <Card
        className={cn(
          "resume-dashboard-card relative flex flex-col overflow-visible transition-[border-color,box-shadow,transform] duration-150",
          "group-hover:border-paper-300 group-hover:shadow-elev-md",
          "neo:bg-[#F2F1EA] neo:group-hover:shadow-none",
          resume.pinned && "border-brand/40 shadow-[0_4px_14px_rgba(66,133,244,0.14)] neo:border-blue-200",
          isMultiSelectMode && isSelected && "border-brand ring-2 ring-brand/20 neo:border-sky-500 neo:shadow-[4px_4px_0px_0px_#0ea5e9] neo:ring-0"
        )}
      >
        <CardContent className="resume-dashboard-card-content relative z-10 flex min-h-0 flex-1 flex-col items-center pt-9 text-center">
          <motion.div
            className="resume-dashboard-card-icon mb-4 rounded-xl border border-hairline bg-paper-100 p-3 text-ink-700 neo:rounded-none neo:border-2 neo:border-black neo:bg-[#E7E6DE] neo:text-black neo:shadow-[2px_2px_0px_0px_#000000]"
          >
            <FileText className="h-7 w-7" />
          </motion.div>

          <CardTitle className="resume-dashboard-card-title mb-2 min-h-7 max-w-full px-6 font-sans text-xl font-semibold leading-7 tracking-tight text-ink line-clamp-1 neo:text-black">
            {resume.name || t('dash.untitled')}
          </CardTitle>
          
          {/* 备注/别名区域 */}
          <div 
            className="resume-dashboard-card-alias mb-3 flex min-h-[28px] items-center justify-center px-6"
            onClick={(e) => e.stopPropagation()}
          >
            {isEditingAlias ? (
              <input
                ref={inputRef}
                type="text"
                value={aliasValue}
                onChange={(e) => setAliasValue(e.target.value)}
                onBlur={saveAlias}
                onKeyDown={handleKeyDown}
                placeholder={t('dash.aliasPlaceholder')}
                className={cn(
                  "w-full max-w-[200px] rounded-lg border border-hairline bg-paper-50 px-3 py-1.5 text-center text-sm text-ink",
                  "focus:border-brand focus:outline-none",
                  "neo:rounded-none neo:border-black neo:font-mono neo:text-black neo:shadow-[2px_2px_0px_0px_#000000]"
                )}
              />
            ) : (
              <button
                onClick={() => setIsEditingAlias(true)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm transition-colors duration-200",
                  resume.alias
                    ? "border border-hairline bg-paper-100 text-ink-700"
                    : "text-ink-400 hover:bg-paper-100 hover:text-ink",
                  "neo:rounded-none neo:font-mono neo:uppercase neo:tracking-wide",
                  resume.alias
                    ? "neo:border-black neo:bg-[#E5E5E0] neo:text-black"
                    : "neo:text-black/45 neo:hover:bg-[#E5E5E0] neo:hover:text-black"
                )}
                title={t('dash.editTitle')}
              >
                {resume.alias || t('dash.addAlias')}
              </button>
            )}
          </div>

          <div className="resume-dashboard-card-meta w-full max-w-[250px] border-t border-hairline pt-3 text-xs text-ink-500 neo:border-black/50 neo:font-mono neo:text-black/60">
            <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-left">
              <span>{t('dash.createdAt')}</span>
              <span className="text-right tabular-nums text-ink-500 neo:text-black/60">
                {formatDateTime(resume.createdAt)}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 neo:bg-green-700" />
                {t('dash.updatedAt')}
              </span>
              <span className="text-right tabular-nums text-ink-500 neo:text-black/60">
                {formatDateTime(resume.updatedAt)}
              </span>
            </div>
          </div>
        </CardContent>

        <CardFooter className="resume-dashboard-card-footer relative z-10 mt-auto flex-nowrap gap-2 px-4 pb-4 pt-0">
          {/* 置顶按钮 */}
          {onTogglePin && (
            <Button
              variant="ghost"
              className={cn(
                "h-10 w-10 shrink-0 rounded-lg border border-hairline p-0 transition-colors duration-150",
                resume.pinned
                  ? "border-brand bg-brand text-white hover:bg-brand-deep"
                  : "bg-paper-50 text-ink-500 hover:bg-paper-100 hover:text-ink",
                "neo:rounded-none neo:border-black neo:shadow-[2px_2px_0px_0px_#000000] neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none",
                resume.pinned
                  ? "neo:border-[#4285F4] neo:bg-[#4285F4] neo:text-white neo:shadow-[2px_2px_0px_0px_rgba(66,133,244,0.5)] neo:hover:bg-[#4285F4]"
                  : "neo:bg-white neo:text-black neo:hover:bg-slate-50"
              )}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(resume.id);
              }}
              title={resume.pinned ? t('dash.unpin') : t('dash.pin')}
            >
              <Pin className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="outline"
            className="h-10 min-w-0 flex-1 px-2"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(resume.id);
            }}
          >
            {t('common.edit')}
          </Button>
          {onDuplicate && (
            <Button
              variant="outline"
              className="h-10 min-w-0 flex-1 gap-1 px-2 neo:!border-slate-300 neo:!bg-slate-100 neo:!text-slate-800 neo:hover:!bg-slate-200"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate(resume.id);
              }}
              title={t('dash.copyTitle')}
              aria-label={t('dash.copyTitle')}
            >
              <Copy className="h-4 w-4 shrink-0 max-[270px]:hidden" />
              <span className="truncate">{t('dash.copy')}</span>
            </Button>
          )}
          <Button
            variant="ghost"
            className={cn(
              "h-10 w-10 shrink-0 rounded-lg border border-hairline bg-paper-50 p-0 text-ink-500 transition-colors duration-150",
              "hover:border-red-200 hover:bg-red-50 hover:text-red-600",
              "neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:text-black neo:shadow-[2px_2px_0px_0px_#000000]",
              "neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:bg-[#B91C1C] neo:hover:text-white neo:hover:shadow-none"
            )}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(resume.id);
            }}
            title={t('dash.deleteTitle')}
            aria-label={t('dash.deleteTitle')}
          >
            <Trash2 className="h-5 w-5" />
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
