/**
 * 数据适配层:我方 Workspace v2 ResumeData → BuilderResumeData(RM 模板消费的形状)。
 *
 * 富文本策略:v2 的描述字段是 TipTap HTML(<ul><li><p>…),模板以 bullets(行内 HTML)渲染,
 * 这里用 DOMParser 把块级结构拍平成 bullet 数组,行内 strong/em/u/a 原样保留(渲染时由 SafeHtml 白名单清洗)。
 */
import type {
  CustomSectionConfig,
  GlobalSettings,
  ResumeData,
  SectionStyleOverride,
} from '../Workspace/v2/types'
import { DEFAULT_MENU_SECTIONS } from '../Workspace/v2/types'
import type {
  BuilderResumeData,
  CustomSection,
  CustomSectionItem,
  Education,
  Experience,
  PersonalInfo,
  Project,
  SectionMeta,
  SectionType,
} from './types'
import {
  BODY_FONT_MAP,
  FONT_SIZE_MAP,
  HEADER_FONT_MAP,
  LINE_HEIGHT_MAP,
  PLAIN_BLACK_COLOR,
  normalizeCssColor,
  resolveEffectiveAccentColor,
  withSettingsDefaults,
  type AsuResolvedStyleContext,
  type TemplateSettings,
} from './settings'
import { escapeText, inlineNodeHtml } from './templates/sanitizeHtml'
import { getLogoUrl } from '../Workspace/v2/constants/companyLogos'
import { getSchoolLogoUrl } from '../Workspace/v2/constants/schoolLogos'

const DEFAULT_LOGO_SIZE = 20  // 与 globalSettings.companyLogoSize 默认一致

export interface StyledExperience extends Experience {
  companyNameFontSize?: number
}

export interface StyledEducation extends Education {
  schoolNameFontSize?: number
}

export interface StyledProject extends Project {
  projectNameFontSize?: number
  projectLinkFontSize?: number
}

export interface StyledCustomSectionItem extends CustomSectionItem {
  extraFields?: { id: string; label: string; value: string }[]
}

export interface StyledBuilderResumeData extends BuilderResumeData {
  workExperience?: StyledExperience[]
  fullTimeExperience?: StyledExperience[]
  internships?: StyledExperience[]
  education?: StyledEducation[]
  personalProjects?: StyledProject[]
  openSource?: StyledProject[]
  styleContext?: AsuResolvedStyleContext
  customSectionConfigs?: Record<string, CustomSectionConfig>
}

const SECTION_STYLE_ALIASES: Record<string, string[]> = {
  experience: ['experience', 'workExperience', 'internships'],
  internships: ['experience', 'workExperience', 'internships'],
  workExperience: ['workExperience', 'fullTimeExperience', 'experience'],
  fullTimeExperience: ['workExperience', 'fullTimeExperience'],
  projects: ['projects', 'personalProjects'],
  personalProjects: ['projects', 'personalProjects'],
  selfEvaluation: ['selfEvaluation', 'summary'],
  summary: ['selfEvaluation', 'summary'],
  openSource: ['openSource', 'opensource', 'open_source'],
  opensource: ['openSource', 'opensource', 'open_source'],
  open_source: ['openSource', 'opensource', 'open_source'],
}

function sanitizeFontSizePx(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined
  if (val < 8 || val > 36) return undefined
  return val
}

function parsePxNumber(pxStr?: string): number | undefined {
  if (!pxStr) return undefined
  const num = parseFloat(pxStr)
  return Number.isFinite(num) ? num : undefined
}

/**
 * 双向同步 GlobalSettings 顶层样式字段（如本地 skill 上传 JSON）与 builderSettings，
 * 让云端编辑面板与实时预览读取到一致的配色、字体与字号。
 */
export function syncGlobalSettingsWithBuilder(gs?: GlobalSettings): GlobalSettings {
  const settings: GlobalSettings = gs ? { ...gs } : {}
  const rawBuilder = settings.builderSettings
  const hasBuilder = Boolean(rawBuilder && typeof rawBuilder === 'object')
  const builder = withSettingsDefaults(rawBuilder)
  let builderMutated = false

  const topTheme = normalizeCssColor(settings.themeColor)
  if (topTheme && !builder.customAccentColor) {
    builder.customAccentColor = topTheme
    builder.accentCustomized = true
    if (topTheme === PLAIN_BLACK_COLOR) {
      builder.accentColor = 'black'
    }
    builderMutated = true
  } else if (!topTheme) {
    const builderAccent = resolveEffectiveAccentColor(builder)
    if (builderAccent) {
      settings.themeColor = builderAccent
    }
  }

  if (settings.fontFamily && !builder.customFontFamily) {
    builder.customFontFamily = settings.fontFamily
    builder.fontCustomized = true
    builderMutated = true
  } else if (!settings.fontFamily && builder.customFontFamily) {
    settings.fontFamily = builder.customFontFamily
  }

  const explicitTopPx =
    typeof settings.baseFontSize === 'number' &&
    Number.isFinite(settings.baseFontSize) &&
    settings.baseFontSize !== 16
      ? settings.baseFontSize
      : undefined
  if (explicitTopPx && !builder.customBaseFontSizePx) {
    builder.customBaseFontSizePx = explicitTopPx
    builderMutated = true
  }

  if (builderMutated || hasBuilder) {
    settings.builderSettings = builder as unknown as Record<string, unknown>
  }
  return settings
}

export function buildStyleContextFromGlobalSettings(
  globalSettings?: GlobalSettings,
): AsuResolvedStyleContext | undefined {
  if (!globalSettings && typeof globalSettings !== 'object') return undefined
  const gs = globalSettings || {}
  const rawBuilder =
    gs.builderSettings && typeof gs.builderSettings === 'object'
      ? (gs.builderSettings as Partial<TemplateSettings>)
      : undefined
  const mergedBuilder = rawBuilder ? withSettingsDefaults(rawBuilder) : undefined

  const themeColor =
    normalizeCssColor(rawBuilder?.customAccentColor) ||
    normalizeCssColor(gs.themeColor) ||
    resolveEffectiveAccentColor(mergedBuilder)

  const textColor = normalizeCssColor(rawBuilder?.customTextColor)

  const customFontFamily =
    (typeof rawBuilder?.customFontFamily === 'string' && rawBuilder.customFontFamily.trim()) ||
    (typeof gs.fontFamily === 'string' && gs.fontFamily.trim()) ||
    undefined

  const bodyFont =
    customFontFamily ||
    (mergedBuilder?.fontCustomized ? BODY_FONT_MAP[mergedBuilder.fontSize.bodyFont] : undefined)
  const headerFont =
    customFontFamily ||
    (mergedBuilder?.fontCustomized ? HEADER_FONT_MAP[mergedBuilder.fontSize.headerFont] : undefined)

  let fontSizePt: number | undefined
  let baseFontSizePx: number | undefined
  if (typeof rawBuilder?.customBaseFontSizePx === 'number' && Number.isFinite(rawBuilder.customBaseFontSizePx)) {
    baseFontSizePx = rawBuilder.customBaseFontSizePx
  } else if (mergedBuilder && mergedBuilder.fontSize.base !== 3) {
    baseFontSizePx = parsePxNumber(FONT_SIZE_MAP[mergedBuilder.fontSize.base])
  } else if (typeof gs.fontSize === 'number' && Number.isFinite(gs.fontSize)) {
    if (gs.fontSize >= 7 && gs.fontSize <= 13) {
      fontSizePt = gs.fontSize
    } else if (gs.fontSize > 13 && gs.fontSize <= 24) {
      baseFontSizePx = gs.fontSize
    }
  } else if (typeof gs.baseFontSize === 'number' && Number.isFinite(gs.baseFontSize) && gs.baseFontSize !== 16) {
    baseFontSizePx = gs.baseFontSize
  }

  let lineHeight: number | undefined
  if (typeof rawBuilder?.customLineHeight === 'number' && Number.isFinite(rawBuilder.customLineHeight)) {
    lineHeight = rawBuilder.customLineHeight
  } else if (mergedBuilder && mergedBuilder.spacing.lineHeight !== 3) {
    lineHeight = LINE_HEIGHT_MAP[mergedBuilder.spacing.lineHeight]
  } else if (typeof gs.lineHeight === 'number' && Number.isFinite(gs.lineHeight) && gs.lineHeight !== 1.5) {
    lineHeight = gs.lineHeight
  }

  const sectionSpacingPx =
    typeof gs.sectionSpacing === 'number' && Number.isFinite(gs.sectionSpacing) && gs.sectionSpacing !== 20
      ? gs.sectionSpacing
      : undefined

  const ctx: AsuResolvedStyleContext = {
    ...(themeColor ? { themeColor } : {}),
    ...(textColor ? { textColor } : {}),
    ...(customFontFamily ? { fontFamily: customFontFamily } : {}),
    ...(headerFont ? { headerFont } : {}),
    ...(bodyFont ? { bodyFont } : {}),
    ...(baseFontSizePx !== undefined ? { baseFontSizePx } : {}),
    ...(fontSizePt !== undefined ? { fontSizePt } : {}),
    ...(lineHeight !== undefined ? { lineHeight } : {}),
    ...(sectionSpacingPx !== undefined ? { sectionSpacingPx } : {}),
    ...(sanitizeFontSizePx(gs.companyNameFontSize) ? { companyNameFontSize: sanitizeFontSizePx(gs.companyNameFontSize) } : {}),
    ...(sanitizeFontSizePx(gs.schoolNameFontSize) ? { schoolNameFontSize: sanitizeFontSizePx(gs.schoolNameFontSize) } : {}),
    ...(sanitizeFontSizePx(gs.projectNameFontSize) ? { projectNameFontSize: sanitizeFontSizePx(gs.projectNameFontSize) } : {}),
    ...(sanitizeFontSizePx(gs.projectLinkFontSize) ? { projectLinkFontSize: sanitizeFontSizePx(gs.projectLinkFontSize) } : {}),
    ...(gs.sectionStyles && typeof gs.sectionStyles === 'object' ? { sectionStyles: gs.sectionStyles } : {}),
    ...(mergedBuilder?.presetMode ? { presetMode: mergedBuilder.presetMode } : {}),
  }

  return Object.keys(ctx).length > 0 ? ctx : undefined
}

export function getBuilderStyleContext(data: BuilderResumeData): AsuResolvedStyleContext | undefined {
  return (data as StyledBuilderResumeData).styleContext
}

export function getCustomSectionConfig(
  data: BuilderResumeData,
  sectionKey: string,
): CustomSectionConfig | undefined {
  return (data as StyledBuilderResumeData).customSectionConfigs?.[sectionKey]
}

export function lookupSectionStyle(
  sectionStyles: Record<string, SectionStyleOverride> | undefined,
  sectionId: string,
  secKey?: string,
): SectionStyleOverride | undefined {
  if (!sectionStyles) return undefined
  if (sectionStyles[sectionId]) return sectionStyles[sectionId]
  if (secKey && sectionStyles[secKey]) return sectionStyles[secKey]
  const candidates = [
    ...(SECTION_STYLE_ALIASES[sectionId] || []),
    ...(secKey ? SECTION_STYLE_ALIASES[secKey] || [] : []),
  ]
  for (const candidate of candidates) {
    if (sectionStyles[candidate]) return sectionStyles[candidate]
  }
  return undefined
}

function collectListItem(liEl: Element, depth: number, out: string[]): void {
  const indent = '  '.repeat(depth)
  const inlineParts: string[] = []
  for (const node of Array.from(liEl.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = (node as Element).tagName
      if (tag === 'UL' || tag === 'OL') continue
    }
    inlineParts.push(inlineNodeHtml(node))
  }
  const text = inlineParts.join('').trim()
  if (text) {
    out.push(`${indent}${text}`)
  }
  for (const child of Array.from(liEl.children)) {
    if (child.tagName === 'UL' || child.tagName === 'OL') {
      collectNestedListBullets(child, depth + 1, out)
    }
  }
}

function collectNestedListBullets(listEl: Element, depth: number, out: string[]): void {
  for (const child of Array.from(listEl.children)) {
    if (child.tagName === 'LI') {
      collectListItem(child, depth, out)
    }
  }
}

/**
 * TipTap HTML → bullet 数组。
 * 递归提取嵌套 <ul>/<ol>/<li>（按缩进深度保留 `'  '` 前缀），避免外层 <li> 吞并内层列表导致重复；
 * 无列表时按块级 <p> 分段，再退化为整体一条。
 */
export function htmlToBullets(html: string | undefined | null): string[] {
  if (!html || !html.trim()) return []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const bullets: string[] = []
  const topChildren = Array.from(doc.body.children)
  if (topChildren.length === 0) {
    const raw = Array.from(doc.body.childNodes).map(inlineNodeHtml).join('').trim()
    return raw ? [raw] : []
  }
  for (const child of topChildren) {
    if (child.tagName === 'UL' || child.tagName === 'OL') {
      collectNestedListBullets(child, 0, bullets)
    } else if (child.tagName === 'LI') {
      collectListItem(child, 0, bullets)
    } else {
      const nestedLists = Array.from(child.children).filter(
        (el) => el.tagName === 'UL' || el.tagName === 'OL',
      )
      if (nestedLists.length > 0) {
        const inlineText = Array.from(child.childNodes)
          .filter((n) => !(n.nodeType === Node.ELEMENT_NODE && ['UL', 'OL'].includes((n as Element).tagName)))
          .map(inlineNodeHtml)
          .join('')
          .trim()
        if (inlineText) bullets.push(inlineText)
        for (const nl of nestedLists) {
          collectNestedListBullets(nl, 1, bullets)
        }
      } else {
        const text = inlineNodeHtml(child).trim()
        if (text) bullets.push(text)
      }
    }
  }
  return bullets
}

/** 我方 menuSections id → Builder section 定义 */
const SECTION_KEY_MAP: Record<string, { key: string; sectionType: SectionType }> = {
  basic: { key: 'personalInfo', sectionType: 'personalInfo' },
  education: { key: 'education', sectionType: 'itemList' },
  workExperience: { key: 'fullTimeExperience', sectionType: 'itemList' },
  experience: { key: 'workExperience', sectionType: 'itemList' },
  projects: { key: 'personalProjects', sectionType: 'itemList' },
  openSource: { key: 'openSource', sectionType: 'itemList' },
  skills: { key: 'skills', sectionType: 'stringList' },
  awards: { key: 'awards', sectionType: 'stringList' },
  selfEvaluation: { key: 'summary', sectionType: 'text' },
}

function toPersonalInfo(data: ResumeData): PersonalInfo {
  const { basic } = data
  const blog = basic.blog?.trim()
  const isGithub = Boolean(blog && /github\.com/i.test(blog))
  return {
    name: basic.name || undefined,
    title: basic.title || undefined,
    email: basic.email || undefined,
    phone: basic.phone || undefined,
    location: basic.location || undefined,
    github: isGithub ? blog : undefined,
    website: !isGithub && blog ? blog : undefined,
    photo: basic.photo || undefined,
  }
}

function mapExperienceItems(
  items: ResumeData['experience'] | undefined,
  globalLogoSize: number,
  idOffset = 0,
  globalCompanyFontSize?: number,
): StyledExperience[] {
  const fallbackFontSize = sanitizeFontSizePx(globalCompanyFontSize)
  return (items || [])
    .filter((item) => item.visible !== false)
    .map((item) => ({
      item,
      description: htmlToBullets(item.details),
    }))
    .filter(({ item, description }) =>
      Boolean(item.company?.trim() || item.position?.trim() || description.length > 0)
    )
    .map(({ item, description }, index) => {
      const companyNameFontSize = sanitizeFontSizePx(item.companyNameFontSize) ?? fallbackFontSize
      return {
        id: idOffset + index,
        company: item.company || undefined,
        title: item.position || undefined,
        years: item.date || undefined,
        description,
        // Logo key → COS URL（未设 / 未加载则 undefined，模板条件渲染不出图，不报错）
        companyLogoUrl: item.companyLogo ? getLogoUrl(item.companyLogo) || undefined : undefined,
        companyLogoSize: item.companyLogoSize ?? globalLogoSize,
        ...(companyNameFontSize !== undefined ? { companyNameFontSize } : {}),
      }
    })
}

function toFullTimeExperience(data: ResumeData): StyledExperience[] {
  const globalLogoSize = data.globalSettings?.companyLogoSize ?? DEFAULT_LOGO_SIZE
  return mapExperienceItems(
    data.workExperience,
    globalLogoSize,
    0,
    data.globalSettings?.companyNameFontSize,
  )
}

function toInternships(data: ResumeData): StyledExperience[] {
  const globalLogoSize = data.globalSettings?.companyLogoSize ?? DEFAULT_LOGO_SIZE
  const fullTimeCount = (data.workExperience || []).length
  return mapExperienceItems(
    data.experience,
    globalLogoSize,
    fullTimeCount,
    data.globalSettings?.companyNameFontSize,
  )
}

function toWorkExperience(data: ResumeData): StyledExperience[] {
  return [...toFullTimeExperience(data), ...toInternships(data)]
}

function toEducation(data: ResumeData): StyledEducation[] {
  const globalLogoSize = data.globalSettings?.companyLogoSize ?? DEFAULT_LOGO_SIZE
  const fallbackSchoolFontSize = sanitizeFontSizePx(data.globalSettings?.schoolNameFontSize)
  return data.education
    .filter((item) => item.visible !== false)
    .map((item, index): StyledEducation | null => {
      const degreeLine = [item.degree, item.major].filter(Boolean).join(' · ')
      const withGpa = item.gpa ? `${degreeLine} · GPA ${item.gpa}` : degreeLine
      const years = [item.startDate, item.endDate].filter(Boolean).join(' - ')
      const institution = item.school?.trim() || undefined
      const degree = withGpa?.trim() || undefined
      const description = htmlToBullets(item.description)
      if (!institution && !degree && description.length === 0) {
        return null
      }
      const schoolNameFontSize = sanitizeFontSizePx(item.schoolNameFontSize) ?? fallbackSchoolFontSize
      return {
        id: index,
        institution,
        degree,
        years: years || undefined,
        description,
        // Logo key → COS URL（未设 / 未加载则 undefined）
        schoolLogoUrl: item.schoolLogo ? getSchoolLogoUrl(item.schoolLogo) || undefined : undefined,
        schoolLogoSize: item.schoolLogoSize ?? globalLogoSize,
        ...(schoolNameFontSize !== undefined ? { schoolNameFontSize } : {}),
      }
    })
    .filter((edu): edu is StyledEducation => edu !== null)
}

function toProjects(data: ResumeData): StyledProject[] {
  const fallbackNameSize = sanitizeFontSizePx(data.globalSettings?.projectNameFontSize)
  const fallbackLinkSize = sanitizeFontSizePx(data.globalSettings?.projectLinkFontSize)
  return data.projects
    .filter((item) => item.visible !== false)
    .map((item, index) => {
      const projectNameFontSize = sanitizeFontSizePx(item.projectNameFontSize) ?? fallbackNameSize
      const projectLinkFontSize = sanitizeFontSizePx(item.projectLinkFontSize) ?? fallbackLinkSize
      return {
        id: index,
        name: item.name || undefined,
        role: item.role || undefined,
        years: item.date || undefined,
        website: item.link || undefined,
        description: htmlToBullets(item.description),
        ...(projectNameFontSize !== undefined ? { projectNameFontSize } : {}),
        ...(projectLinkFontSize !== undefined ? { projectLinkFontSize } : {}),
      }
    })
}

function toOpenSource(data: ResumeData): StyledProject[] {
  const fallbackNameSize = sanitizeFontSizePx(data.globalSettings?.projectNameFontSize)
  const fallbackLinkSize = sanitizeFontSizePx(data.globalSettings?.projectLinkFontSize)
  return data.openSource
    .filter((item) => item.visible !== false)
    .map((item, index) => {
      const projectNameFontSize = sanitizeFontSizePx(item.projectNameFontSize) ?? fallbackNameSize
      const projectLinkFontSize = sanitizeFontSizePx(item.repoUrlFontSize) ?? fallbackLinkSize
      return {
        id: index,
        name: item.name || undefined,
        role: item.role || undefined,
        years: item.date || undefined,
        github: item.repo || undefined,
        description: htmlToBullets(item.description),
        ...(projectNameFontSize !== undefined ? { projectNameFontSize } : {}),
        ...(projectLinkFontSize !== undefined ? { projectLinkFontSize } : {}),
      }
    })
}

function toAwards(data: ResumeData): string[] {
  return data.awards
    .filter((item) => item.visible !== false)
    .map((item) => {
      const head = [
        item.title ? `<strong>${escapeText(item.title)}</strong>` : '',
        item.issuer ? escapeText(item.issuer) : '',
        item.date ? escapeText(item.date) : '',
      ]
        .filter(Boolean)
        .join(' · ')
      const tail = item.description?.trim() ? `:${escapeText(item.description.trim())}` : ''
      return `${head}${tail}`
    })
    .filter(Boolean)
}

function toCustomSections(data: ResumeData): Record<string, CustomSection> {
  const result: Record<string, CustomSection> = {}
  const configs = data.globalSettings?.customSectionConfigs
  for (const [key, items] of Object.entries(data.customData || {})) {
    if (!Array.isArray(items) || items.length === 0) continue
    const visibleItems = items.filter((item) => item.visible !== false)
    if (visibleItems.length === 0) continue
    const layout = configs?.[key]?.layout
    const mappedItems: StyledCustomSectionItem[] = visibleItems.map((item, index) => ({
      id: index,
      title: item.title || undefined,
      subtitle: item.subtitle || undefined,
      years: item.dateRange || undefined,
      description: htmlToBullets(item.description),
      ...(Array.isArray(item.extraFields) && item.extraFields.length > 0
        ? { extraFields: item.extraFields }
        : {}),
    }))
    const plainText =
      layout === 'text'
        ? mappedItems
            .flatMap((it) => it.description || [])
            .map((b) => b.replace(/<[^>]+>/g, '').trim())
            .filter(Boolean)
            .join('\n')
        : undefined
    result[key] = {
      sectionType: layout === 'text' ? 'text' : 'itemList',
      items: mappedItems,
      ...(plainText ? { text: plainText } : {}),
    }
  }
  return result
}

function toSectionMeta(data: ResumeData): SectionMeta[] | undefined {
  if (!Array.isArray(data.menuSections) || data.menuSections.length === 0) return undefined
  const configs = data.globalSettings?.customSectionConfigs
  return data.menuSections.map((section) => {
    const mapped = SECTION_KEY_MAP[section.id]
    if (mapped) {
      return {
        id: section.id,
        key: mapped.key,
        displayName: section.title,
        sectionType: mapped.sectionType,
        isDefault: true,
        isVisible: section.enabled,
        order: section.order,
      }
    }
    const layout = configs?.[section.id]?.layout
    // 自定义模块(如 custom_research 竞赛科研)
    return {
      id: section.id,
      key: section.id,
      displayName: section.title,
      sectionType: (layout === 'text' ? 'text' : 'itemList') as SectionType,
      isDefault: false,
      isVisible: section.enabled,
      order: section.order,
    }
  })
}

/** 我方 v2 ResumeData → Builder 数据 */
export function toBuilderResumeData(data: ResumeData): StyledBuilderResumeData {
  const styleContext = buildStyleContextFromGlobalSettings(data.globalSettings)
  const customSectionConfigs = data.globalSettings?.customSectionConfigs
  return {
    personalInfo: toPersonalInfo(data),
    summary: htmlToBullets(data.selfEvaluation),
    workExperience: toWorkExperience(data),
    fullTimeExperience: toFullTimeExperience(data),
    internships: toInternships(data),
    education: toEducation(data),
    personalProjects: toProjects(data),
    openSource: toOpenSource(data),
    skills: htmlToBullets(data.skillContent),
    awards: toAwards(data),
    customSections: toCustomSections(data),
    sectionMeta: toSectionMeta(data),
    ...(styleContext ? { styleContext } : {}),
    ...(customSectionConfigs && typeof customSectionConfigs === 'object'
      ? { customSectionConfigs }
      : {}),
  }
}

/**
 * 存储边界的字段级默认合并:未知字段原样保留(templateType/alias/照片等,写回不丢),
 * 缺失字段补默认,menuSections 缺失时种默认模块(编辑区依赖)。
 */
export function normalizeResumeData(raw: unknown): ResumeData {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<ResumeData> &
    Record<string, unknown>
  return {
    ...data,
    id: data.id || '',
    title: data.title || '',
    createdAt: data.createdAt || '',
    updatedAt: data.updatedAt || '',
    templateId: data.templateId ?? null,
    basic: {
      name: '',
      title: '',
      email: '',
      phone: '',
      location: '',
      ...(data.basic || {}),
    },
    education: Array.isArray(data.education) ? data.education : [],
    workExperience: Array.isArray(data.workExperience) ? data.workExperience : [],
    experience: Array.isArray(data.experience) ? data.experience : [],
    projects: Array.isArray(data.projects) ? data.projects : [],
    openSource: Array.isArray(data.openSource) ? data.openSource : [],
    awards: Array.isArray(data.awards) ? data.awards : [],
    customData: data.customData && typeof data.customData === 'object' ? data.customData : {},
    selfEvaluation: typeof data.selfEvaluation === 'string' ? data.selfEvaluation : '',
    skillContent: typeof data.skillContent === 'string' ? data.skillContent : '',
    activeSection: data.activeSection || 'basic',
    draggingProjectId: null,
    menuSections:
      Array.isArray(data.menuSections) && data.menuSections.length > 0
        ? data.menuSections
        : DEFAULT_MENU_SECTIONS.map((section) => ({ ...section })),
    globalSettings: syncGlobalSettingsWithBuilder(data.globalSettings),
  }
}

/** 无简历可载入时的示例数据(v2 形状,可在编辑区体验编辑;不落任何存储) */
export function buildSampleResumeData(): ResumeData {
  return normalizeResumeData({
    basic: {
      name: '王小明',
      title: '后端开发工程师',
      email: 'xiaoming@example.com',
      phone: '138 0000 0000',
      location: '',
      blog: 'github.com/xiaoming',
    },
    education: [
      {
        id: 'sample-edu-1',
        school: '示例大学',
        degree: '本科',
        major: '计算机科学与技术',
        startDate: '2021.09',
        endDate: '2025.06',
        description: '<ul><li><p>主修课程:数据结构、操作系统、计算机网络、数据库系统</p></li></ul>',
      },
    ],
    experience: [
      {
        id: 'sample-exp-1',
        company: '示例科技',
        position: '后端开发实习生',
        date: '2024.06 - 2024.09',
        details:
          '<ul><li><p>参与订单服务拆分,接口 P99 延迟从 <strong>320ms 降至 90ms</strong></p></li><li><p>搭建灰度发布流程,线上事故率下降 60%</p></li></ul>',
      },
    ],
    projects: [
      {
        id: 'sample-proj-1',
        name: '短链服务',
        role: '独立开发',
        date: '2024.03 - 2024.05',
        link: 'github.com/xiaoming/shortlink',
        visible: true,
        description: '<ul><li><p>基于一致性哈希的分布式短链生成,支持 1w QPS</p></li></ul>',
      },
    ],
    skillContent:
      '<ul><li><p>熟悉 Java 并发编程与 JVM 调优</p></li><li><p>熟悉 MySQL 索引与事务,了解分库分表</p></li></ul>',
    awards: [{ id: 'sample-award-1', title: '国家奖学金', date: '2023' }],
  })
}
