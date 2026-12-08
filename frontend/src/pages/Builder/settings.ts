/**
 * 模板设置系统 —— 移植自 Resume-Matcher lib/types/template-settings.ts。
 * RM 全部 7 套模板已齐(双栏两套于 2026-07-08 补齐)。
 */
import type React from 'react'
import type { SectionStyleOverride } from '../Workspace/v2/types'

export type AsuVariantId =
  | 'asu-01'
  | 'asu-02'
  | 'asu-03'
  | 'asu-04'
  | 'asu-05'
  | 'asu-06'
  | 'asu-07'
  | 'asu-08'
  | 'asu-09'
  | 'asu-10'
  | 'asu-11'
  | 'asu-12'
  | 'asu-13'
  | 'asu-14'
  | 'asu-15'
  | 'asu-16'
  | 'asu-17'
  | 'asu-18'

export type TemplateType =
  | 'swiss-single'
  | 'swiss-two-column'
  | 'modern'
  | 'modern-two-column'
  | 'latex'
  | 'clean'
  | 'vivid'
  | 'asu-tech'
  | AsuVariantId

export type PageSize = 'A4' | 'LETTER'

export type AccentColor = 'blue' | 'black' | 'green' | 'orange' | 'red'

export const PLAIN_BLACK_COLOR = '#151515'
export const ASU_DEFAULT_BLUE = '#2458b8'

export const THEME_COLOR_PRESETS: ReadonlyArray<{ label: string; value: string; accentKey?: AccentColor }> = [
  { label: '纯黑', value: PLAIN_BLACK_COLOR, accentKey: 'black' },
  { label: '经典蓝', value: '#2458b8', accentKey: 'blue' },
  { label: '商务蓝', value: '#1D4ED8', accentKey: 'blue' },
  { label: '森林绿', value: '#15803D', accentKey: 'green' },
  { label: '活力橙', value: '#EA580C', accentKey: 'orange' },
  { label: '绛红', value: '#DC2626', accentKey: 'red' },
]

export const FONT_FAMILY_PRESETS: ReadonlyArray<{ label: string; value: string; bodyFont: BodyFontFamily }> = [
  { label: '系统无衬线', value: '"PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif', bodyFont: 'sans-serif' },
  { label: '经典衬线', value: '"Times New Roman", "Songti SC", "SimSun", Georgia, serif', bodyFont: 'serif' },
  { label: '等宽代码', value: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace', bodyFont: 'mono' },
]

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const NAMED_COLORS: Record<string, string> = {
  black: PLAIN_BLACK_COLOR,
  blue: '#1D4ED8',
  green: '#15803D',
  orange: '#EA580C',
  red: '#DC2626',
}

/** Validate and normalize CSS hex/safe-named color to #RRGGBB (rejects CSS injection). */
export function normalizeCssColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const named = NAMED_COLORS[trimmed.toLowerCase()]
  if (named) return named
  if (!HEX_COLOR_RE.test(trimmed)) return undefined
  if (trimmed.length === 4) {
    const r = trimmed[1]
    const g = trimmed[2]
    const b = trimmed[3]
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return trimmed.toLowerCase()
}

export function isValidCssColor(raw: unknown): raw is string {
  return normalizeCssColor(raw) !== undefined
}

const UNSAFE_FONT_CHARS_RE = /[;{}<>\\]/

/** Map a font key or custom font family name safely into a CSS font-family stack. */
export function resolveFontFamilyCss(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed || trimmed === 'inherit' || trimmed === 'default' || UNSAFE_FONT_CHARS_RE.test(trimmed)) {
    return undefined
  }
  if (trimmed === 'serif') return BODY_FONT_MAP.serif
  if (trimmed === 'sans-serif' || trimmed === 'sans') return BODY_FONT_MAP['sans-serif']
  if (trimmed === 'mono' || trimmed === 'monospace') return BODY_FONT_MAP.mono
  if (trimmed.includes(',')) return trimmed
  const quoted = /\s/.test(trimmed) && !/^["'].*["']$/.test(trimmed) ? `"${trimmed}"` : trimmed
  return `${quoted}, "PingFang SC", "Microsoft YaHei", sans-serif`
}

export type SpacingLevel = 1 | 2 | 3 | 4 | 5

export type HeaderFontFamily = 'serif' | 'sans-serif' | 'mono'
export type BodyFontFamily = 'serif' | 'sans-serif' | 'mono'

export interface MarginSettings {
  top: number // 5-25mm
  bottom: number
  left: number
  right: number
}

export interface SpacingSettings {
  section: SpacingLevel
  item: SpacingLevel
  lineHeight: SpacingLevel
}

export interface FontSizeSettings {
  base: SpacingLevel
  headerScale: SpacingLevel
  headerFont: HeaderFontFamily
  bodyFont: BodyFontFamily
}

export interface TemplateSettings {
  template: TemplateType
  pageSize: PageSize
  margins: MarginSettings
  spacing: SpacingSettings
  fontSize: FontSizeSettings
  compactMode: boolean
  showContactIcons: boolean
  accentColor: AccentColor
  /** 自定义主强调色（hex，如 '#151515'、'#2458b8'），优先于 accentColor 枚举 */
  customAccentColor?: string
  /** 自定义正文色（hex） */
  customTextColor?: string
  /** 自定义字体名称或字体栈 */
  customFontFamily?: string
  /** 自定义正文字号（px，10..20） */
  customBaseFontSizePx?: number
  /** 自定义行高（1.0..2.0） */
  customLineHeight?: number
  /** 自由定制基础模板标记 */
  presetMode?: 'default' | 'custom-base'
  /** 是否显式改动过字体/颜色（避免默认模版强覆盖 ASu 签名风格） */
  fontCustomized?: boolean
  accentCustomized?: boolean
}

export const DEFAULT_TEMPLATE_SETTINGS: TemplateSettings = {
  template: 'latex',
  pageSize: 'A4',
  margins: { top: 10, bottom: 10, left: 10, right: 10 },
  spacing: { section: 3, item: 2, lineHeight: 3 },
  fontSize: { base: 3, headerScale: 3, headerFont: 'serif', bodyFont: 'serif' },
  compactMode: false,
  showContactIcons: false,
  accentColor: 'blue',
}

export const PAGE_SIZE_INFO: Record<PageSize, { name: string; dimensions: string }> = {
  A4: { name: 'A4', dimensions: '210 × 297 mm' },
  LETTER: { name: 'US Letter', dimensions: '8.5 × 11 in' },
}

export const SECTION_SPACING_MAP: Record<SpacingLevel, string> = {
  1: '0.375rem', // 6px
  2: '0.625rem', // 10px
  3: '1rem', // 16px - default
  4: '1.25rem', // 20px
  5: '1.5rem', // 24px
}

export const ITEM_SPACING_MAP: Record<SpacingLevel, string> = {
  1: '0.125rem', // 2px
  2: '0.25rem', // 4px - default
  3: '0.5rem', // 8px
  4: '0.75rem', // 12px
  5: '1rem', // 16px
}

export const LINE_HEIGHT_MAP: Record<SpacingLevel, number> = {
  1: 1.15,
  2: 1.25,
  3: 1.35, // default
  4: 1.45,
  5: 1.55,
}

export const FONT_SIZE_MAP: Record<SpacingLevel, string> = {
  1: '11px',
  2: '12px',
  3: '14px', // default
  4: '15px',
  5: '16px',
}

export const HEADER_SCALE_MAP: Record<SpacingLevel, number> = {
  1: 1.5,
  2: 1.75,
  3: 2, // default
  4: 2.25,
  5: 2.5,
}

export const SECTION_HEADER_SCALE_MAP: Record<SpacingLevel, number> = {
  1: 1.0,
  2: 1.1,
  3: 1.2, // default
  4: 1.3,
  5: 1.4,
}

export const HEADER_FONT_MAP: Record<HeaderFontFamily, string> = {
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  'sans-serif': 'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
  mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
}

export const BODY_FONT_MAP: Record<BodyFontFamily, string> = {
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  'sans-serif': 'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
  mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
}

export const ACCENT_COLOR_MAP: Record<
  AccentColor,
  { primary: string; light: string; name: string }
> = {
  blue: { primary: '#1D4ED8', light: '#DBEAFE', name: '蓝' },
  black: { primary: '#151515', light: '#E5E7EB', name: '纯黑' },
  green: { primary: '#15803D', light: '#DCFCE7', name: '绿' },
  orange: { primary: '#EA580C', light: '#FED7AA', name: '橙' },
  red: { primary: '#DC2626', light: '#FEE2E2', name: '红' },
}

// Compact mode multiplier (applied to spacing values only, NOT line-height)
export const COMPACT_MULTIPLIER = 0.6

// Line height gets a gentler reduction in compact mode
export const COMPACT_LINE_HEIGHT_MULTIPLIER = 0.92

/** Resolve explicit accent override from TemplateSettings (undefined when untouched default). */
export function resolveEffectiveAccentColor(settings?: TemplateSettings): string | undefined {
  if (!settings) return undefined
  const custom = normalizeCssColor(settings.customAccentColor)
  if (custom) return custom
  if (settings.accentColor === 'black') return PLAIN_BLACK_COLOR
  if (settings.accentColor && settings.accentColor !== 'blue') {
    return ACCENT_COLOR_MAP[settings.accentColor]?.primary
  }
  if (settings.accentCustomized) {
    return ACCENT_COLOR_MAP[settings.accentColor]?.primary || ACCENT_COLOR_MAP.blue.primary
  }
  return undefined
}

/**
 * Convert TemplateSettings to CSS custom properties
 */
export function settingsToCssVars(settings?: TemplateSettings): React.CSSProperties {
  const s = settings || DEFAULT_TEMPLATE_SETTINGS
  const compact = s.compactMode ? COMPACT_MULTIPLIER : 1

  const accentColors = ACCENT_COLOR_MAP[s.accentColor] || ACCENT_COLOR_MAP.blue
  const customAccent = normalizeCssColor(s.customAccentColor)
  const effectiveAccent = customAccent || accentColors.primary
  const explicitAsuAccent = resolveEffectiveAccentColor(s)
  const explicitText = normalizeCssColor(s.customTextColor)
  const customFontCss = resolveFontFamilyCss(s.customFontFamily)
  const baseFontSize =
    typeof s.customBaseFontSizePx === 'number' && Number.isFinite(s.customBaseFontSizePx) && s.customBaseFontSizePx >= 10 && s.customBaseFontSizePx <= 22
      ? `${s.customBaseFontSizePx}px`
      : FONT_SIZE_MAP[s.fontSize.base]
  const rawLineHeight =
    typeof s.customLineHeight === 'number' && Number.isFinite(s.customLineHeight) && s.customLineHeight >= 1.0 && s.customLineHeight <= 2.0
      ? s.customLineHeight
      : LINE_HEIGHT_MAP[s.spacing.lineHeight]

  const vars: Record<string, string | number> = {
    '--section-gap': s.compactMode
      ? `calc(${SECTION_SPACING_MAP[s.spacing.section]} * ${compact})`
      : SECTION_SPACING_MAP[s.spacing.section],
    '--item-gap': s.compactMode
      ? `calc(${ITEM_SPACING_MAP[s.spacing.item]} * ${compact})`
      : ITEM_SPACING_MAP[s.spacing.item],
    // Line-height uses a gentler multiplier to avoid text overlap
    '--line-height': s.compactMode
      ? rawLineHeight * COMPACT_LINE_HEIGHT_MULTIPLIER
      : rawLineHeight,
    '--font-size-base': baseFontSize,
    '--header-scale': HEADER_SCALE_MAP[s.fontSize.headerScale],
    '--section-header-scale': SECTION_HEADER_SCALE_MAP[s.fontSize.headerScale],
    '--header-font': customFontCss || HEADER_FONT_MAP[s.fontSize.headerFont],
    '--body-font': customFontCss || BODY_FONT_MAP[s.fontSize.bodyFont],
    '--margin-top': `${s.margins.top}mm`,
    '--margin-bottom': `${s.margins.bottom}mm`,
    '--margin-left': `${s.margins.left}mm`,
    '--margin-right': `${s.margins.right}mm`,
    '--resume-accent-primary': effectiveAccent,
    '--resume-accent-light': customAccent ? `${customAccent}22` : accentColors.light,
  }

  if (explicitAsuAccent) {
    vars['--asu-accent-override'] = explicitAsuAccent
    vars['--asu-accent-light'] = `${explicitAsuAccent}33`
  }
  if (explicitText) {
    vars['--asu-text-override'] = explicitText
  }
  if (customFontCss) {
    vars['--asu-body-font-override'] = customFontCss
    vars['--asu-heading-font-override'] = customFontCss
  } else if (s.fontCustomized) {
    vars['--asu-body-font-override'] = BODY_FONT_MAP[s.fontSize.bodyFont]
    vars['--asu-heading-font-override'] = HEADER_FONT_MAP[s.fontSize.headerFont]
  }
  if (typeof s.customBaseFontSizePx === 'number' && Number.isFinite(s.customBaseFontSizePx)) {
    vars['--asu-font-size-override'] = `${s.customBaseFontSizePx}px`
  } else if (s.fontSize.base !== DEFAULT_TEMPLATE_SETTINGS.fontSize.base) {
    vars['--asu-font-size-override'] = FONT_SIZE_MAP[s.fontSize.base]
  }
  if (typeof s.customLineHeight === 'number' && Number.isFinite(s.customLineHeight)) {
    vars['--asu-line-height-override'] = s.customLineHeight
  } else if (s.spacing.lineHeight !== DEFAULT_TEMPLATE_SETTINGS.spacing.lineHeight) {
    vars['--asu-line-height-override'] = LINE_HEIGHT_MAP[s.spacing.lineHeight]
  }

  return vars as React.CSSProperties
}

/** Style context consumed by ASu-Tech and ASu-01..18 templates (merged from globalSettings + builderSettings). */
export interface AsuResolvedStyleContext {
  themeColor?: string
  textColor?: string
  fontFamily?: string
  headerFont?: string
  bodyFont?: string
  baseFontSizePx?: number
  sectionTitleSizePx?: number
  itemTitleSizePx?: number
  fontSizePt?: number
  lineHeight?: number
  sectionSpacingPx?: number
  companyNameFontSize?: number
  schoolNameFontSize?: number
  projectNameFontSize?: number
  projectLinkFontSize?: number
  sectionStyles?: Record<string, SectionStyleOverride>
  presetMode?: 'default' | 'custom-base'
}

/** Build inline CSS variables for ASu template root containers from merged style context. */
export function buildAsuContainerCssVars(ctx?: AsuResolvedStyleContext): React.CSSProperties | undefined {
  if (!ctx) return undefined
  const vars: Record<string, string | number> = {}
  const accent = normalizeCssColor(ctx.themeColor)
  const text = normalizeCssColor(ctx.textColor)
  const bodyFont = resolveFontFamilyCss(ctx.bodyFont || ctx.fontFamily)
  const headingFont = resolveFontFamilyCss(ctx.headerFont || ctx.fontFamily)

  if (accent) {
    vars['--asu-accent-override'] = accent
    vars['--asu-accent-light'] = `${accent}33`
    vars['--resume-accent-primary'] = accent
  }
  if (text) {
    vars['--asu-text-override'] = text
  }
  if (bodyFont) {
    vars['--asu-body-font-override'] = bodyFont
  }
  if (headingFont) {
    vars['--asu-heading-font-override'] = headingFont
  }
  if (typeof ctx.fontSizePt === 'number' && Number.isFinite(ctx.fontSizePt) && ctx.fontSizePt >= 7 && ctx.fontSizePt <= 18) {
    vars['--asu-font-size-override'] = `${ctx.fontSizePt}pt`
  } else if (typeof ctx.baseFontSizePx === 'number' && Number.isFinite(ctx.baseFontSizePx) && ctx.baseFontSizePx >= 10 && ctx.baseFontSizePx <= 24) {
    vars['--asu-font-size-override'] = `${ctx.baseFontSizePx}px`
  }
  if (typeof ctx.sectionTitleSizePx === 'number' && Number.isFinite(ctx.sectionTitleSizePx) && ctx.sectionTitleSizePx >= 10 && ctx.sectionTitleSizePx <= 36) {
    vars['--section-title-size'] = `${ctx.sectionTitleSizePx}px`
  }
  if (typeof ctx.itemTitleSizePx === 'number' && Number.isFinite(ctx.itemTitleSizePx) && ctx.itemTitleSizePx >= 10 && ctx.itemTitleSizePx <= 32) {
    vars['--section-item-title-size'] = `${ctx.itemTitleSizePx}px`
  }
  if (typeof ctx.lineHeight === 'number' && Number.isFinite(ctx.lineHeight) && ctx.lineHeight >= 1.0 && ctx.lineHeight <= 2.2) {
    vars['--asu-line-height-override'] = ctx.lineHeight
  }
  if (typeof ctx.sectionSpacingPx === 'number' && Number.isFinite(ctx.sectionSpacingPx) && ctx.sectionSpacingPx >= 0 && ctx.sectionSpacingPx <= 48) {
    vars['--asu-section-gap-override'] = `${ctx.sectionSpacingPx}px`
  }

  return Object.keys(vars).length > 0 ? (vars as React.CSSProperties) : undefined
}

/** Convert a per-module SectionStyleOverride into scoped CSS custom properties. */
export function resolveSectionStyleVars(override?: SectionStyleOverride): React.CSSProperties | undefined {
  if (!override) return undefined
  const vars: Record<string, string | number> = {}
  const accent = normalizeCssColor(override.accentColor)
  const text = normalizeCssColor(override.textColor)
  const font = resolveFontFamilyCss(override.fontFamily)

  if (accent) {
    vars['--section-accent'] = accent
    vars['--section-rule'] = accent
    vars['--section-subheading'] = accent
  }
  if (text) {
    vars['--section-text'] = text
  }
  if (font) {
    vars['--section-font'] = font
  }
  if (typeof override.titleFontSize === 'number' && Number.isFinite(override.titleFontSize) && override.titleFontSize >= 10 && override.titleFontSize <= 36) {
    vars['--section-title-size'] = `${override.titleFontSize}px`
  }
  if (typeof override.bodyFontSize === 'number' && Number.isFinite(override.bodyFontSize) && override.bodyFontSize >= 10 && override.bodyFontSize <= 24) {
    vars['--section-body-size'] = `${override.bodyFontSize}px`
  }
  if (typeof override.itemTitleFontSize === 'number' && Number.isFinite(override.itemTitleFontSize) && override.itemTitleFontSize >= 10 && override.itemTitleFontSize <= 32) {
    vars['--section-item-title-size'] = `${override.itemTitleFontSize}px`
  }
  if (override.density === 'compact') {
    vars['--section-margin-top'] = '4px'
    vars['--section-item-gap'] = '2px'
  } else if (override.density === 'relaxed') {
    vars['--section-margin-top'] = '14px'
    vars['--section-item-gap'] = '8px'
  }

  return Object.keys(vars).length > 0 ? (vars as React.CSSProperties) : undefined
}

/**
 * 对不可信的部分设置(localStorage / 简历内嵌 builderSettings)做字段级默认合并。
 */
export function withSettingsDefaults(partial: unknown): TemplateSettings {
  const parsed = (partial && typeof partial === 'object' ? partial : {}) as Partial<TemplateSettings>
  return {
    ...DEFAULT_TEMPLATE_SETTINGS,
    ...parsed,
    margins: { ...DEFAULT_TEMPLATE_SETTINGS.margins, ...parsed.margins },
    spacing: { ...DEFAULT_TEMPLATE_SETTINGS.spacing, ...parsed.spacing },
    fontSize: { ...DEFAULT_TEMPLATE_SETTINGS.fontSize, ...parsed.fontSize },
  }
}

/** Create a clean, unlocked customizable base template preset (neutral black #151515, unlocked fonts/sections). */
export function createCustomizableBaseSettings(existing?: unknown): TemplateSettings {
  const current = withSettingsDefaults(existing)
  return {
    ...current,
    template: 'asu-tech',
    presetMode: 'custom-base',
    accentColor: 'black',
    customAccentColor: PLAIN_BLACK_COLOR,
    accentCustomized: true,
    showContactIcons: false,
    margins: { top: 10, bottom: 10, left: 10, right: 10 },
  }
}

export interface TemplateInfo {
  id: TemplateType
  name: string
  description: string
}

export const TEMPLATE_OPTIONS: TemplateInfo[] = [
  {
    id: 'latex',
    name: 'LaTeX',
    description: 'Classic serif academic layout with ruled section headers',
  },
  {
    id: 'swiss-single',
    name: 'Single Column',
    description: 'Traditional full-width layout with maximum content density',
  },
  {
    id: 'swiss-two-column',
    name: 'Two Column',
    description: 'Swiss two-column layout with sidebar for education and skills',
  },
  {
    id: 'modern',
    name: 'Modern',
    description: 'Colorful accents with customizable theme colors',
  },
  {
    id: 'modern-two-column',
    name: 'Modern 2-Col',
    description: 'Modern accent design in a two-column sidebar layout',
  },
  {
    id: 'clean',
    name: 'Clean',
    description: 'Minimal sans layout with large understated section headers',
  },
  {
    id: 'vivid',
    name: 'Vivid',
    description: 'Colorful two-column layout with accent headers and arrow bullets',
  },
  {
    id: 'asu-tech',
    name: 'ASu 极客单栏',
    description: '标准高密度技术单栏简历，精配公司条目灰色气泡与多层级项目列表',
  },
  {
    id: 'asu-01',
    name: '经典蓝线 (01)',
    description: '深蓝横线标题，单栏紧凑排版',
  },
  {
    id: 'asu-02',
    name: '蓝底色块条 (02)',
    description: '蓝底反白标题色块，单栏明朗结构',
  },
  {
    id: 'asu-03',
    name: '时间轴 (03)',
    description: '左侧经历时间轴连接线，科技感脉络',
  },
  {
    id: 'asu-04',
    name: '深蓝顶幅 (04)',
    description: '深蓝通栏顶幅背景，视觉冲击力强',
  },
  {
    id: 'asu-05',
    name: '灰调侧栏 (05)',
    description: '左侧浅灰背景功能侧栏，右侧主经历',
  },
  {
    id: 'asu-06',
    name: '纯黑时间轴双页 (06)',
    description: '沉稳黑灰时间轴双页设计，适合资深技术',
  },
  {
    id: 'asu-07',
    name: '右侧蓝轨 (07)',
    description: '右侧纵向蓝轨边线，版式独特鲜明',
  },
  {
    id: 'asu-08',
    name: '色块双栏双页 (08)',
    description: '双栏结构双页排版，信息密度充实',
  },
  {
    id: 'asu-09',
    name: '卡片分区双页 (09)',
    description: '模块轻微卡片边框包围，层级井然',
  },
  {
    id: 'asu-10',
    name: '丝带标签 (10)',
    description: '丝带切角标题标签，活泼有致',
  },
  {
    id: 'asu-11',
    name: '衬线分割头 (11)',
    description: '衬线优雅字体与双线分割头',
  },
  {
    id: 'asu-12',
    name: '居中作品集双页 (12)',
    description: '头部居中对齐，作品项目特化双页',
  },
  {
    id: 'asu-13',
    name: '纯黑紧凑侧栏 (13)',
    description: '深黑高对比紧凑侧栏，专业硬核',
  },
  {
    id: 'asu-14',
    name: '蓝线紧凑双栏双页 (14)',
    description: '蓝线主题紧凑双栏双页版式',
  },
  {
    id: 'asu-15',
    name: '色块现代序号 (15)',
    description: '模块标题带圆圈序号微标',
  },
  {
    id: 'asu-16',
    name: '超高密度双栏双页 (16)',
    description: '极端高密度双栏双页技术版式',
  },
  {
    id: 'asu-17',
    name: '纯黑学术风双页 (17)',
    description: '纯黑严谨学术风双页排版',
  },
  {
    id: 'asu-18',
    name: '蓝线现代紧凑双页 (18)',
    description: '现代极简蓝线双页排版',
  },
]

/**
 * Signature font presets for single-typeface templates.
 */
export const TEMPLATE_FONT_PRESETS: Partial<
  Record<TemplateType, { headerFont: HeaderFontFamily; bodyFont: BodyFontFamily }>
> = {
  latex: { headerFont: 'serif', bodyFont: 'serif' },
  clean: { headerFont: 'sans-serif', bodyFont: 'sans-serif' },
}

/**
 * Return settings with the given template applied, seeding the template's signature fonts.
 */
export function applyTemplatePreset(
  settings: TemplateSettings,
  template: TemplateType
): TemplateSettings {
  if (template === 'asu-tech') {
    return {
      ...settings,
      template,
      presetMode: 'default',
      showContactIcons: true,
      margins: { top: 7, bottom: 8, left: 10, right: 10 },
    }
  }
  if (template.startsWith('asu-')) {
    return {
      ...settings,
      template,
      presetMode: 'default',
      showContactIcons: true,
      margins:
        template === 'asu-12'
          ? { top: 7, bottom: 8, left: 10, right: 10 }
          : { top: 10, bottom: 10, left: 12, right: 12 },
    }
  }
  const preset = TEMPLATE_FONT_PRESETS[template]
  if (!preset) return { ...settings, template, presetMode: 'default' }
  if (settings.fontCustomized) {
    return { ...settings, template, presetMode: 'default' }
  }
  return {
    ...settings,
    template,
    presetMode: 'default',
    fontSize: { ...settings.fontSize, headerFont: preset.headerFont, bodyFont: preset.bodyFont },
  }
}
