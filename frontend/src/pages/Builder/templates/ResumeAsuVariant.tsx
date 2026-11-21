/**
 * ASu 18 套变体原子模板实现
 * 规范实现：Issue #45, #72（对齐 Hisn00w/ASu-skills 01..18-大厂极简简历模板.html 与 frame/base.css）
 */
import React from 'react'
import { Mail, Phone, MapPin, Github, Globe } from 'lucide-react'
import type { BuilderResumeData, CustomSectionItem, SectionMeta } from '../types'
import { getSortedSections, formatDateRange } from '../types'
import type { SectionStyleOverride } from '../../Workspace/v2/types'
import {
  getBuilderStyleContext,
  getCustomSectionConfig,
  lookupSectionStyle,
  type StyledCustomSectionItem,
  type StyledEducation,
  type StyledExperience,
  type StyledProject,
} from '../adapter'
import { buildAsuContainerCssVars, resolveSectionStyleVars, type AsuVariantId } from '../settings'
import { SafeHtml, InlineBold } from './SafeHtml'
import { TemplateLogo } from './TemplateLogo'
import styles from './styles/asuVariants.module.css'

interface VariantConfig {
  layout: 'single-column' | 'sidebar' | 'two-column'
  classNames: string[]
  hasTimeline?: boolean
  hasTopBanner?: boolean
  showEnglish?: boolean
  hasModernIndex?: boolean
  isTwoPage?: boolean
}

export const ASU_VARIANTS_CONFIG: Record<AsuVariantId, VariantConfig> = {
  'asu-01': { layout: 'single-column', classNames: [styles.variantBlueLine] },
  'asu-02': { layout: 'single-column', classNames: [styles.variantBand] },
  'asu-03': { layout: 'single-column', classNames: [styles.variantEnglish, styles.wideHeader, styles.variantTimeline], hasTimeline: true, showEnglish: true },
  'asu-04': { layout: 'single-column', classNames: [styles.variantTopBanner], hasTopBanner: true },
  'asu-05': { layout: 'sidebar', classNames: [styles.variantGray, styles.variantSidebar] },
  'asu-06': { layout: 'single-column', classNames: [styles.variantBlack, styles.variantTimeline, styles.variantTwoPage], hasTimeline: true, isTwoPage: true },
  'asu-07': { layout: 'single-column', classNames: [styles.variantRightRail] },
  'asu-08': { layout: 'two-column', classNames: [styles.variantBand, styles.variantTwoPage], isTwoPage: true },
  'asu-09': { layout: 'single-column', classNames: [styles.variantBlack, styles.variantCards, styles.variantTwoPage], isTwoPage: true },
  'asu-10': { layout: 'single-column', classNames: [styles.variantRibbon], showEnglish: true },
  'asu-11': { layout: 'single-column', classNames: [styles.variantGray, styles.variantSerif, styles.variantSplit] },
  'asu-12': { layout: 'single-column', classNames: [styles.variantCentered, styles.variantCompact, styles.variantTwoPage], showEnglish: true, isTwoPage: true },
  'asu-13': { layout: 'sidebar', classNames: [styles.variantBlack, styles.variantCompact, styles.variantSidebar] },
  'asu-14': { layout: 'two-column', classNames: [styles.variantBlueLine, styles.variantCompact, styles.variantTwoPage], isTwoPage: true },
  'asu-15': { layout: 'single-column', classNames: [styles.variantBand, styles.variantModern], hasModernIndex: true },
  'asu-16': { layout: 'two-column', classNames: [styles.variantDense, styles.variantTwoPage], isTwoPage: true },
  'asu-17': { layout: 'single-column', classNames: [styles.variantBlack, styles.variantCompact, styles.variantTwoPage, styles.variantAcademic, styles.variantSerif], showEnglish: true, isTwoPage: true },
  'asu-18': { layout: 'single-column', classNames: [styles.variantBlueLine, styles.variantCompact, styles.variantTwoPage, styles.variantModern], hasModernIndex: true, isTwoPage: true },
}

const SECTION_EN_MAP: Record<string, string> = {
  education: 'Education',
  workExperience: 'Experience',
  personalProjects: 'Projects',
  openSource: 'Open Source',
  skills: 'Skills',
  awards: 'Honors & Awards',
  summary: 'Summary',
}

const SHORT_ROLE_MAX_LEN = 24
const SENTENCE_PUNCT_RE = /[。！？；;\n]/

function isShortRole(role?: string): boolean {
  if (!role || typeof role !== 'string') return false
  const trimmed = role.trim()
  return trimmed.length > 0 && trimmed.length <= SHORT_ROLE_MAX_LEN && !SENTENCE_PUNCT_RE.test(trimmed)
}

function normalizeSectionTitle(displayName?: string, fallback?: string): string {
  const raw = (displayName || fallback || '').trim()
  if (!raw) return fallback || ''
  return raw.split(' / ')[0].trim() || raw
}

interface ResumeAsuVariantProps {
  data: BuilderResumeData
  variantId: AsuVariantId
  showContactIcons?: boolean
}

export const ResumeAsuVariant: React.FC<ResumeAsuVariantProps> = ({
  data,
  variantId,
  showContactIcons = true,
}) => {
  const {
    personalInfo,
    summary,
    workExperience,
    fullTimeExperience,
    internships,
    education,
    personalProjects,
    openSource,
    skills,
    awards,
    customSections,
  } = data
  const internshipItems = internships !== undefined ? internships : workExperience
  const config = ASU_VARIANTS_CONFIG[variantId] || ASU_VARIANTS_CONFIG['asu-01']
  const sortedSections = getSortedSections(data)
  const styleContext = getBuilderStyleContext(data)
  const containerStyle = buildAsuContainerCssVars(styleContext)

  const getSectionStyleClass = (override?: SectionStyleOverride) => {
    switch (override?.style) {
      case 'card':
        return styles.sectionStyleCard
      case 'minimal':
        return styles.sectionStyleMinimal
      case 'compact':
        return styles.sectionStyleCompact
      case 'timeline':
        return styles.sectionStyleTimeline
      default:
        return ''
    }
  }

  const getSectionProps = (sec: SectionMeta, override?: SectionStyleOverride) => {
    const modClass = getSectionStyleClass(override)
    return {
      className: modClass ? `${styles.sectionBlock} ${modClass}` : styles.sectionBlock,
      style: resolveSectionStyleVars(override),
      'data-section-id': sec.id,
      ...(override?.style ? { 'data-section-style': override.style } : {}),
    }
  }

  const renderSectionTitle = (title: string, secKey: string, idx: number) => {
    const numPrefix = config.hasModernIndex ? (
      <span className={styles.sectionNum}>{String(idx + 1).padStart(2, '0')}</span>
    ) : null
    const enLabel = config.showEnglish ? SECTION_EN_MAP[secKey] : undefined
    return (
      <h2 className={styles.sectionTitle}>
        <span className={styles.sectionMain}>
          {numPrefix}
          <span>{title}</span>
        </span>
        {enLabel && <span className={styles.sectionEn}>{enLabel}</span>}
      </h2>
    )
  }

  const renderBullets = (items?: string[]) => {
    if (!items || items.length === 0) return null
    const valid = items.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
    if (valid.length === 0) return null
    return (
      <ul className={styles.bulletList}>
        {valid.map((bullet, idx) => {
          const isNested = bullet.startsWith('  ') || bullet.startsWith('\t') || bullet.trimStart().startsWith('○')
          const cleanText = bullet.replace(/^[\s\t]*[○▪]\s*/, '').trim()
          if (!cleanText) return null
          return (
            <li key={idx} className={isNested ? `${styles.bulletItem} ${styles.nested}` : styles.bulletItem}>
              <SafeHtml html={cleanText} />
            </li>
          )
        })}
      </ul>
    )
  }

  const renderWorkExperience = (
    sec: SectionMeta,
    items?: StyledExperience[],
    title = '实习经历',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        {renderSectionTitle(title, 'workExperience', idx)}
        <div className={config.hasTimeline ? styles.timelineContainer : styles.sectionEntries}>
          {items.map((exp) => {
            const dateStr = formatDateRange(exp.years)
            const nameFontSize =
              exp.companyNameFontSize ??
              override?.itemTitleFontSize ??
              styleContext?.companyNameFontSize
            return (
              <div key={exp.id} data-no-break="true" className={styles.entryItem}>
                <div className={dateStr ? styles.entryHead : `${styles.entryHead} ${styles.entryHeadNoDate}`}>
                  {dateStr && <span className={styles.entryDate}>{dateStr}</span>}
                  <span className={styles.entryOrg}>
                    {exp.companyLogoUrl && (
                      <TemplateLogo
                        src={exp.companyLogoUrl}
                        alt={exp.company || 'Company'}
                        size={exp.companyLogoSize || 20}
                      />
                    )}
                    <span
                      data-item-title="company"
                      style={nameFontSize ? { fontSize: `${nameFontSize}px` } : undefined}
                    >
                      <InlineBold text={exp.company || ''} />
                    </span>
                  </span>
                  {exp.title && <span className={styles.entryRole}>{exp.title}</span>}
                </div>
                {renderBullets(exp.description)}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderEducation = (
    sec: SectionMeta,
    items?: StyledEducation[],
    title = '教育背景',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        {renderSectionTitle(title, 'education', idx)}
        <div className={styles.sectionEntries}>
          {items.map((edu) => {
            const dateStr = formatDateRange(edu.years)
            const schoolFontSize =
              edu.schoolNameFontSize ??
              override?.itemTitleFontSize ??
              styleContext?.schoolNameFontSize
            return (
              <div key={edu.id} data-no-break="true" className={styles.entryItem}>
                <div className={dateStr ? styles.entryHead : `${styles.entryHead} ${styles.entryHeadNoDate}`}>
                  {dateStr && <span className={styles.entryDate}>{dateStr}</span>}
                  <span className={styles.entryOrg}>
                    {edu.schoolLogoUrl && (
                      <TemplateLogo
                        src={edu.schoolLogoUrl}
                        alt={edu.institution || 'School'}
                        size={edu.schoolLogoSize || 20}
                      />
                    )}
                    <span
                      data-item-title="school"
                      style={schoolFontSize ? { fontSize: `${schoolFontSize}px` } : undefined}
                    >
                      <InlineBold text={edu.institution || ''} />
                    </span>
                  </span>
                  {edu.degree && <span className={styles.entryRole}>{edu.degree}</span>}
                </div>
                {renderBullets(edu.description)}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderProjects = (
    sec: SectionMeta,
    items?: StyledProject[],
    title = '项目经历',
    secKey = 'personalProjects',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        {renderSectionTitle(title, secKey, idx)}
        <div className={config.hasTimeline ? styles.timelineContainer : styles.sectionEntries}>
          {items.map((proj) => {
            const roleText = proj.role?.trim() || ''
            const shortRoleText = isShortRole(roleText) ? roleText : ''
            const longRoleText = roleText && !shortRoleText ? roleText : ''
            const dateStr = formatDateRange(proj.years)
            const nameFontSize =
              proj.projectNameFontSize ??
              override?.itemTitleFontSize ??
              styleContext?.projectNameFontSize
            const linkFontSize =
              proj.projectLinkFontSize ?? styleContext?.projectLinkFontSize

            return (
              <div key={proj.id} data-no-break="true" className={styles.entryItem}>
                <div className={dateStr ? styles.entryHead : `${styles.entryHead} ${styles.entryHeadNoDate}`}>
                  {dateStr && <span className={styles.entryDate}>{dateStr}</span>}
                  <span className={styles.entryOrg}>
                    <span
                      data-item-title="project"
                      style={nameFontSize ? { fontSize: `${nameFontSize}px` } : undefined}
                    >
                      {proj.name}
                    </span>
                    {(proj.github || proj.website) && (
                      <a
                        href={(proj.github || proj.website)!.startsWith('http') ? (proj.github || proj.website)! : `https://${proj.github || proj.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="opacity-80 hover:opacity-100"
                        data-item-link="project"
                        style={{
                          color: 'var(--section-accent, var(--blue))',
                          ...(linkFontSize ? { fontSize: `${linkFontSize}px` } : {}),
                        }}
                      >
                        <Github size={linkFontSize ? Math.max(10, Math.round(linkFontSize)) : 12} />
                      </a>
                    )}
                  </span>
                  {shortRoleText && <span className={styles.entryRole}>{shortRoleText}</span>}
                </div>
                {longRoleText && <div className={styles.entryOverview}>{longRoleText}</div>}
                {renderBullets(proj.description)}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderSkills = (
    sec: SectionMeta,
    items?: string[],
    title = '专业技能',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        {renderSectionTitle(title, 'skills', idx)}
        {renderBullets(items)}
      </div>
    )
  }

  const renderAwards = (
    sec: SectionMeta,
    items?: string[],
    title = '荣誉奖项',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        {renderSectionTitle(title, 'awards', idx)}
        {renderBullets(items)}
      </div>
    )
  }

  const renderSummary = (
    sec: SectionMeta,
    items?: string[],
    title = '自我评价',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    const valid = (items || []).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    if (valid.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        {renderSectionTitle(title, 'summary', idx)}
        {valid.length === 1 ? (
          <p className={styles.sectionCopy}>
            <SafeHtml html={valid[0].trim()} />
          </p>
        ) : (
          renderBullets(valid)
        )}
      </div>
    )
  }

  const renderCustomSection = (
    sec: SectionMeta,
    items?: CustomSectionItem[],
    title = '其他经历',
    secKey = 'custom',
    idx = 0,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    const customConfig = getCustomSectionConfig(data, sec.key) || getCustomSectionConfig(data, sec.id)
    const layout = customConfig?.layout || 'structured'
    const styledItems = items as StyledCustomSectionItem[]

    return (
      <div {...getSectionProps(sec, override)} data-custom-layout={layout}>
        {renderSectionTitle(title, secKey, idx)}
        <div className={styles.sectionEntries}>
          {layout === 'keyValue' ? (
            <div className={styles.keyValueGrid}>
              {styledItems.map((item) => (
                <div key={item.id} data-no-break="true" className={styles.entryItem}>
                  {(item.title || item.subtitle || item.years) && (
                    <div className={styles.keyValueRow}>
                      {item.title && <span className={styles.keyValueLabel}>{item.title}：</span>}
                      <span className={styles.keyValueValue}>
                        {item.subtitle || ''}
                        {item.years ? ` (${formatDateRange(item.years)})` : ''}
                      </span>
                    </div>
                  )}
                  {Array.isArray(item.extraFields) &&
                    item.extraFields.map((ef) => (
                      <div key={ef.id} className={styles.keyValueRow}>
                        <span className={styles.keyValueLabel}>{ef.label}：</span>
                        <span className={styles.keyValueValue}>{ef.value}</span>
                      </div>
                    ))}
                  {renderBullets(item.description)}
                </div>
              ))}
            </div>
          ) : layout === 'text' ? (
            styledItems.map((item) => {
              const bullets = (item.description || []).filter((b) => typeof b === 'string' && b.trim())
              if (bullets.length === 0 && !item.title) return null
              return (
                <div key={item.id} data-no-break="true" className={styles.entryItem}>
                  {item.title && item.title.trim() !== title.trim() && (
                    <div className={styles.entryOrg}>
                      <InlineBold text={item.title} />
                    </div>
                  )}
                  {bullets.map((line, bIdx) => (
                    <p key={bIdx} className={styles.sectionCopy}>
                      <SafeHtml html={line.trim()} />
                    </p>
                  ))}
                </div>
              )
            })
          ) : layout === 'bullets' ? (
            styledItems.map((item) => (
              <div key={item.id} data-no-break="true" className={styles.entryItem}>
                {item.title && item.title.trim() !== title.trim() && (
                  <div className={styles.entryOrg}>
                    <InlineBold text={item.title} />
                    {item.subtitle ? ` · ${item.subtitle}` : ''}
                  </div>
                )}
                {renderBullets(item.description)}
              </div>
            ))
          ) : (
            styledItems.map((item) => {
              const dateStr = formatDateRange(item.years)
              const rawTitle = (item.title || '').trim()
              const effectiveTitle = rawTitle && rawTitle !== title.trim() ? rawTitle : ''
              const hasHeader = Boolean(effectiveTitle || item.subtitle || dateStr)
              return (
                <div key={item.id} data-no-break="true" className={styles.entryItem}>
                  {hasHeader && (
                    <div className={dateStr ? styles.entryHead : `${styles.entryHead} ${styles.entryHeadNoDate}`}>
                      {dateStr && <span className={styles.entryDate}>{dateStr}</span>}
                      <span
                        className={styles.entryOrg}
                        style={override?.itemTitleFontSize ? { fontSize: `${override.itemTitleFontSize}px` } : undefined}
                      >
                        <InlineBold text={effectiveTitle} />
                      </span>
                      {item.subtitle && <span className={styles.entryRole}>{item.subtitle}</span>}
                    </div>
                  )}
                  {renderBullets(item.description)}
                </div>
              )
            })
          )}
        </div>
      </div>
    )
  }

  const headerElement = (
    <div className={`${styles.headerBlock} ${config.hasTopBanner ? styles.topBanner : ''}`}>
      <div className={styles.identity}>
        <h1 className={styles.candidateName}>{personalInfo?.name || 'Your Name'}</h1>
        {personalInfo?.title && <div className={styles.candidateTitle}>{personalInfo.title}</div>}
        <div className={styles.contactGrid}>
          {personalInfo?.phone && (
            <span className={styles.metaItem}>
              {showContactIcons && <Phone size={11} />}
              <span>{personalInfo.phone}</span>
            </span>
          )}
          {personalInfo?.email && (
            <span className={styles.metaItem}>
              {showContactIcons && <Mail size={11} />}
              <span>{personalInfo.email}</span>
            </span>
          )}
          {personalInfo?.location && (
            <span className={styles.metaItem}>
              {showContactIcons && <MapPin size={11} />}
              <span>{personalInfo.location}</span>
            </span>
          )}
          {personalInfo?.github && (
            <span className={styles.metaItem}>
              {showContactIcons && <Github size={11} />}
              <span>{personalInfo.github.replace(/^https?:\/\//, '')}</span>
            </span>
          )}
          {personalInfo?.website && (
            <span className={styles.metaItem}>
              {showContactIcons && <Globe size={11} />}
              <span>{personalInfo.website.replace(/^https?:\/\//, '')}</span>
            </span>
          )}
        </div>
      </div>
      {personalInfo?.photo && (
        <figure className={styles.photoFrame}>
          <img src={personalInfo.photo} alt="Profile" className={styles.photoImg} />
        </figure>
      )}
    </div>
  )

  const containerClasses = [
    styles.container,
    ...(config.classNames || []),
  ].join(' ')

  const rootStyleProps = {
    style: containerStyle,
    ...(styleContext?.themeColor ? { 'data-theme-color': styleContext.themeColor } : {}),
  }

  const renderSectionByMeta = (sec: SectionMeta, idx: number): React.ReactNode => {
    const override = lookupSectionStyle(styleContext?.sectionStyles, sec.id, sec.key)
    switch (sec.key) {
      case 'personalInfo':
        return null
      case 'education':
        return renderEducation(sec, education as StyledEducation[], normalizeSectionTitle(sec.displayName, '教育背景'), idx, override)
      case 'fullTimeExperience':
        return renderWorkExperience(sec, fullTimeExperience as StyledExperience[], normalizeSectionTitle(sec.displayName, '工作经历'), idx, override)
      case 'workExperience':
        return renderWorkExperience(sec, internshipItems as StyledExperience[], normalizeSectionTitle(sec.displayName, '实习经历'), idx, override)
      case 'personalProjects':
        return renderProjects(sec, personalProjects as StyledProject[], normalizeSectionTitle(sec.displayName, '项目经历'), 'personalProjects', idx, override)
      case 'openSource':
        return renderProjects(sec, openSource as StyledProject[], normalizeSectionTitle(sec.displayName, '开源经历'), 'openSource', idx, override)
      case 'skills':
        return renderSkills(sec, skills, normalizeSectionTitle(sec.displayName, '专业技能'), idx, override)
      case 'awards':
        return renderAwards(sec, awards, normalizeSectionTitle(sec.displayName, '荣誉奖项'), idx, override)
      case 'summary':
        return renderSummary(sec, summary, normalizeSectionTitle(sec.displayName, '自我评价'), idx, override)
      default: {
        const custom = customSections?.[sec.key]
        if (custom?.items?.length) {
          return renderCustomSection(sec, custom.items, normalizeSectionTitle(sec.displayName, sec.key), sec.key, idx, override)
        }
        return null
      }
    }
  }

  const renderSectionList = (sections: SectionMeta[]) =>
    sections.reduce<React.ReactNode[]>((acc, sec) => {
      const node = renderSectionByMeta(sec, acc.length)
      if (node) {
        acc.push(<React.Fragment key={sec.id}>{node}</React.Fragment>)
      }
      return acc
    }, [])

  if (config.layout === 'sidebar') {
    const sidebarKeys = new Set(['education', 'skills', 'awards'])
    const sidebarSections = sortedSections.filter((s) => sidebarKeys.has(s.key))
    const mainSections = sortedSections.filter((s) => s.key !== 'personalInfo' && !sidebarKeys.has(s.key))
    return (
      <div className={containerClasses} {...rootStyleProps}>
        <div className={styles.layoutSidebar}>
          <div className={styles.sidebar}>
            {headerElement}
            {renderSectionList(sidebarSections)}
          </div>
          <div className={styles.sidebarContent}>
            {renderSectionList(mainSections)}
          </div>
        </div>
      </div>
    )
  }

  if (config.layout === 'two-column') {
    const leftKeys = new Set(['fullTimeExperience', 'workExperience', 'personalProjects'])
    const leftSections = sortedSections.filter(
      (s) => leftKeys.has(s.key) || (!s.isDefault && s.key !== 'personalInfo'),
    )
    const rightSections = sortedSections.filter(
      (s) => s.key !== 'personalInfo' && !leftKeys.has(s.key) && s.isDefault,
    )
    return (
      <div className={containerClasses} {...rootStyleProps}>
        {headerElement}
        <div className={styles.layoutTwoColumn}>
          <div className={styles.colLeft}>
            {renderSectionList(leftSections)}
          </div>
          <div className={styles.colRight}>
            {renderSectionList(rightSections)}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={containerClasses} {...rootStyleProps}>
      {headerElement}
      <div className={styles.layoutSingleColumn}>
        {renderSectionList(sortedSections)}
      </div>
    </div>
  )
}

export default ResumeAsuVariant
