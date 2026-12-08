/**
 * 设置抽屉（Settings Drawer）—— 从轨道右缘 slide 出的 overlay 面板。
 * 承载原先挤在 SidePanel 里的「模板选择」与「排版设置」两块，双 tab 切换。
 * 由 EditPreviewLayout 以 absolute 覆盖层渲染（z 低于列宽拖拽遮罩层 z-[9999]）。
 * 复用现有能力：模板缩略图（TemplateThumbnail）、HTML 排版（FormattingControls）。
 */
import { useState, useRef, useEffect, useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Check, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useOptionalResumeContext } from '@/contexts/ResumeContext'
import { useLocale } from '@/contexts/LocaleContext'
import {
  DEFAULT_MENU_SECTIONS,
  type GlobalSettings,
  type ModuleLayoutStyle,
  type SectionStyleOverride,
} from '../types'
import { FormattingControls } from '../../../Builder/components/FormattingControls'
import { TemplateThumbnail } from '../../../Builder/components/TemplateSelector'
import {
  ACCENT_COLOR_MAP,
  FONT_FAMILY_PRESETS,
  PLAIN_BLACK_COLOR,
  TEMPLATE_OPTIONS,
  THEME_COLOR_PRESETS,
  createCustomizableBaseSettings,
  normalizeCssColor,
  withSettingsDefaults,
  type TemplateType,
} from '../../../Builder/settings'
import type { TemplateSelection } from './index'

const DRAWER_WIDTH = 560

// 自定义下拉：选项在触发按钮下方展开，不占居中弹层
function DropdownSelect<T extends string | number>({
  options,
  value,
  onChange,
  className,
  placeholder,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  className?: string
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const currentLabel = options.find((o) => o.value === value)?.label ?? placeholder ?? String(value)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [open])

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'w-full px-3 py-2.5 text-sm rounded-none fresh:rounded-md border text-left flex items-center justify-between gap-2 transition-[border-color,background-color,color] duration-200',
          'border-black fresh:border-slate-200 bg-white text-slate-800',
          'hover:border-black fresh:hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1a73e8] focus:border-black fresh:focus:border-blue-400',
          open && 'ring-2 ring-[#1a73e8] border-black fresh:border-blue-400'
        )}
      >
        <span className="truncate">{currentLabel}</span>
        <ChevronDown className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform duration-300', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          className="absolute top-full left-0 right-0 z-50 mt-1 py-1 rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-white shadow-[4px_4px_0px_0px_#000000] fresh:shadow-md dark:shadow-[4px_4px_0px_0px_#ffffff] max-h-56 overflow-y-auto"
          role="listbox"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value)
                  setOpen(false)
                }}
                className={cn(
                  'w-full px-3 py-2 text-sm text-left flex items-center justify-between gap-2',
                  isSelected
                    ? 'bg-[#1a73e8] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-[#D7E7FF] dark:hover:bg-slate-700/80'
                )}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-4 h-4 shrink-0" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

const MIN_FONT_SIZE = 8
const MAX_FONT_SIZE = 12
const DEFAULT_FONT_SIZE = 11

// 页面边距选项（单位用「英寸」更易读）
const PAGE_MARGIN_OPTIONS: { value: 'tight' | 'compact' | 'standard' | 'relaxed' | 'wide'; label: string }[] = [
  { value: 'tight', label: '极紧 (0.25 英寸)' },
  { value: 'compact', label: '紧凑 (0.3 英寸)' },
  { value: 'standard', label: '标准 (0.4 英寸)' },
  { value: 'relaxed', label: '宽松 (0.5 英寸)' },
  { value: 'wide', label: '很宽 (0.6 英寸)' },
]

// 行间距选项
const LINE_SPACING_OPTIONS = [
  { value: 0.9, label: '0.9 (极紧)' },
  { value: 1.0, label: '1.0 (默认)' },
  { value: 1.1, label: '1.1' },
  { value: 1.15, label: '1.15' },
  { value: 1.2, label: '1.2' },
  { value: 1.3, label: '1.3' },
  { value: 1.5, label: '1.5 (宽松)' },
]

// 经历项间距选项 (LaTeX ex)
const EXPERIENCE_GAP_OPTIONS = [
  { value: 0, label: '无间距 (标准)' },
  { value: 1, label: '1ex' },
  { value: 1.2, label: '1.2ex' },
  { value: 1.5, label: '1.5ex' },
  { value: 2, label: '2ex (宽松)' },
]

// 页面内边距选项 (HTML 模板)
const PAGE_PADDING_OPTIONS = [
  { value: 15, label: '极紧凑 (15PX)' },
  { value: 20, label: '紧凑 (20PX)' },
  { value: 30, label: '适中 (30PX)' },
  { value: 40, label: '标准 (40PX)' },
  { value: 50, label: '宽松 (50PX)' },
]

// 头部空白参数基准（UI 显示 0 对应的内部值）
const HEADER_TOP_GAP_BASELINE = -4
const HEADER_NAME_CONTACT_GAP_BASELINE = 0
const HEADER_BOTTOM_GAP_BASELINE = -1

const normalizeDecimal = (value: number, digits = 2) => Number(value.toFixed(digits))

const inputBaseClass =
  'w-full px-3 py-2.5 text-sm rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1a73e8] focus:border-black fresh:focus:border-blue-400 transition-colors'

const labelClass = 'block font-mono fresh:font-sans text-xs font-bold text-[#444850] fresh:text-gray-600 dark:text-slate-300 mb-1.5'

const LINE_SPACING_CUSTOM_VALUE = -1
const LINE_SPACING_WITH_CUSTOM = [
  ...LINE_SPACING_OPTIONS,
  { value: LINE_SPACING_CUSTOM_VALUE as number, label: '自定义...' },
]

function FontSizeControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { t } = useLocale()
  const normalizedValue = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(value || DEFAULT_FONT_SIZE)))
  const [draftValue, setDraftValue] = useState(String(normalizedValue))

  useEffect(() => {
    setDraftValue(String(normalizedValue))
  }, [normalizedValue])

  const commitValue = (rawValue: string) => {
    const trimmedValue = rawValue.trim()
    const parsed = trimmedValue === '' ? Number.NaN : Number(trimmedValue)
    const nextValue = Number.isInteger(parsed)
      ? Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, parsed))
      : normalizedValue
    setDraftValue(String(nextValue))
    if (nextValue !== normalizedValue) onChange(nextValue)
  }

  const adjustValue = (delta: number) => {
    const nextValue = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, normalizedValue + delta))
    setDraftValue(String(nextValue))
    if (nextValue !== normalizedValue) onChange(nextValue)
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label className="font-mono fresh:font-sans text-xs font-bold text-[#444850] fresh:text-gray-600 dark:text-slate-300">
          {t('ws.drawer.fontSizeLabel')}
        </label>
        <span className="font-mono fresh:font-sans text-[11px] text-slate-400 tabular-nums">8–12 pt</span>
      </div>
      <div className="flex h-10 overflow-hidden rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-white focus-within:ring-2 focus-within:ring-[#1a73e8] fresh:focus-within:border-blue-400">
        <button
          type="button"
          aria-label={t('ws.drawer.decFontAria')}
          disabled={normalizedValue <= MIN_FONT_SIZE}
          onClick={() => adjustValue(-1)}
          className="grid w-11 shrink-0 place-items-center border-r border-black fresh:border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-white"
        >
          <Minus className="h-4 w-4" />
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
          <input
            type="number"
            min={MIN_FONT_SIZE}
            max={MAX_FONT_SIZE}
            step={1}
            inputMode="numeric"
            aria-label={t('ws.drawer.fontSizeAria')}
            value={draftValue}
            onChange={(event) => {
              const nextDraft = event.target.value
              setDraftValue(nextDraft)
              const parsed = Number(nextDraft)
              if (Number.isInteger(parsed) && parsed >= MIN_FONT_SIZE && parsed <= MAX_FONT_SIZE) {
                onChange(parsed)
              }
            }}
            onBlur={() => commitValue(draftValue)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitValue(draftValue)
                event.currentTarget.blur()
              }
            }}
            className="w-8 appearance-none bg-transparent text-center text-sm font-semibold tabular-nums text-slate-800 outline-none [MozAppearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="text-xs font-medium text-slate-400">pt</span>
        </div>
        <button
          type="button"
          aria-label={t('ws.drawer.incFontAria')}
          disabled={normalizedValue >= MAX_FONT_SIZE}
          onClick={() => adjustValue(1)}
          className="grid w-11 shrink-0 place-items-center border-l border-black fresh:border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-white"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-slate-400">{t('ws.drawer.fontSizeHint')}</p>
    </div>
  )
}

// 行间距控件：自定义下拉 + 自定义输入
function LineSpacingControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { t } = useLocale()
  const lineSpacingWithCustom = [
    { value: 0.9, label: t('ws.drawer.lsTight') },
    { value: 1.0, label: t('ws.drawer.lsDefault') },
    { value: 1.1, label: '1.1' },
    { value: 1.15, label: '1.15' },
    { value: 1.2, label: '1.2' },
    { value: 1.3, label: '1.3' },
    { value: 1.5, label: t('ws.drawer.lsRelaxed') },
    { value: LINE_SPACING_CUSTOM_VALUE as number, label: t('ws.drawer.lsCustom') },
  ]
  const isPreset = LINE_SPACING_OPTIONS.some((opt) => opt.value === value)
  const [customMode, setCustomMode] = useState(!isPreset)
  const dropdownValue = customMode ? LINE_SPACING_CUSTOM_VALUE : value

  return (
    <div>
      <label className={labelClass}>{t('ws.drawer.lineSpacingLabel')}</label>
      <div className="flex gap-2">
        <div className="flex-1 min-w-0">
          <DropdownSelect<number>
            options={lineSpacingWithCustom}
            value={dropdownValue}
            onChange={(v) => {
              if (v === LINE_SPACING_CUSTOM_VALUE) {
                setCustomMode(true)
              } else {
                setCustomMode(false)
                onChange(v)
              }
            }}
          />
        </div>
        {customMode && (
          <input
            type="number"
            step="0.05"
            min="0.5"
            max="3.0"
            value={value}
            onChange={(e) => {
              const v = parseFloat(e.target.value)
              if (!isNaN(v) && v >= 0.5 && v <= 3.0) onChange(v)
            }}
            className={cn(inputBaseClass, 'w-20')}
          />
        )}
      </div>
    </div>
  )
}

function HeaderGapControl({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint: string
  value: number
  onChange: (v: number) => void
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label className="font-mono fresh:font-sans text-xs font-bold text-[#444850] fresh:text-gray-600 dark:text-slate-400">{label}</label>
        <span className="font-mono fresh:font-sans text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {value > 0 ? `+${value}` : value}px
        </span>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-500 leading-snug">{hint}</p>
      <input
        type="range"
        min={-5}
        max={5}
        step={0.5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1 bg-[#E5E5E0] fresh:bg-slate-100 dark:bg-slate-700 rounded-none fresh:rounded-md appearance-none cursor-pointer accent-[#4285F4]
                   [&::-webkit-slider-thumb]:appearance-none
                   [&::-webkit-slider-thumb]:w-3
                   [&::-webkit-slider-thumb]:h-3
                   [&::-webkit-slider-thumb]:bg-[#4285F4]
                   [&::-webkit-slider-thumb]:border-none
                   [&::-webkit-slider-thumb]:cursor-pointer
                   [&::-moz-range-thumb]:w-3
                   [&::-moz-range-thumb]:h-3
                   [&::-moz-range-thumb]:bg-[#4285F4]
                   [&::-moz-range-thumb]:border-none
                   [&::-moz-range-thumb]:cursor-pointer"
      />
    </div>
  )
}

/** 大缩略图模板卡片：复用 TemplateThumbnail（56×72），CSS scale 放大 ~2.7 倍到 ~150×195 */
function LargeTemplateCard({
  active,
  recommended,
  name,
  description,
  thumbnailType,
  onClick,
}: {
  active: boolean
  recommended?: boolean
  name: string
  description: string
  thumbnailType: TemplateType
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={description}
      className={cn(
        'group relative flex flex-col items-center p-3 border-2 fresh:border bg-white transition-all',
        active
          ? 'border-black fresh:border-slate-200 shadow-[3px_3px_0px_0px_#000000] fresh:shadow-md dark:border-white dark:shadow-[3px_3px_0px_0px_#ffffff]'
          : 'border-slate-300 dark:border-slate-600 hover:border-black fresh:hover:border-slate-300 dark:hover:border-white hover:shadow-[2px_2px_0px_0px_#000000] dark:hover:shadow-[2px_2px_0px_0px_#ffffff]'
      )}
    >
      {recommended && (
        <span className="absolute top-1.5 left-1.5 z-10 rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-[#4285F4] px-1.5 py-0.5 text-[9px] font-mono fresh:font-sans font-bold uppercase fresh:normal-case tracking-wide fresh:tracking-normalr fresh:tracking-normal text-white">
          {useLocale().t('ws.drawer.recommended')}
        </span>
      )}
      {active && (
        <span className="absolute top-1.5 right-1.5 z-10 w-5 h-5 bg-black dark:bg-white flex items-center justify-center">
          <Check className="w-3.5 h-3.5 text-white dark:text-black" strokeWidth={3} />
        </span>
      )}
      <div className="h-[200px] w-full flex items-center justify-center overflow-hidden">
        <div className="scale-[2.7] origin-center">
          <TemplateThumbnail type={thumbnailType} isActive={active} />
        </div>
      </div>
      <span
        className={cn(
          'mt-3 font-mono fresh:font-sans text-[11px] uppercase fresh:normal-case tracking-wide fresh:tracking-normalr fresh:tracking-normal font-bold',
          active ? 'text-black dark:text-white' : 'text-[#444850] fresh:text-gray-600 dark:text-slate-400'
        )}
      >
        {name}
      </span>
    </button>
  )
}

const LATEX_STYLE_PRESET_OPTIONS: {
  value: NonNullable<GlobalSettings['latexStylePreset']>
  label: string
}[] = [
  { value: 'classic', label: '经典学术 (Classic)' },
  { value: 'modern', label: '现代醒目 (Modern)' },
  { value: 'minimal', label: '极简精炼 (Minimal)' },
  { value: 'academic', label: '标准论文 (Academic)' },
]

const LATEX_FONT_FAMILY_OPTIONS: {
  value: NonNullable<GlobalSettings['latexFontFamily']>
  label: string
}[] = [
  { value: 'classic', label: '默认混排 (宋体 + Termes)' },
  { value: 'sans', label: '现代黑体 (Adobe 黑体)' },
  { value: 'song', label: '经典宋体 (Adobe 宋体)' },
  { value: 'kai', label: '儒雅楷体 (Adobe 楷体)' },
]

const MODULE_LAYOUT_STYLES: { value: ModuleLayoutStyle; label: string }[] = [
  { value: 'default', label: '默认' },
  { value: 'card', label: '卡片' },
  { value: 'timeline', label: '时间轴' },
  { value: 'minimal', label: '极简' },
  { value: 'compact', label: '紧凑' },
]

/** 通用色板 + 纯黑 #151515 一键切换 + 自定义取色器 */
function AccentColorPicker({
  label,
  value,
  onChange,
  defaultLabel,
  includeDefault = true,
  ariaPrefix = '配色',
}: {
  label: string
  value?: string
  onChange: (nextColor: string | undefined) => void
  defaultLabel?: string
  includeDefault?: boolean
  ariaPrefix?: string
}) {
  const { t } = useLocale()
  const resolvedDefaultLabel = defaultLabel ?? t('ws.drawer.templateDefault')
  const normalized = normalizeCssColor(value)
  const [hexDraft, setHexDraft] = useState(normalized || '')

  useEffect(() => {
    setHexDraft(normalized || '')
  }, [normalized])

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className={labelClass}>{label}</label>
        {normalized && (
          <span className="font-mono text-[11px] text-slate-500">{normalized}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {includeDefault && (
          <button
            type="button"
            aria-label={`${ariaPrefix}-${resolvedDefaultLabel}`}
            onClick={() => onChange(undefined)}
            className={cn(
              'px-2.5 py-1 text-xs border rounded-none fresh:rounded-md transition-colors',
              !normalized
                ? 'border-brand bg-brand text-white font-semibold neo:border-black'
                : 'border-slate-300 bg-white text-slate-700 hover:border-black',
            )}
          >
            {resolvedDefaultLabel}
          </button>
        )}
        {THEME_COLOR_PRESETS.map((preset) => {
          const isActive = normalized === preset.value.toLowerCase()
          return (
            <button
              key={preset.value}
              type="button"
              aria-label={`${ariaPrefix}-${preset.label}-${preset.value}`}
              onClick={() => onChange(preset.value)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border rounded-none fresh:rounded-md transition-colors',
                isActive
                  ? 'border-black bg-slate-100 font-bold shadow-[1px_1px_0px_0px_#000000]'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-black',
              )}
              title={`${preset.label} (${preset.value})`}
            >
              <span
                className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                style={{ backgroundColor: preset.value }}
              />
              <span>{preset.label}</span>
            </button>
          )
        })}
        <label
          className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 bg-white rounded-none fresh:rounded-md cursor-pointer hover:border-black"
          title="自定义十六进制颜色"
        >
          <input
            type="color"
            aria-label={`${ariaPrefix}-自定义取色`}
            value={normalized || PLAIN_BLACK_COLOR}
            onChange={(e) => onChange(e.target.value)}
            className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
          />
          <input
            type="text"
            aria-label={`${ariaPrefix}-Hex输入`}
            value={hexDraft}
            placeholder="#151515"
            onChange={(e) => {
              const v = e.target.value
              setHexDraft(v)
              const valid = normalizeCssColor(v)
              if (valid) onChange(valid)
            }}
            className="w-16 text-[11px] font-mono bg-transparent outline-none text-slate-700"
          />
        </label>
      </div>
    </div>
  )
}

/** 单模块样式覆盖编辑器（HTML 与 LaTeX 共用） */
function ModuleStyleOverrideCard({
  globalSettings,
  updateGlobalSettings,
}: {
  globalSettings: GlobalSettings
  updateGlobalSettings: (settings: Partial<GlobalSettings>) => void
}) {
  const { t } = useLocale()
  const resumeCtx = useOptionalResumeContext()
  const [expanded, setExpanded] = useState(true)
  const moduleLayoutStyles: { value: ModuleLayoutStyle; label: string }[] = [
    { value: 'default', label: t('ws.drawer.styleDefault') },
    { value: 'card', label: t('ws.drawer.styleCard') },
    { value: 'timeline', label: t('ws.drawer.styleTimeline') },
    { value: 'minimal', label: t('ws.drawer.styleMinimal') },
    { value: 'compact', label: t('ws.drawer.styleCompact') },
  ]

  const sectionsList = useMemo(() => {
    const base = (resumeCtx?.resume?.menuSections?.length
      ? resumeCtx.resume.menuSections
      : DEFAULT_MENU_SECTIONS
    ).filter((s) => s.id !== 'basic')
    const seen = new Set(base.map((s) => s.id))
    const extraKeys = Object.keys(globalSettings.sectionStyles || {}).filter((k) => !seen.has(k))
    return [
      ...base.map((s) => ({ value: s.id, label: `${s.icon ? `${s.icon} ` : ''}${s.title}` })),
      ...extraKeys.map((k) => ({ value: k, label: k })),
    ]
  }, [resumeCtx?.resume?.menuSections, globalSettings.sectionStyles])

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    sectionsList[0]?.value || 'education',
  )

  useEffect(() => {
    if (sectionsList.length > 0 && !sectionsList.some((s) => s.value === selectedSectionId)) {
      setSelectedSectionId(sectionsList[0].value)
    }
  }, [sectionsList, selectedSectionId])

  const currentOverride: SectionStyleOverride =
    globalSettings.sectionStyles?.[selectedSectionId] || {}

  const patchSectionStyle = (patch: Partial<SectionStyleOverride>) => {
    const prevAll = globalSettings.sectionStyles || {}
    const merged: SectionStyleOverride = { ...(prevAll[selectedSectionId] || {}), ...patch }
    // 清理 undefined 键，保持序列化整洁
    Object.keys(merged).forEach((k) => {
      if (merged[k as keyof SectionStyleOverride] === undefined) {
        delete merged[k as keyof SectionStyleOverride]
      }
    })
    const nextAll = { ...prevAll }
    if (Object.keys(merged).length === 0) {
      delete nextAll[selectedSectionId]
    } else {
      nextAll[selectedSectionId] = merged
    }
    updateGlobalSettings({ sectionStyles: nextAll })
  }

  const resetCurrentSection = () => {
    const nextAll = { ...(globalSettings.sectionStyles || {}) }
    delete nextAll[selectedSectionId]
    updateGlobalSettings({ sectionStyles: nextAll })
  }

  const configuredCount = Object.keys(globalSettings.sectionStyles || {}).length

  return (
    <div className="rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-slate-50/70 dark:bg-slate-800/50 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="font-mono fresh:font-sans text-xs font-bold text-slate-800 dark:text-slate-200">
            {t('ws.drawer.moduleOverrideTitle')}
          </span>
          {configuredCount > 0 && (
            <span className="ml-2 px-1.5 py-0.5 text-[10px] font-mono bg-blue-100 text-blue-700 rounded">
              {t('ws.drawer.moduleCustomizedCount', { n: configuredCount })}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="p-1 text-slate-500 hover:text-slate-900"
          aria-label={expanded ? t('ws.drawer.collapseModule') : t('ws.drawer.expandModule')}
        >
          <ChevronDown className={cn('w-4 h-4 transition-transform', expanded && 'rotate-180')} />
        </button>
      </div>

      {expanded && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <DropdownSelect
                options={sectionsList}
                value={selectedSectionId}
                onChange={setSelectedSectionId}
              />
            </div>
            <button
              type="button"
              onClick={resetCurrentSection}
              title={t('ws.drawer.resetModuleTitle')}
              aria-label={t('ws.drawer.resetModuleAria')}
              className="px-2.5 py-2 text-xs border border-slate-300 bg-white hover:border-black rounded-none fresh:rounded-md inline-flex items-center gap-1 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('ws.drawer.reset')}</span>
            </button>
          </div>

          {/* 模块视觉风格 */}
          <div>
            <label className={labelClass}>{t('ws.drawer.moduleStyleLabel')}</label>
            <div className="flex flex-wrap gap-1.5">
              {moduleLayoutStyles.map((opt) => {
                const active = (currentOverride.style || 'default') === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-label={`模块风格-${opt.label}`}
                    onClick={() =>
                      patchSectionStyle({ style: opt.value === 'default' ? undefined : opt.value })
                    }
                    className={cn(
                      'px-2.5 py-1 text-xs border rounded-none fresh:rounded-md',
                      active
                        ? 'border-brand bg-brand text-white font-semibold neo:border-black'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-black',
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          <AccentColorPicker
            label={t('ws.drawer.moduleAccentLabel')}
            value={currentOverride.accentColor}
            onChange={(accentColor) => patchSectionStyle({ accentColor })}
            defaultLabel={t('ws.drawer.inheritGlobal')}
            ariaPrefix="模块强调色"
          />

          <AccentColorPicker
            label={t('ws.drawer.moduleTextLabel')}
            value={currentOverride.textColor}
            onChange={(textColor) => patchSectionStyle({ textColor })}
            defaultLabel={t('ws.drawer.inheritGlobal')}
            ariaPrefix="模块正文色"
          />

          {/* 模块字体 */}
          <div>
            <label className={labelClass}>{t('ws.drawer.moduleFontLabel')}</label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => patchSectionStyle({ fontFamily: undefined })}
                className={cn(
                  'px-2.5 py-1 text-xs border rounded-none fresh:rounded-md',
                  !currentOverride.fontFamily
                    ? 'border-brand bg-brand text-white font-semibold neo:border-black'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-black',
                )}
              >
                {t('ws.drawer.inheritGlobal')}
              </button>
              {FONT_FAMILY_PRESETS.map((fp) => {
                const active = currentOverride.fontFamily === fp.bodyFont
                return (
                  <button
                    key={fp.bodyFont}
                    type="button"
                    onClick={() => patchSectionStyle({ fontFamily: fp.bodyFont })}
                    className={cn(
                      'px-2.5 py-1 text-xs border rounded-none fresh:rounded-md',
                      active
                        ? 'border-brand bg-brand text-white font-semibold neo:border-black'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-black',
                    )}
                  >
                    {fp.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 模块字号（标题 / 条目名 / 正文） */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('ws.drawer.titlePx')}</label>
              <input
                type="number"
                min={12}
                max={32}
                placeholder={t('ws.drawer.defaultShort')}
                aria-label="模块标题字号"
                value={currentOverride.titleFontSize ?? ''}
                onChange={(e) => {
                  const v = e.target.value ? Number(e.target.value) : undefined
                  patchSectionStyle({ titleFontSize: v && Number.isFinite(v) ? v : undefined })
                }}
                className={cn(inputBaseClass, 'py-1.5 text-xs')}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('ws.drawer.itemPx')}</label>
              <input
                type="number"
                min={11}
                max={28}
                placeholder={t('ws.drawer.defaultShort')}
                aria-label="模块条目字号"
                value={currentOverride.itemTitleFontSize ?? ''}
                onChange={(e) => {
                  const v = e.target.value ? Number(e.target.value) : undefined
                  patchSectionStyle({ itemTitleFontSize: v && Number.isFinite(v) ? v : undefined })
                }}
                className={cn(inputBaseClass, 'py-1.5 text-xs')}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">{t('ws.drawer.bodyPx')}</label>
              <input
                type="number"
                min={10}
                max={22}
                placeholder={t('ws.drawer.defaultShort')}
                aria-label="模块正文字号"
                value={currentOverride.bodyFontSize ?? ''}
                onChange={(e) => {
                  const v = e.target.value ? Number(e.target.value) : undefined
                  patchSectionStyle({ bodyFontSize: v && Number.isFinite(v) ? v : undefined })
                }}
                className={cn(inputBaseClass, 'py-1.5 text-xs')}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** 模板 tab：2 列大缩略图，按渲染引擎分「原生 LaTeX / 在线 HTML」两组 */
export function TemplateTab({
  templateType,
  globalSettings,
  onSelectTemplate,
  updateGlobalSettings,
}: {
  templateType?: 'latex' | 'html'
  globalSettings: GlobalSettings
  onSelectTemplate: (selection: TemplateSelection) => void
  updateGlobalSettings?: (settings: Partial<GlobalSettings>) => void
}) {
  const { t: tr } = useLocale()
  const builderSettings = withSettingsDefaults(globalSettings.builderSettings)
  const isCustomBaseActive =
    templateType === 'html' && builderSettings.presetMode === 'custom-base'

  return (
    <div className="space-y-6">
      {/* 组一：原生 LaTeX（服务端 XeLaTeX 引擎） */}
      <div>
        <div className="flex items-center gap-1.5 mb-1">
          <span className="font-mono fresh:font-sans text-[11px] font-bold uppercase fresh:normal-case tracking-wide fresh:tracking-normalr fresh:tracking-normal text-black dark:text-white">
            {tr('ws.drawer.latexGroupTitle')}
          </span>
          {templateType !== 'html' && <span className="w-1.5 h-1.5 bg-blue-700 shrink-0" />}
        </div>
        <p className="mb-3 font-mono fresh:font-sans text-[10px] text-[#878E99] dark:text-neutral-400">
          {tr('ws.drawer.latexGroupDesc')}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <LargeTemplateCard
            active={templateType !== 'html'}
            recommended
            name="Classic LaTeX"
            description={tr('ws.drawer.latexClassicDesc')}
            thumbnailType="latex"
            onClick={() => onSelectTemplate({ type: 'latex' })}
          />
        </div>
      </div>

      {/* 组二：在线 HTML 模板（浏览器实时渲染） */}
      <div>
        <div className="flex items-center gap-1.5 mb-1">
          <span className="font-mono fresh:font-sans text-[11px] font-bold uppercase fresh:normal-case tracking-wide fresh:tracking-normalr fresh:tracking-normal text-black dark:text-white">
            {tr('ws.drawer.htmlGroupTitle')}
          </span>
          {templateType === 'html' && <span className="w-1.5 h-1.5 bg-blue-700 shrink-0" />}
        </div>
        <p className="mb-3 font-mono fresh:font-sans text-[10px] text-[#878E99] dark:text-neutral-400">
          {tr('ws.drawer.htmlGroupDesc')}
        </p>
        <div className="grid grid-cols-2 gap-3">
          {/* 自由定制基础模板预设：纯黑中性底版，解锁所有命名/样式/字体/单模块设置 */}
          <LargeTemplateCard
            active={isCustomBaseActive}
            recommended
            name={tr('ws.drawer.customBaseName')}
            description={tr('ws.drawer.customBaseDesc')}
            thumbnailType="asu-tech"
            onClick={() => {
              onSelectTemplate({ type: 'html', template: 'asu-tech' })
              updateGlobalSettings?.({
                themeColor: PLAIN_BLACK_COLOR,
                builderSettings: createCustomizableBaseSettings(
                  globalSettings.builderSettings,
                ) as unknown as Record<string, unknown>,
              })
            }}
          />
          {TEMPLATE_OPTIONS.map((t) => (
            <LargeTemplateCard
              key={t.id}
              active={
                templateType === 'html' &&
                !isCustomBaseActive &&
                builderSettings.template === t.id
              }
              recommended={t.id === 'latex'}
              name={t.id === 'latex' ? 'LaTeX Style' : t.name}
              description={t.description}
              thumbnailType={t.id}
              onClick={() => onSelectTemplate({ type: 'html', template: t.id })}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

/** 排版 tab：按 templateType 分支——HTML 开放主题色/字体/单模块覆盖 + FormattingControls；LaTeX 开放字体/风格/配色/单模块覆盖 */
export function FormatTab({
  templateType,
  globalSettings,
  updateGlobalSettings,
}: {
  templateType?: 'latex' | 'html'
  globalSettings: GlobalSettings
  updateGlobalSettings: (settings: Partial<GlobalSettings>) => void
}) {
  const { t } = useLocale()
  const [headerGapExpanded, setHeaderGapExpanded] = useState(true)
  const pageMarginOptions: { value: 'tight' | 'compact' | 'standard' | 'relaxed' | 'wide'; label: string }[] = [
    { value: 'tight', label: t('ws.drawer.marginTight') },
    { value: 'compact', label: t('ws.drawer.marginCompact') },
    { value: 'standard', label: t('ws.drawer.marginStandard') },
    { value: 'relaxed', label: t('ws.drawer.marginRelaxed') },
    { value: 'wide', label: t('ws.drawer.marginWide') },
  ]
  const experienceGapOptions = [
    { value: 0, label: t('ws.drawer.gapNone') },
    { value: 1, label: '1ex' },
    { value: 1.2, label: '1.2ex' },
    { value: 1.5, label: '1.5ex' },
    { value: 2, label: t('ws.drawer.gapWide') },
  ]
  const pagePaddingOptions = [
    { value: 15, label: t('ws.drawer.pad15') },
    { value: 20, label: t('ws.drawer.pad20') },
    { value: 30, label: t('ws.drawer.pad30') },
    { value: 40, label: t('ws.drawer.pad40') },
    { value: 50, label: t('ws.drawer.pad50') },
  ]
  const latexStylePresetOptions: { value: NonNullable<GlobalSettings['latexStylePreset']>; label: string }[] = [
    { value: 'classic', label: t('ws.drawer.presetClassic') },
    { value: 'modern', label: t('ws.drawer.presetModern') },
    { value: 'minimal', label: t('ws.drawer.presetMinimal') },
    { value: 'academic', label: t('ws.drawer.presetAcademic') },
  ]
  const latexFontFamilyOptions: { value: NonNullable<GlobalSettings['latexFontFamily']>; label: string }[] = [
    { value: 'classic', label: t('ws.drawer.fontClassic') },
    { value: 'sans', label: t('ws.drawer.fontSans') },
    { value: 'song', label: t('ws.drawer.fontSong') },
    { value: 'kai', label: t('ws.drawer.fontKai') },
  ]

  if (templateType === 'html') {
    const builderSettings = withSettingsDefaults(globalSettings.builderSettings)
    const activeThemeColor =
      normalizeCssColor(builderSettings.customAccentColor) ||
      normalizeCssColor(globalSettings.themeColor) ||
      (builderSettings.accentColor === 'black' ? PLAIN_BLACK_COLOR : undefined) ||
      (builderSettings.accentCustomized
        ? ACCENT_COLOR_MAP[builderSettings.accentColor]?.primary
        : undefined)

    const activeFont =
      builderSettings.customFontFamily || globalSettings.fontFamily || ''

    const handleHtmlThemeColorChange = (nextColor: string | undefined) => {
      if (!nextColor) {
        updateGlobalSettings({
          themeColor: undefined,
          builderSettings: {
            ...builderSettings,
            accentColor: 'blue',
            customAccentColor: undefined,
            accentCustomized: false,
          } as unknown as Record<string, unknown>,
        })
        return
      }
      const matchedPreset = THEME_COLOR_PRESETS.find(
        (p) => p.value.toLowerCase() === nextColor.toLowerCase(),
      )
      updateGlobalSettings({
        themeColor: nextColor,
        builderSettings: {
          ...builderSettings,
          accentColor: matchedPreset?.accentKey || builderSettings.accentColor,
          customAccentColor: nextColor,
          accentCustomized: true,
        } as unknown as Record<string, unknown>,
      })
    }

    const handleHtmlFontChange = (nextFont: string | undefined, bodyFont?: 'serif' | 'sans-serif' | 'mono') => {
      updateGlobalSettings({
        fontFamily: nextFont,
        builderSettings: {
          ...builderSettings,
          customFontFamily: nextFont,
          fontCustomized: Boolean(nextFont),
          ...(bodyFont
            ? {
                fontSize: {
                  ...builderSettings.fontSize,
                  bodyFont,
                  headerFont: bodyFont,
                },
              }
            : {}),
        } as unknown as Record<string, unknown>,
      })
    }

    const handleHtmlBaseFontPxChange = (px: number | undefined) => {
      updateGlobalSettings({
        baseFontSize: px ?? 16,
        fontSize: undefined,
        builderSettings: {
          ...builderSettings,
          customBaseFontSizePx: px,
        } as unknown as Record<string, unknown>,
      })
    }

    return (
      <div className="space-y-5">
        {/* 主题色与字体自由覆盖（解锁 ASu-Tech / ASu-01..18 / 所有 HTML 模板） */}
        <div className="rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-white dark:bg-slate-800/40 p-3 space-y-4">
          <div className="text-xs font-bold font-mono fresh:font-sans text-slate-800 dark:text-slate-100">
            {t('ws.drawer.htmlThemeSection')}
          </div>

          <AccentColorPicker
            label={t('ws.drawer.htmlAccentLabel')}
            value={activeThemeColor}
            onChange={handleHtmlThemeColorChange}
            ariaPrefix="HTML主题色"
          />

          <AccentColorPicker
            label={t('ws.drawer.textColorLabel')}
            value={builderSettings.customTextColor}
            onChange={(customTextColor) =>
              updateGlobalSettings({
                builderSettings: {
                  ...builderSettings,
                  customTextColor,
                } as unknown as Record<string, unknown>,
              })
            }
            ariaPrefix="HTML正文色"
          />

          <div className="space-y-2">
            <label className={labelClass}>{t('ws.drawer.fontSchemeLabel')}</label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleHtmlFontChange(undefined)}
                className={cn(
                  'px-2.5 py-1 text-xs border rounded-none fresh:rounded-md',
                  !activeFont
                    ? 'border-brand bg-brand text-white font-semibold neo:border-black'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-black',
                )}
              >
                {t('ws.drawer.templateDefault')}
              </button>
              {FONT_FAMILY_PRESETS.map((preset) => {
                const isActive = activeFont === preset.value
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleHtmlFontChange(preset.value, preset.bodyFont)}
                    className={cn(
                      'px-2.5 py-1 text-xs border rounded-none fresh:rounded-md',
                      isActive
                        ? 'border-brand bg-brand text-white font-semibold neo:border-black'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-black',
                    )}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>
            <input
              type="text"
              aria-label={t('ws.drawer.customFontAria')}
              value={activeFont}
              placeholder={t('ws.drawer.customFontPh')}
              onChange={(e) => handleHtmlFontChange(e.target.value || undefined)}
              className={cn(inputBaseClass, 'py-1.5 text-xs')}
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <label className={labelClass}>{t('ws.drawer.baseFontPx')}</label>
              <input
                type="number"
                min={10}
                max={22}
                placeholder={t('ws.drawer.defaultBaseFontPh')}
                aria-label="HTML全局正文字号"
                value={builderSettings.customBaseFontSizePx ?? ''}
                onChange={(e) => {
                  const n = e.target.value ? Number(e.target.value) : undefined
                  handleHtmlBaseFontPxChange(n && Number.isFinite(n) ? n : undefined)
                }}
                className={cn(inputBaseClass, 'py-1.5 text-xs')}
              />
            </div>
            <button
              type="button"
              onClick={() => handleHtmlBaseFontPxChange(undefined)}
              className="mt-5 px-2.5 py-1.5 text-xs border border-slate-300 bg-white hover:border-black rounded-none fresh:rounded-md"
            >
              {t('ws.drawer.resetFontPx')}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <label htmlFor="html-section-title-size" className={labelClass}>{t('ws.drawer.sectionTitlePx')}</label>
              <input
                id="html-section-title-size"
                type="number"
                min={10}
                max={36}
                step={0.5}
                placeholder={t('ws.drawer.sectionTitleAuto')}
                value={globalSettings.headerSize ?? ''}
                onChange={(e) => {
                  const value = e.target.value
                  const size = Number(value)
                  if (!value || (Number.isFinite(size) && size >= 10 && size <= 36)) {
                    updateGlobalSettings({ headerSize: value ? size : undefined })
                  }
                }}
                className={cn(inputBaseClass, 'py-1.5 text-xs')}
              />
            </div>
            <button
              type="button"
              aria-label={t('ws.drawer.resetSectionTitlePx')}
              onClick={() => updateGlobalSettings({ headerSize: undefined })}
              className="mt-5 px-2.5 py-1.5 text-xs border border-slate-300 bg-white hover:border-black rounded-none fresh:rounded-md"
            >
              {t('ws.drawer.reset')}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">{t('ws.drawer.sectionTitleHint')}</p>
        </div>

        {/* 单模块样式覆盖 */}
        <ModuleStyleOverrideCard
          globalSettings={globalSettings}
          updateGlobalSettings={updateGlobalSettings}
        />

        <FormattingControls
          settings={builderSettings}
          onChange={(next) => {
            const accentChanged = next.accentColor !== builderSettings.accentColor
            const baseChanged = next.fontSize.base !== builderSettings.fontSize.base ||
              next.customBaseFontSizePx !== builderSettings.customBaseFontSizePx
            const headerScaleChanged = next.fontSize.headerScale !== builderSettings.fontSize.headerScale
            const fontChanged =
              next.fontSize.bodyFont !== builderSettings.fontSize.bodyFont ||
              next.fontSize.headerFont !== builderSettings.fontSize.headerFont
            const nextPrimary = accentChanged
              ? ACCENT_COLOR_MAP[next.accentColor]?.primary
              : next.customAccentColor
            updateGlobalSettings({
              ...(accentChanged && nextPrimary ? { themeColor: nextPrimary } : {}),
              ...(baseChanged ? { baseFontSize: undefined, fontSize: undefined } : {}),
              ...(headerScaleChanged ? { headerSize: undefined } : {}),
              builderSettings: {
                ...next,
                customAccentColor: accentChanged ? nextPrimary : builderSettings.customAccentColor,
                accentCustomized: accentChanged ? true : builderSettings.accentCustomized,
                customFontFamily: fontChanged ? undefined : builderSettings.customFontFamily,
                fontCustomized: fontChanged ? true : builderSettings.fontCustomized,
                customBaseFontSizePx: next.customBaseFontSizePx,
                presetMode: builderSettings.presetMode,
              } as unknown as Record<string, unknown>,
            })
          }}
          hideTemplateSection
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* LaTeX 风格预设 / 字体 / 配色解锁 */}
      <div className="rounded-none fresh:rounded-md border border-black fresh:border-slate-200 bg-white dark:bg-slate-800/40 p-3 space-y-4">
        <div className="text-xs font-bold font-mono fresh:font-sans text-slate-800 dark:text-slate-100">
          {t('ws.drawer.latexSectionTitle')}
        </div>

        <div>
          <label className={labelClass}>{t('ws.drawer.latexPresetLabel')}</label>
          <DropdownSelect
            options={latexStylePresetOptions}
            value={globalSettings.latexStylePreset || 'classic'}
            onChange={(v) => updateGlobalSettings({ latexStylePreset: v })}
          />
        </div>

        <div>
          <label className={labelClass}>{t('ws.drawer.latexFontLabel')}</label>
          <DropdownSelect
            options={latexFontFamilyOptions}
            value={
              (globalSettings.latexFontFamily as NonNullable<GlobalSettings['latexFontFamily']>) ||
              'classic'
            }
            onChange={(v) => updateGlobalSettings({ latexFontFamily: v })}
          />
        </div>

        <AccentColorPicker
          label={t('ws.drawer.latexAccentLabel')}
          value={globalSettings.latexAccentColor || globalSettings.themeColor}
          onChange={(latexAccentColor) =>
            updateGlobalSettings({
              latexAccentColor,
              themeColor: latexAccentColor,
            })
          }
          ariaPrefix="LaTeX强调色"
        />

        <AccentColorPicker
          label={t('ws.drawer.textColorLabel')}
          value={globalSettings.latexTextColor}
          onChange={(latexTextColor) => updateGlobalSettings({ latexTextColor })}
          ariaPrefix="LaTeX正文色"
        />
      </div>

      <FontSizeControl
        value={globalSettings.latexFontSize || DEFAULT_FONT_SIZE}
        onChange={(value) => updateGlobalSettings({ latexFontSize: value })}
      />

      {/* 页面边距 */}
      <div>
        <label className={labelClass}>{t('ws.drawer.pageMarginLabel')}</label>
        <DropdownSelect
          options={pageMarginOptions}
          value={globalSettings.latexMargin || 'standard'}
          onChange={(v) => updateGlobalSettings({ latexMargin: v })}
        />
      </div>

      {/* 行间距 */}
      <LineSpacingControl
        value={globalSettings.latexLineSpacing || 1.0}
        onChange={(v) => updateGlobalSettings({ latexLineSpacing: v })}
      />

      {/* 经历项间距 */}
      <div>
        <label className={labelClass}>{t('ws.drawer.expGapLabel')}</label>
        <DropdownSelect
          options={experienceGapOptions}
          value={globalSettings.experienceGap ?? 1}
          onChange={(v) => updateGlobalSettings({ experienceGap: v })}
        />
      </div>

      <div>
        <label className={labelClass}>{t('ws.drawer.projGapLabel')}</label>
        <DropdownSelect
          options={experienceGapOptions}
          value={globalSettings.projectExperienceGap ?? 1}
          onChange={(v) => updateGlobalSettings({ projectExperienceGap: v })}
        />
      </div>

      {/* 页面内边距 */}
      <div>
        <label className={labelClass}>{t('ws.drawer.pagePaddingLabel')}</label>
        <DropdownSelect
          options={pagePaddingOptions}
          value={globalSettings.pagePadding ?? 40}
          onChange={(v) => updateGlobalSettings({ pagePadding: v })}
        />
      </div>

      {/* 单模块样式覆盖 */}
      <ModuleStyleOverrideCard
        globalSettings={globalSettings}
        updateGlobalSettings={updateGlobalSettings}
      />

      {/* 头部间距（LaTeX）：姓名/联系方式区域的三段留白，拖动滑块调整、负值压缩留白 */}
      <div className="rounded-none fresh:rounded-md bg-blue-50/50 dark:bg-slate-800/50 border border-blue-100/50 p-3 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">{t('ws.drawer.headerGapTitle')}</label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {t('ws.drawer.headerGapHint')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHeaderGapExpanded((v) => !v)}
            className="p-1 rounded hover:bg-blue-100/50 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 transition-colors shrink-0"
            title={headerGapExpanded ? t('ws.side.collapse') : t('ws.side.expand')}
          >
            <ChevronDown className={cn('w-4 h-4 transition-transform', headerGapExpanded && 'rotate-180')} />
          </button>
        </div>
        {headerGapExpanded && (
          <>
            <HeaderGapControl
              label={t('ws.drawer.topGap')}
              hint={t('ws.drawer.topGapHint')}
              value={normalizeDecimal((globalSettings.latexHeaderTopGapPx ?? HEADER_TOP_GAP_BASELINE) - HEADER_TOP_GAP_BASELINE)}
              onChange={(v) => updateGlobalSettings({ latexHeaderTopGapPx: normalizeDecimal(HEADER_TOP_GAP_BASELINE + v) })}
            />
            <HeaderGapControl
              label={t('ws.drawer.nameContactGap')}
              hint={t('ws.drawer.nameContactGapHint')}
              value={normalizeDecimal((globalSettings.latexHeaderNameContactGapPx ?? HEADER_NAME_CONTACT_GAP_BASELINE) - HEADER_NAME_CONTACT_GAP_BASELINE)}
              onChange={(v) => updateGlobalSettings({ latexHeaderNameContactGapPx: normalizeDecimal(HEADER_NAME_CONTACT_GAP_BASELINE + v) })}
            />
            <HeaderGapControl
              label={t('ws.drawer.bottomGap')}
              hint={t('ws.drawer.bottomGapHint')}
              value={normalizeDecimal((globalSettings.latexHeaderBottomGapPx ?? HEADER_BOTTOM_GAP_BASELINE) - HEADER_BOTTOM_GAP_BASELINE)}
              onChange={(v) => updateGlobalSettings({ latexHeaderBottomGapPx: normalizeDecimal(HEADER_BOTTOM_GAP_BASELINE + v) })}
            />
          </>
        )}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
        {t('ws.drawer.autoRerenderHint')}
      </p>
    </div>
  )
}

export type SettingsDrawerTab = 'template' | 'format'

interface SettingsDrawerProps {
  /** 当前展开的 tab；null 表示收起 */
  activeTab: SettingsDrawerTab | null
  /** 点击 tab / segmented：同 tab 收起，异 tab 切换（由父级实现 toggle 语义） */
  onToggleTab: (tab: SettingsDrawerTab) => void
  onClose: () => void
  /** 抽屉左缘对齐轨道左缘；覆盖层宽度 = 轨道 + EditPanel（不含预览列） */
  overlayWidth: number
  /** 抽屉从轨道右缘 slide 出：轨道宽度决定初始位移 */
  trackWidth: number
  templateType?: 'latex' | 'html'
  globalSettings: GlobalSettings
  onSelectTemplate: (selection: TemplateSelection) => void
  updateGlobalSettings: (settings: Partial<GlobalSettings>) => void
}

const TAB_META: { key: SettingsDrawerTab; label: string }[] = [
  { key: 'template', label: '🎨 模板' },
  { key: 'format', label: '⚙ 排版' },
]

export default function SettingsDrawer({
  activeTab,
  onToggleTab,
  onClose,
  overlayWidth,
  trackWidth,
  templateType,
  globalSettings,
  onSelectTemplate,
  updateGlobalSettings,
}: SettingsDrawerProps) {
  const { t: tr } = useLocale()
  const tabMeta: { key: SettingsDrawerTab; label: string }[] = [
    { key: 'template', label: tr('ws.side.tabTemplate') },
    { key: 'format', label: tr('ws.side.tabFormat') },
  ]
  // 抽屉右缘从轨道右缘（trackWidth）滑出到 DRAWER_WIDTH，初始位移为负
  const slideOffset = trackWidth - DRAWER_WIDTH

  return (
    <AnimatePresence>
      {activeTab && (
        <motion.div
          key="settings-drawer"
          initial={false}
          className="absolute left-0 top-0 bottom-0 z-20 flex"
          style={{ width: overlayWidth }}
        >
          {/* 抽屉面板 */}
          <motion.div
            initial={{ x: slideOffset }}
            animate={{ x: 0 }}
            exit={{ x: slideOffset }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={cn(
              'relative h-full flex flex-col shrink-0',
              'bg-white dark:bg-slate-900',
              'border-r-2 fresh:border-r border-black fresh:border-slate-200 dark:border-slate-100',
              'shadow-[4px_0px_16px_-4px_rgba(0,0,0,0.25)]'
            )}
            style={{ width: DRAWER_WIDTH }}
          >
            {/* 抽屉头部：tab（原 segmented）+ 关闭 */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700 shrink-0">
              <div className="flex items-center border border-black fresh:border-slate-200 dark:border-slate-100 shadow-[2px_2px_0px_0px_#000000] fresh:shadow-sm dark:shadow-[2px_2px_0px_0px_#ffffff]">
                {tabMeta.map((t) => {
                  const isActive = activeTab === t.key
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => onToggleTab(t.key)}
                      className={cn(
                        'px-4 py-1.5 text-sm font-bold font-mono fresh:font-sans transition-colors',
                        isActive
                          ? 'bg-[#4285F4] text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      )}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 transition-colors"
                title={tr('ws.side.collapse')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 抽屉内容：切 tab 即时换，无 slide */}
            <div className="flex-1 overflow-y-auto p-4">
              {activeTab === 'template' ? (
                <TemplateTab
                  templateType={templateType}
                  globalSettings={globalSettings}
                  onSelectTemplate={onSelectTemplate}
                />
              ) : activeTab === 'format' ? (
                <FormatTab
                  templateType={templateType}
                  globalSettings={globalSettings}
                  updateGlobalSettings={updateGlobalSettings}
                />
              ) : null}
            </div>
          </motion.div>

          {/* scrim：EditPanel 未被抽屉盖住的部分，半透明；点击收起。预览列不在覆盖层内，始终明亮 */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="flex-1 bg-black/30 cursor-pointer"
            onClick={onClose}
          />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
