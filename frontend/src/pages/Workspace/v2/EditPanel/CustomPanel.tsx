/**
 * 自定义模块面板（支持版式切换、字段配置、自由文本时间与单模块样式快捷调节）
 */
import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Eye,
  PlusCircle,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { cn } from '../../../../lib/utils'
import { useOptionalResumeContext } from '@/contexts/ResumeContext'
import type {
  CustomFieldConfig,
  CustomItem,
  CustomSectionConfig,
  CustomSectionLayout,
  ModuleLayoutStyle,
  SectionStyleOverride,
} from '../types'
import Field from './Field'
import {
  EDITOR_ADD_BUTTON_CLASS,
  EDITOR_CONTROL_CLASS,
  EDITOR_INSET_CLASS,
  EDITOR_ITEM_BODY_CLASS,
  EDITOR_ITEM_CLASS,
  EDITOR_PANEL_CLASS,
} from './editorStyles'
import { MonthYearRangePicker } from '../shared/MonthYearRangePicker'
import { PLAIN_BLACK_COLOR } from '../../../Builder/settings'

export const DEFAULT_CUSTOM_FIELDS: CustomFieldConfig[] = [
  { key: 'title', label: '标题', visible: true, placeholder: '留空则仅显示正文或副标题' },
  { key: 'subtitle', label: '副标题', visible: true, placeholder: '如：角色 / 机构 / 等级' },
  { key: 'dateRange', label: '时间', visible: true, inputMode: 'dateRange', placeholder: '如：2024.09 - 至今' },
  { key: 'description', label: '描述', visible: true, placeholder: '请输入内容描述...' },
]

export const CUSTOM_LAYOUT_OPTIONS: Array<{
  value: CustomSectionLayout
  label: string
  hint: string
}> = [
  { value: 'structured', label: '结构化条目', hint: '标题 + 副标题 + 时间 + 详情' },
  { value: 'bullets', label: '要点列表', hint: '标题（可选）+ 富文本列表' },
  { value: 'text', label: '纯文本段落', hint: '自由排版正文段落' },
  { value: 'keyValue', label: '键值属性', hint: '属性名 + 值（适合语言/证书）' },
]

export const CUSTOM_SECTION_PRESETS: Array<{
  id: string
  label: string
  config: CustomSectionConfig
}> = [
  {
    id: 'research',
    label: '竞赛科研',
    config: {
      layout: 'structured',
      fields: [
        { key: 'title', label: '项目/竞赛名称', visible: true, placeholder: '如：中国研究生数学建模竞赛' },
        { key: 'subtitle', label: '角色/奖项', visible: true, placeholder: '如：队长 · 全国一等奖' },
        { key: 'dateRange', label: '时间', visible: true, inputMode: 'dateRange' },
        { key: 'description', label: '核心成果', visible: true, placeholder: '简述研究内容与成果...' },
      ],
    },
  },
  {
    id: 'publication',
    label: '论文/专利',
    config: {
      layout: 'structured',
      fields: [
        { key: 'title', label: '论文/专利题目', visible: true, placeholder: '请输入题目' },
        { key: 'subtitle', label: '期刊/作者位次', visible: true, placeholder: '如：CCF-A · 一作' },
        { key: 'dateRange', label: '发表/授权时间', visible: true, inputMode: 'text', placeholder: '如：2025 / 在审' },
        { key: 'description', label: '摘要与链接', visible: true, placeholder: '研究要点或 DOI 链接...' },
      ],
    },
  },
  {
    id: 'certificate',
    label: '语言/证书',
    config: {
      layout: 'keyValue',
      fields: [
        { key: 'title', label: '类别/语言', visible: true, placeholder: '如：英语能力 / 资格证书' },
        { key: 'subtitle', label: '成绩/等级', visible: true, placeholder: '如：雅思 7.5 / CET-6 620' },
        { key: 'dateRange', label: '获得时间', visible: false, inputMode: 'text' },
        { key: 'description', label: '补充说明', visible: false },
      ],
    },
  },
  {
    id: 'prose',
    label: '自由文本',
    config: {
      layout: 'text',
      fields: [
        { key: 'title', label: '小标题', visible: false },
        { key: 'subtitle', label: '副标题', visible: false },
        { key: 'dateRange', label: '时间', visible: false, inputMode: 'text' },
        { key: 'description', label: '正文内容', visible: true, placeholder: '自由输入本模块的正文内容...' },
      ],
    },
  },
]

export function normalizeCustomSectionConfig(raw?: CustomSectionConfig): CustomSectionConfig {
  const layout: CustomSectionLayout = raw?.layout || 'structured'
  const byKey = new Map((raw?.fields || []).map((f) => [f.key, f]))
  const fields: CustomFieldConfig[] = DEFAULT_CUSTOM_FIELDS.map((def) => {
    const custom = byKey.get(def.key)
    if (!custom) {
      if (layout === 'text') {
        return { ...def, visible: def.key === 'description' }
      }
      if (layout === 'bullets') {
        return { ...def, visible: def.key === 'title' || def.key === 'description' }
      }
      if (layout === 'keyValue') {
        return {
          ...def,
          label: def.key === 'title' ? '属性名' : def.key === 'subtitle' ? '内容值' : def.label,
          visible: def.key === 'title' || def.key === 'subtitle',
        }
      }
      return { ...def }
    }
    return { ...def, ...custom }
  })
  return { layout, fields }
}

interface CustomPanelProps {
  sectionId: string
  items: CustomItem[]
  onCreate: (sectionId: string) => void
  onUpdate: (sectionId: string, item: CustomItem) => void
  onDelete: (sectionId: string, itemId: string) => void
  onReorder?: (sectionId: string, items: CustomItem[]) => void
  config?: CustomSectionConfig
  onUpdateConfig?: (sectionId: string, config: CustomSectionConfig) => void
  sectionStyle?: SectionStyleOverride
  onUpdateSectionStyle?: (sectionId: string, style: SectionStyleOverride | null) => void
}

function CustomItemCard({
  sectionId,
  item,
  index,
  total,
  config,
  onUpdate,
  onDelete,
  onMove,
}: {
  sectionId: string
  item: CustomItem
  index: number
  total: number
  config: CustomSectionConfig
  onUpdate: (sectionId: string, item: CustomItem) => void
  onDelete: (sectionId: string, itemId: string) => void
  onMove?: (index: number, delta: -1 | 1) => void
}) {
  const [expanded, setExpanded] = useState(true)

  const handleChange = (field: keyof CustomItem, value: string | boolean) => {
    onUpdate(sectionId, { ...item, [field]: value })
  }

  const fieldMap = useMemo(
    () => new Map((config.fields || DEFAULT_CUSTOM_FIELDS).map((f) => [f.key, f])),
    [config.fields],
  )
  const titleCfg = fieldMap.get('title') || DEFAULT_CUSTOM_FIELDS[0]
  const subtitleCfg = fieldMap.get('subtitle') || DEFAULT_CUSTOM_FIELDS[1]
  const dateCfg = fieldMap.get('dateRange') || DEFAULT_CUSTOM_FIELDS[2]
  const descCfg = fieldMap.get('description') || DEFAULT_CUSTOM_FIELDS[3]

  const isTextOnly = config.layout === 'text'
  const showTitle = !isTextOnly && titleCfg.visible
  const showSubtitle = (config.layout === 'structured' || config.layout === 'keyValue') && subtitleCfg.visible
  const showDateRange = config.layout === 'structured' && dateCfg.visible
  const showDescription = isTextOnly || descCfg.visible

  const plainDescPreview = (item.description || '').replace(/<[^>]+>/g, '').trim()
  const headerTitle =
    item.title?.trim() ||
    (isTextOnly && plainDescPreview ? plainDescPreview.slice(0, 24) : '') ||
    (config.layout === 'keyValue' ? '未命名属性' : '未命名条目')

  return (
    <div
      className={cn(EDITOR_ITEM_CLASS, 'hover:border-primary', item.visible === false && 'opacity-40')}
    >
      <div className="min-w-0">
        <div
          className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 cursor-pointer"
          onClick={() => setExpanded((prev) => !prev)}
        >
          <div className="flex-1 min-w-0">
            <h3 className="font-medium truncate text-gray-700 dark:text-neutral-200">
              {headerTitle}
            </h3>
            {item.subtitle && (
              <p className="text-sm text-gray-500 truncate">{item.subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1 ml-2 shrink-0" onClick={(e) => e.stopPropagation()}>
            {onMove && total > 1 && (
              <>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => onMove(index, -1)}
                  className="p-1 rounded-none fresh:rounded-md hover:bg-[#F1F2F5] dark:hover:bg-[#2A2A2A] disabled:opacity-30"
                  title="上移"
                  aria-label="上移条目"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-gray-500" />
                </button>
                <button
                  type="button"
                  disabled={index === total - 1}
                  onClick={() => onMove(index, 1)}
                  className="p-1 rounded-none fresh:rounded-md hover:bg-[#F1F2F5] dark:hover:bg-[#2A2A2A] disabled:opacity-30"
                  title="下移"
                  aria-label="下移条目"
                >
                  <ArrowDown className="w-3.5 h-3.5 text-gray-500" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => handleChange('visible', item.visible === false)}
              className="p-1.5 rounded-none fresh:rounded-md hover:bg-[#F1F2F5] dark:hover:bg-[#2A2A2A]"
              title={item.visible !== false ? '隐藏条目' : '显示条目'}
              aria-label={item.visible !== false ? '隐藏条目' : '显示条目'}
            >
              <Eye className={cn('w-4 h-4', item.visible !== false ? 'text-primary' : 'text-gray-300')} />
            </button>
            <button
              type="button"
              onClick={() => onDelete(sectionId, item.id)}
              className="p-1.5 rounded-none fresh:rounded-md hover:bg-red-50 dark:hover:bg-red-900/50"
              title="删除条目"
              aria-label="删除条目"
            >
              <Trash2 className="w-4 h-4 text-red-400" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="p-1"
              aria-label={expanded ? '收起条目' : '展开条目'}
            >
              <motion.div animate={{ rotate: expanded ? 180 : 0 }}>
                <ChevronDown className="w-4 h-4 text-gray-500" />
              </motion.div>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden"
            >
              <div className={EDITOR_ITEM_BODY_CLASS}>
                {(showTitle || showSubtitle) && (
                  <div className={cn('grid gap-4', showTitle && showSubtitle ? 'grid-cols-2' : 'grid-cols-1')}>
                    {showTitle && (
                      <Field
                        index={0}
                        label={titleCfg.label}
                        value={item.title}
                        onChange={(v) => handleChange('title', v)}
                        placeholder={titleCfg.placeholder || '留空则仅显示正文或副标题'}
                      />
                    )}
                    {showSubtitle && (
                      <Field
                        index={1}
                        label={subtitleCfg.label}
                        value={item.subtitle || ''}
                        onChange={(v) => handleChange('subtitle', v)}
                        placeholder={subtitleCfg.placeholder || '请输入内容'}
                      />
                    )}
                  </div>
                )}

                {showDateRange && (
                  dateCfg.inputMode === 'text' ? (
                    <Field
                      index={2}
                      label={dateCfg.label}
                      value={item.dateRange || ''}
                      onChange={(v) => handleChange('dateRange', v)}
                      placeholder={dateCfg.placeholder || '如：2025 / 在审 / Top 5%'}
                    />
                  ) : (
                    <MonthYearRangePicker
                      label={dateCfg.label}
                      value={(item.dateRange || '')
                        .split(' - ')
                        .map((s) => (s && s !== '至今' ? s.trim().replace(/\./g, '-') : s?.trim() || ''))
                        .join(' - ')}
                      onChange={(v) => handleChange('dateRange', v)}
                    />
                  )
                )}

                {showDescription && (
                  <Field
                    index={3}
                    label={descCfg.label}
                    value={item.description || ''}
                    onChange={(v) => handleChange('description', v)}
                    type="editor"
                    placeholder={descCfg.placeholder || '请输入内容描述...'}
                  />
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

export default function CustomPanel({
  sectionId,
  items,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
  config: propConfig,
  onUpdateConfig,
  sectionStyle: propSectionStyle,
  onUpdateSectionStyle,
}: CustomPanelProps) {
  const resumeCtx = useOptionalResumeContext()
  const [configOpen, setConfigOpen] = useState(false)

  const storedConfig =
    propConfig ?? resumeCtx?.resume?.globalSettings?.customSectionConfigs?.[sectionId]
  const effectiveConfig = useMemo(
    () => normalizeCustomSectionConfig(storedConfig),
    [storedConfig],
  )

  const currentStyle =
    propSectionStyle ?? resumeCtx?.resume?.globalSettings?.sectionStyles?.[sectionId]

  const commitConfig = (next: CustomSectionConfig) => {
    if (onUpdateConfig) {
      onUpdateConfig(sectionId, next)
      return
    }
    if (resumeCtx?.resume) {
      const prevGs = resumeCtx.resume.globalSettings || {}
      resumeCtx.setResume({
        ...resumeCtx.resume,
        globalSettings: {
          ...prevGs,
          customSectionConfigs: {
            ...(prevGs.customSectionConfigs || {}),
            [sectionId]: next,
          },
        },
      })
    }
  }

  const commitSectionStyle = (patch: Partial<SectionStyleOverride> | null) => {
    if (onUpdateSectionStyle) {
      if (patch === null) {
        onUpdateSectionStyle(sectionId, null)
      } else {
        onUpdateSectionStyle(sectionId, { ...(currentStyle || {}), ...patch })
      }
      return
    }
    if (resumeCtx?.resume) {
      const prevGs = resumeCtx.resume.globalSettings || {}
      const nextStyles = { ...(prevGs.sectionStyles || {}) }
      if (patch === null) {
        delete nextStyles[sectionId]
      } else {
        nextStyles[sectionId] = { ...(nextStyles[sectionId] || {}), ...patch }
      }
      resumeCtx.setResume({
        ...resumeCtx.resume,
        globalSettings: {
          ...prevGs,
          sectionStyles: nextStyles,
        },
      })
    }
  }

  const handleMoveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= items.length) return
    const next = [...items]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    if (onReorder) {
      onReorder(sectionId, next)
      return
    }
    if (resumeCtx?.resume) {
      resumeCtx.setResume({
        ...resumeCtx.resume,
        customData: {
          ...(resumeCtx.resume.customData || {}),
          [sectionId]: next,
        },
      })
    }
  }

  const handleLayoutChange = (layout: CustomSectionLayout) => {
    const defaultByLayout = normalizeCustomSectionConfig({ layout })
    commitConfig(defaultByLayout)
  }

  const updateFieldCfg = (
    key: CustomFieldConfig['key'],
    patch: Partial<CustomFieldConfig>,
  ) => {
    const nextFields = (effectiveConfig.fields || DEFAULT_CUSTOM_FIELDS).map((f) =>
      f.key === key ? { ...f, ...patch } : f,
    )
    commitConfig({ ...effectiveConfig, fields: nextFields })
  }

  return (
    <div className={EDITOR_PANEL_CLASS}>
      {/* 模块版式与字段配置栏 */}
      <div className={cn(EDITOR_INSET_CLASS, 'space-y-3')}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-primary shrink-0" />
            <span className="text-xs font-bold text-gray-700 dark:text-neutral-200">
              模块版式与字段配置
            </span>
          </div>
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="text-xs font-medium text-primary hover:underline"
          >
            {configOpen ? '收起字段设置' : '自定义字段/预设'}
          </button>
        </div>

        {/* 版式四选一 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="自定义模块版式">
          {CUSTOM_LAYOUT_OPTIONS.map((opt) => {
            const active = effectiveConfig.layout === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                title={opt.hint}
                onClick={() => handleLayoutChange(opt.value)}
                className={cn(
                  'px-2.5 py-1.5 text-xs font-semibold rounded-none fresh:rounded-md border transition-colors text-center',
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-black dark:border-white'
                    : 'bg-white dark:bg-neutral-900/40 text-gray-700 dark:text-neutral-200 border-black/20 fresh:border-slate-200 hover:border-black dark:border-neutral-700',
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        {/* 单模块快捷风格与配色 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/10 dark:border-white/10">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-gray-500 dark:text-neutral-400">风格:</span>
            {([
              { value: 'default', label: '默认' },
              { value: 'card', label: '卡片' },
              { value: 'minimal', label: '极简' },
              { value: 'compact', label: '紧凑' },
            ] as Array<{ value: ModuleLayoutStyle; label: string }>).map((st) => {
              const active = (currentStyle?.style || 'default') === st.value
              return (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => commitSectionStyle({ style: st.value })}
                  className={cn(
                    'px-2 py-0.5 text-[11px] border rounded-none fresh:rounded transition-colors',
                    active
                      ? 'bg-[#4285F4] text-white border-[#4285F4]'
                      : 'bg-white dark:bg-neutral-800 text-gray-600 dark:text-neutral-300 border-slate-200 dark:border-neutral-700',
                  )}
                >
                  {st.label}
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-gray-500 dark:text-neutral-400">配色:</span>
            <button
              type="button"
              onClick={() => commitSectionStyle({ accentColor: undefined })}
              className={cn(
                'px-2 py-0.5 text-[11px] border rounded-none fresh:rounded',
                !currentStyle?.accentColor
                  ? 'border-black bg-slate-100 font-semibold'
                  : 'border-slate-200 bg-white text-gray-600',
              )}
            >
              全局
            </button>
            <button
              type="button"
              onClick={() => commitSectionStyle({ accentColor: PLAIN_BLACK_COLOR })}
              className={cn(
                'px-2 py-0.5 text-[11px] border rounded-none fresh:rounded inline-flex items-center gap-1',
                currentStyle?.accentColor?.toLowerCase() === PLAIN_BLACK_COLOR
                  ? 'border-black bg-[#151515] text-white font-semibold'
                  : 'border-slate-200 bg-white text-gray-700',
              )}
            >
              纯黑
            </button>
            <button
              type="button"
              onClick={() => commitSectionStyle({ accentColor: '#2458b8' })}
              className={cn(
                'px-2 py-0.5 text-[11px] border rounded-none fresh:rounded',
                currentStyle?.accentColor?.toLowerCase() === '#2458b8'
                  ? 'border-[#2458b8] bg-[#2458b8] text-white font-semibold'
                  : 'border-slate-200 bg-white text-[#2458b8]',
              )}
            >
              蓝
            </button>
          </div>
        </div>

        {configOpen && (
          <div className="space-y-3 pt-2 border-t border-black/10 dark:border-white/10">
            <div>
              <div className="text-[11px] font-semibold text-gray-500 dark:text-neutral-400 mb-1.5">
                一键应用场景预设
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_SECTION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => commitConfig(normalizeCustomSectionConfig(preset.config))}
                    className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:border-primary rounded-none fresh:rounded"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-gray-500 dark:text-neutral-400">
                字段显示与标签名称
              </div>
              {(effectiveConfig.fields || DEFAULT_CUSTOM_FIELDS).map((field) => (
                <div key={field.key} className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-neutral-300 w-20 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.visible}
                      onChange={(e) => updateFieldCfg(field.key, { visible: e.target.checked })}
                      className="rounded border-gray-300"
                    />
                    <span>
                      {field.key === 'title'
                        ? '主字段'
                        : field.key === 'subtitle'
                          ? '副字段'
                          : field.key === 'dateRange'
                            ? '时间项'
                            : '富文本'}
                    </span>
                  </label>
                  <input
                    type="text"
                    value={field.label}
                    onChange={(e) => updateFieldCfg(field.key, { label: e.target.value })}
                    aria-label={`${field.key} 字段标签`}
                    className={cn(EDITOR_CONTROL_CLASS, 'h-7 py-1 text-xs flex-1')}
                  />
                  {field.key === 'dateRange' && (
                    <select
                      value={field.inputMode || 'dateRange'}
                      onChange={(e) =>
                        updateFieldCfg('dateRange', {
                          inputMode: e.target.value as 'dateRange' | 'text',
                        })
                      }
                      aria-label="时间输入方式"
                      className={cn(EDITOR_CONTROL_CLASS, 'h-7 py-0.5 text-xs w-28')}
                    >
                      <option value="dateRange">日期选择器</option>
                      <option value="text">自由文本</option>
                    </select>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 条目列表 */}
      <div className="space-y-3">
        {items.map((item, index) => (
          <CustomItemCard
            key={item.id}
            sectionId={sectionId}
            item={item}
            index={index}
            total={items.length}
            config={effectiveConfig}
            onUpdate={onUpdate}
            onDelete={onDelete}
            onMove={handleMoveItem}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => onCreate(sectionId)}
        className={EDITOR_ADD_BUTTON_CLASS}
      >
        <PlusCircle className="w-4 h-4" />
        {effectiveConfig.layout === 'keyValue' ? '添加属性条目' : '添加条目'}
      </button>
    </div>
  )
}
