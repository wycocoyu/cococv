/**
 * 侧边面板组件（编辑区的第一列）
 * 只保留「布局设置」（模块导航列表）+ 顶部一条「模板/排版」segmented 触发条。
 * 模板选择与排版设置已挪进设置抽屉（SettingsDrawer），由 EditPreviewLayout 以覆盖层渲染。
 */
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Layout, ChevronDown } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import type { MenuSection, GlobalSettings } from '../types'
import LayoutSetting from './LayoutSetting'
import { type TemplateType } from '../../../Builder/settings'
import type { SettingsDrawerTab } from './SettingsDrawer'

/** 统一模板选择：经典 XeLaTeX 或 Builder HTML 模板 */
export type TemplateSelection = { type: 'latex' } | { type: 'html'; template: TemplateType }

interface SidePanelProps {
  menuSections: MenuSection[]
  activeSection: string
  globalSettings: GlobalSettings
  setActiveSection: (id: string) => void
  toggleSectionVisibility: (id: string) => void
  updateMenuSections: (sections: MenuSection[]) => void
  reorderSections: (sections: MenuSection[]) => void
  updateGlobalSettings: (settings: Partial<GlobalSettings>) => void
  addCustomSection: () => void
  /** 当前展开的设置抽屉 tab；null 表示收起（用于 segmented 高亮） */
  settingsDrawer?: SettingsDrawerTab | null
  /** 点击 segmented：同 tab 收起，异 tab 切换/展开 */
  onToggleSettingsDrawer?: (tab: SettingsDrawerTab) => void
}

/**
 * 设置卡片容器，可选折叠（collapsible + defaultExpanded）
 */
export function SettingCard({
  icon: Icon,
  title,
  children,
  collapsible = false,
  defaultExpanded = true,
}: {
  icon: React.ElementType
  title: string
  children: React.ReactNode
  collapsible?: boolean
  defaultExpanded?: boolean
}) {
  const { t } = useLocale()
  const [expanded, setExpanded] = useState(defaultExpanded)
  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl',
        'bg-paper-50 dark:bg-slate-800/80',
        'border border-hairline dark:border-slate-700/80',
        'shadow-elev-xs neo:rounded-none neo:shadow-[2px_2px_0px_0px_#000000] dark:shadow-[2px_2px_0px_0px_#ffffff]'
      )}
    >
      {title && (
        <div className="border-b border-hairline px-4 pb-3 pt-4 dark:border-slate-700/80">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft neo:rounded-none neo:bg-[#D7E7FF]/50 dark:bg-slate-700/80">
                <Icon className="h-4 w-4 text-brand-deep neo:text-slate-600 dark:text-slate-300" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-ink dark:text-slate-100">
                {title}
              </span>
            </div>
            {collapsible && (
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                className="rounded p-1 text-ink-500 transition-colors hover:bg-paper-100 hover:text-ink dark:text-slate-400 dark:hover:bg-slate-700"
                title={expanded ? t('ws.side.collapse') : t('ws.side.expand')}
              >
                <ChevronDown className={cn('w-4 h-4 transition-transform', expanded && 'rotate-180')} />
              </button>
            )}
          </div>
        </div>
      )}
      {(!collapsible || expanded) && (
        <div className={cn('px-4', title ? 'py-4' : 'pt-4 pb-4')}>{children}</div>
      )}
    </div>
  )
}

/** 顶部 segmented 触发条：点「模板 / 排版」展开设置抽屉；再点当前项收起 */
function SettingsSegmented({
  settingsDrawer,
  onToggle,
}: {
  settingsDrawer: SettingsDrawerTab | null
  onToggle: (tab: SettingsDrawerTab) => void
}) {
  const { t } = useLocale()
  const items: { key: SettingsDrawerTab; label: string }[] = [
    { key: 'template', label: t('ws.side.tabTemplate') },
    { key: 'format', label: t('ws.side.tabFormat') },
  ]
  return (
    <div className="flex items-stretch overflow-hidden rounded-xl border border-hairline shadow-elev-xs neo:rounded-none neo:border-black neo:shadow-[2px_2px_0px_0px_#000000] dark:border-slate-100 dark:shadow-[2px_2px_0px_0px_#ffffff]">
      {items.map((item) => {
        const isActive = settingsDrawer === item.key
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onToggle(item.key)}
            className={cn(
              'flex-1 px-3 py-2 text-sm font-semibold transition-colors neo:font-mono neo:font-bold',
              isActive
                ? 'bg-brand text-white neo:bg-[#4285F4] neo:text-white'
                : 'bg-paper-50 text-ink-500 hover:bg-paper-100 hover:text-ink neo:bg-white neo:text-slate-700 neo:hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

export function SidePanel({
  menuSections,
  activeSection,
  setActiveSection,
  toggleSectionVisibility,
  updateMenuSections,
  reorderSections,
  addCustomSection,
  settingsDrawer = null,
  onToggleSettingsDrawer,
}: SidePanelProps) {
  const { t } = useLocale()
  return (
    <div className="h-full overflow-y-auto">
      <div className="p-4 space-y-4">
        {/* 设置触发条：展开模板 / 排版抽屉 */}
        {onToggleSettingsDrawer && (
          <SettingsSegmented settingsDrawer={settingsDrawer} onToggle={onToggleSettingsDrawer} />
        )}

        {/* 布局设置 */}
        <SettingCard icon={Layout} title="">
          <LayoutSetting
            menuSections={menuSections}
            activeSection={activeSection}
            setActiveSection={setActiveSection}
            toggleSectionVisibility={toggleSectionVisibility}
            updateMenuSections={updateMenuSections}
            reorderSections={reorderSections}
          />

          {/* 添加自定义模块按钮 */}
          <div className="space-y-2 py-4">
            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.9 }}
              onClick={addCustomSection}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-paper-300 bg-paper-50 px-3 py-2 text-sm font-medium text-ink-500 transition-colors hover:border-ink-300 hover:bg-paper-100 hover:text-ink neo:rounded-none neo:border-solid neo:border-brand/30 neo:bg-brand-soft/50 neo:hover:bg-brand-soft"
            >
              {t('ws.side.addCustom')}
            </motion.button>
          </div>
        </SettingCard>
      </div>
    </div>
  )
}

export default SidePanel
