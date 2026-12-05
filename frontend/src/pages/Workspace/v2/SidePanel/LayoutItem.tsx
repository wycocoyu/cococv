/**
 * 布局模块项组件
 * 支持拖拽排序、内联重命名、显示/隐藏；默认模块不显示删除按钮（仅支持隐藏），自定义模块可删除
 */
import { useState } from 'react'
import { motion, Reorder, useDragControls } from 'framer-motion'
import { Check, Eye, GripVertical, Pencil, Trash2, X } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import type { MenuSection } from '../types'

/** 默认模块 id：不允许删除，仅支持隐藏 */
const DEFAULT_SECTION_IDS = new Set([
  'education',
  'workExperience',
  'experience',
  'projects',
  'openSource',
  'skills',
  'awards',
  'selfEvaluation',
  'custom_research',  // 竞赛与科研：默认模块，仅支持隐藏（数据走自定义模块管线）
])

interface LayoutItemProps {
  item: MenuSection
  isBasic?: boolean
  activeSection: string
  setActiveSection: (id: string) => void
  toggleSectionVisibility: (id: string) => void
  updateMenuSections: (sections: MenuSection[]) => void
  menuSections: MenuSection[]
}

const LayoutItem = ({
  item,
  isBasic = false,
  activeSection,
  setActiveSection,
  toggleSectionVisibility,
  updateMenuSections,
  menuSections
}: LayoutItemProps) => {
  const { t } = useLocale()
  const dragControls = useDragControls()
  const [isRenaming, setIsRenaming] = useState(false)
  const [draftTitle, setDraftTitle] = useState(item.title)

  const startRename = (e?: React.SyntheticEvent) => {
    e?.stopPropagation()
    setDraftTitle(item.title)
    setIsRenaming(true)
  }

  const confirmRename = (e?: React.SyntheticEvent) => {
    e?.stopPropagation()
    const trimmed = draftTitle.trim()
    if (trimmed && trimmed !== item.title) {
      updateMenuSections(
        menuSections.map((section) =>
          section.id === item.id ? { ...section, title: trimmed } : section
        )
      )
    }
    setIsRenaming(false)
  }

  const cancelRename = (e?: React.SyntheticEvent) => {
    e?.stopPropagation()
    setDraftTitle(item.title)
    setIsRenaming(false)
  }

  // 基本信息模块（不可拖拽、不可删除）
  if (isBasic) {
    return (
      <div
        className={cn(
          'group mb-2 cursor-pointer rounded-xl border',
          'border-hairline bg-paper-50 hover:border-paper-300 hover:bg-paper-100',
          'neo:rounded-none neo:border-black neo:bg-white neo:hover:bg-[#F1F2F5]',
          'dark:border-white dark:bg-neutral-900/50 dark:hover:bg-[#2A2A2A]',
          activeSection === item.id &&
            'border-brand bg-brand-soft/40 text-ink neo:border-primary neo:bg-white neo:text-primary dark:border-primary'
        )}
        onClick={() => setActiveSection(item.id)}
      >
        <div className="flex items-center p-3 pl-[32px] space-x-3">
          <span
            className={cn(
              'text-lg ml-[12px]',
              'text-ink-500 neo:text-gray-600 dark:text-neutral-300'
            )}
          >
            {item.icon}
          </span>
          <span className="flex-1 text-xs font-semibold neo:font-mono neo:font-bold neo:uppercase neo:tracking-wide">{item.title}</span>
        </div>
      </div>
    )
  }

  // 可拖拽的模块项
  return (
    <Reorder.Item
      id={item.id}
      value={item}
      dragListener={false}
      dragControls={dragControls}
      className={cn(
        'group flex overflow-hidden rounded-xl border transition-opacity',
        'border-hairline bg-paper-50 hover:border-paper-300 hover:bg-paper-100',
        'neo:rounded-none neo:border-black neo:bg-white neo:hover:bg-[#F1F2F5]',
        'dark:border-white dark:bg-neutral-900/50 dark:hover:bg-[#2A2A2A]',
        activeSection === item.id &&
          'border-brand bg-brand-soft/40 text-ink neo:border-primary neo:bg-white neo:text-primary dark:border-primary',
        // 隐藏时显示淡透明
        !item.enabled && 'opacity-40'
      )}
      whileHover={{ scale: 1.01 }}
      whileDrag={{ scale: 1.02 }}
    >
      {/* 拖拽手柄 */}
      <div
        onPointerDown={(event) => {
          dragControls.start(event)
        }}
        className={cn(
          'flex w-8 shrink-0 touch-none items-center justify-center',
          'border-hairline neo:border-black dark:border-white',
          'cursor-grab hover:bg-paper-100 neo:hover:bg-[#F1F2F5] dark:hover:bg-neutral-800/50'
        )}
      >
        <GripVertical
          className={cn(
            'w-4 h-4',
            'text-ink-400 neo:text-gray-400 dark:text-neutral-400',
            'transform transition-transform group-hover:scale-110'
          )}
        />
      </div>

      {/* 模块内容 */}
      <div
        className="flex select-none items-center p-3 space-x-3 flex-1 cursor-pointer min-w-0"
        onClick={() => {
          if (!isRenaming) setActiveSection(item.id)
        }}
      >
        <div className="flex flex-1 items-center min-w-0 gap-1">
          <span
            className={cn(
              'text-lg mr-1 shrink-0',
              'text-gray-600 dark:text-neutral-300'
            )}
          >
            {item.icon}
          </span>
          {isRenaming ? (
            <div
              className="flex flex-1 items-center gap-1 min-w-0"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                autoFocus
                aria-label={`${t('ws.side.editTitle')} ${item.title}`}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') confirmRename(e)
                  else if (e.key === 'Escape') cancelRename(e)
                }}
                className="min-w-0 flex-1 bg-white dark:bg-neutral-800 border border-primary px-1.5 py-0.5 text-xs font-bold outline-none"
              />
              <button
                type="button"
                aria-label={t('common.confirm')}
                onClick={confirmRename}
                className="p-1 text-green-600 hover:bg-green-50 dark:hover:bg-neutral-700 shrink-0"
                title={t('common.confirm')}
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={t('common.cancel')}
                onClick={cancelRename}
                className="p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-700 shrink-0"
                title={t('common.cancel')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <>
              <span
                onDoubleClick={startRename}
                title={t('ws.side.clickEditTitle')}
                className="font-mono fresh:font-sans text-xs font-bold uppercase fresh:normal-case tracking-wide fresh:tracking-normal flex-1 truncate"
              >
                {item.title}
              </span>

              {/* 重命名按钮（内置模块与自定义模块均可修改名称） */}
              <button
                type="button"
                aria-label={`${t('ws.side.rename')} ${item.title}`}
                title={t('ws.side.rename')}
                onClick={startRename}
                onPointerDown={(e) => e.stopPropagation()}
                className={cn(
                  'p-1 rounded-none fresh:rounded-md opacity-70 group-hover:opacity-100 transition-opacity',
                  'hover:bg-[#F1F2F5] text-gray-500 hover:text-primary',
                  'dark:hover:bg-neutral-700 dark:text-neutral-400'
                )}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>

              {/* 显示/隐藏按钮 */}
              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                aria-label={`${item.enabled ? t('ws.side.hideSection') : t('ws.side.showSection')} ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleSectionVisibility(item.id)
                }}
                className={cn(
                  'p-1.5 rounded-none fresh:rounded-md',
                  DEFAULT_SECTION_IDS.has(item.id) ? 'mr-0' : 'mr-1',
                  'hover:bg-[#F1F2F5] text-gray-600',
                  'dark:hover:bg-neutral-700 dark:text-neutral-300'
                )}
              >
                <Eye className={cn('w-4 h-4', item.enabled ? 'text-primary' : 'text-gray-300')} />
              </motion.button>

              {/* 删除按钮：仅自定义模块显示，默认模块不允许删除 */}
              {!DEFAULT_SECTION_IDS.has(item.id) && (
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  aria-label={`${t('ws.side.deleteSection')} ${item.title}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    const currentIndex = menuSections.findIndex((s) => s.id === item.id)
                    updateMenuSections(
                      menuSections.filter((section) => section.id !== item.id)
                    )
                    if (currentIndex > 0) {
                      setActiveSection(menuSections[currentIndex - 1].id)
                    }
                  }}
                  className={cn(
                    'p-1.5 rounded-none fresh:rounded-md',
                    'hover:bg-[#F1F2F5] text-gray-600',
                    'dark:hover:bg-neutral-700 dark:text-neutral-300'
                  )}
                >
                  <Trash2 className="w-4 h-4 text-red-400" />
                </motion.button>
              )}
            </>
          )}
        </div>
      </div>
    </Reorder.Item>
  )
}

export default LayoutItem


