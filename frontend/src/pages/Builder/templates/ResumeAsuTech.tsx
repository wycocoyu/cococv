/**
 * ASu-Tech 单栏高密度技术简历模板
 * 规范实现：Issue #43, #44, #70, #72（对齐 Hisn00w/ASu-skills 母版）
 */
import React from 'react'
import { Mail, Phone, Globe, Github, User } from 'lucide-react'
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
import { buildAsuContainerCssVars, resolveSectionStyleVars } from '../settings'
import { SafeHtml, InlineBold } from './SafeHtml'
import { TemplateLogo } from './TemplateLogo'
import styles from './styles/asuTech.module.css'

interface ResumeAsuTechProps {
  data: BuilderResumeData
  showContactIcons?: boolean
  compactMode?: boolean
}

const SHORT_ROLE_MAX_LEN = 24
const SENTENCE_PUNCT_RE = /[。！？；;\n]/

function isShortInlineRole(role?: string): boolean {
  if (!role || typeof role !== 'string') return false
  const trimmed = role.trim()
  return trimmed.length > 0 && trimmed.length <= SHORT_ROLE_MAX_LEN && !SENTENCE_PUNCT_RE.test(trimmed)
}

function isProjectSubheader(cleanHtml: string): boolean {
  const plain = cleanHtml.replace(/<[^>]+>/g, '').trim()
  if (!plain || plain.length > 68) return false
  if (!(plain.includes('　|　') || plain.includes(' | '))) return false
  // 含 "背景与目标：" 等冒号标签的正文条目不按项目小标题渲染
  const firstSegment = plain.split(/　\|　|\s\|\s/)[0] || ''
  return !/[：:]/.test(firstSegment)
}

function normalizeSectionTitle(displayName?: string, fallback?: string): string {
  const raw = (displayName || fallback || '').trim()
  if (!raw) return fallback || ''
  return raw.split(' / ')[0].trim() || raw
}

function toExternalHref(rawUrl: string): string {
  return rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
    ? rawUrl
    : `https://${rawUrl}`
}

export const ResumeAsuTech: React.FC<ResumeAsuTechProps> = ({
  data,
  showContactIcons = true,
  compactMode = false,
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

  const renderBullets = (items?: string[], allowProjectSubheaders = false) => {
    if (!items || items.length === 0) return null

    const blocks: Array<{ type: 'subheader'; html: string } | { type: 'list'; items: Array<{ html: string; cls: string }> }> = []

    const pushBullet = (html: string, cls: string) => {
      const last = blocks[blocks.length - 1]
      if (last && last.type === 'list') {
        last.items.push({ html, cls })
      } else {
        blocks.push({ type: 'list', items: [{ html, cls }] })
      }
    }

    items.forEach((bullet) => {
      if (!bullet || typeof bullet !== 'string') return
      const isNestedDeep = bullet.startsWith('    ') || bullet.startsWith('\t\t')
      const isNested = !isNestedDeep && (bullet.startsWith('  ') || bullet.startsWith('\t') || bullet.trimStart().startsWith('○'))
      const cleanText = bullet.replace(/^[\s\t]*[○▪]\s*/, '').trim()
      if (!cleanText) return

      if (allowProjectSubheaders && !isNested && !isNestedDeep && isProjectSubheader(cleanText)) {
        blocks.push({ type: 'subheader', html: cleanText })
        return
      }

      const itemClass = isNestedDeep
        ? `${styles.bulletItem} ${styles.nestedDeep}`
        : isNested
        ? `${styles.bulletItem} ${styles.nested}`
        : styles.bulletItem
      pushBullet(cleanText, itemClass)
    })

    if (blocks.length === 0) return null

    return (
      <>
        {blocks.map((block, bIdx) => {
          if (block.type === 'subheader') {
            return (
              <div key={`sub-${bIdx}`} className={styles.projectTitle}>
                <SafeHtml html={block.html} />
              </div>
            )
          }
          return (
            <ul key={`ul-${bIdx}`} className={styles.bulletList}>
              {block.items.map((item, iIdx) => (
                <li key={iIdx} className={item.cls}>
                  <SafeHtml html={item.html} />
                </li>
              ))}
            </ul>
          )
        })}
      </>
    )
  }

  const renderWorkExperience = (
    sec: SectionMeta,
    items?: StyledExperience[],
    title = '工作经历',
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <div className={styles.sectionEntries}>
          {items.map((exp) => {
            const nameFontSize =
              exp.companyNameFontSize ??
              override?.itemTitleFontSize ??
              styleContext?.companyNameFontSize
            return (
              <div key={exp.id} data-no-break="true" className={styles.experienceItem}>
                <div className={styles.companyBar}>
                  <div className={styles.companyBarLeft}>
                    {exp.companyLogoUrl ? (
                      <TemplateLogo
                        src={exp.companyLogoUrl}
                        alt={exp.company || 'Company'}
                        size={exp.companyLogoSize || 27}
                        className={styles.companyLogo}
                      />
                    ) : null}
                    <span className={styles.institutionName}>
                      <span
                        data-item-title="company"
                        style={nameFontSize ? { fontSize: `${nameFontSize}px` } : undefined}
                      >
                        <InlineBold text={exp.company || ''} />
                      </span>
                      {exp.title ? ` · ${exp.title}` : ''}
                      {exp.location ? ` (${exp.location})` : ''}
                    </span>
                  </div>
                  <div className={styles.entryDate}>{formatDateRange(exp.years)}</div>
                </div>
                {renderBullets(exp.description, true)}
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
    title = '教育经历',
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <div className={styles.sectionEntries}>
          {items.map((edu) => {
            const schoolFontSize =
              edu.schoolNameFontSize ??
              override?.itemTitleFontSize ??
              styleContext?.schoolNameFontSize
            return (
              <div key={edu.id} data-no-break="true" className={styles.educationItem}>
                <div className={styles.companyBar}>
                  <div className={styles.companyBarLeft}>
                    {edu.schoolLogoUrl ? (
                      <TemplateLogo
                        src={edu.schoolLogoUrl}
                        alt={edu.institution || 'School'}
                        size={edu.schoolLogoSize || 27}
                        className={styles.companyLogo}
                      />
                    ) : null}
                    <span className={styles.institutionName}>
                      <span
                        data-item-title="school"
                        style={schoolFontSize ? { fontSize: `${schoolFontSize}px` } : undefined}
                      >
                        <InlineBold text={edu.institution || ''} />
                      </span>
                      {edu.degree && (
                        <span className={styles.educationMajor}>· {edu.degree}</span>
                      )}
                    </span>
                  </div>
                  <div className={styles.entryDate}>{formatDateRange(edu.years)}</div>
                </div>
                {renderBullets(edu.description, false)}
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
    isOpenSource = false,
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <div className={styles.sectionEntries}>
          {items.map((proj) => {
            const roleText = proj.role?.trim() || ''
            const shortRole = isShortInlineRole(roleText) ? roleText : ''
            const longRole = roleText && !shortRole ? roleText : ''
            const primaryLink = proj.github || proj.website || ''
            const secondaryLink = proj.github && proj.website ? proj.website : ''
            const nameFontSize =
              proj.projectNameFontSize ??
              override?.itemTitleFontSize ??
              styleContext?.projectNameFontSize
            const linkFontSize =
              proj.projectLinkFontSize ?? styleContext?.projectLinkFontSize

            return (
              <div key={proj.id} data-no-break="true" className={styles.projectEntry}>
                <div className={styles.companyBar}>
                  <div className={styles.companyBarLeft}>
                    {(isOpenSource || proj.github) && (
                      <Github className={styles.companyIcon} aria-hidden="true" />
                    )}
                    <span className={styles.institutionName}>
                      <span
                        data-item-title="project"
                        style={nameFontSize ? { fontSize: `${nameFontSize}px` } : undefined}
                      >
                        {proj.name}
                      </span>
                      {shortRole ? ` · ${shortRole}` : ''}
                    </span>
                  </div>
                  <div className={styles.entryDate}>{formatDateRange(proj.years)}</div>
                </div>

                {primaryLink && (
                  <div
                    className={styles.evidenceLink}
                    data-item-link="project"
                    style={linkFontSize ? { fontSize: `${linkFontSize}px` } : undefined}
                  >
                    <span>{isOpenSource ? '项目地址：' : '仓库链接：'}</span>
                    <a
                      href={toExternalHref(primaryLink)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {primaryLink}
                    </a>
                    {secondaryLink && (
                      <a
                        href={toExternalHref(secondaryLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Demo
                      </a>
                    )}
                  </div>
                )}

                {longRole && <div className={styles.projectLead}>{longRole}</div>}

                {renderBullets(proj.description, true)}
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
    override?: SectionStyleOverride,
  ) => {
    const valid = (items || []).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    if (valid.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <div className={styles.skillsBlock}>
          {valid.map((skill, idx) => (
            <div key={idx} className={styles.skillLine}>
              <SafeHtml html={skill.trim()} />
            </div>
          ))}
        </div>
      </div>
    )
  }

  const renderAwards = (
    sec: SectionMeta,
    items?: string[],
    title = '荣誉奖项',
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {renderBullets(items, false)}
      </div>
    )
  }

  const renderSummary = (
    sec: SectionMeta,
    items?: string[],
    title = '自我评价',
    override?: SectionStyleOverride,
  ) => {
    const valid = (items || []).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    if (valid.length === 0) return null
    return (
      <div {...getSectionProps(sec, override)}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {valid.length === 1 ? (
          <p className={styles.summaryParagraph}>
            <SafeHtml html={valid[0].trim()} />
          </p>
        ) : (
          renderBullets(valid, false)
        )}
      </div>
    )
  }

  const renderCustomSection = (
    sec: SectionMeta,
    items?: CustomSectionItem[],
    title = '其他经历',
    override?: SectionStyleOverride,
  ) => {
    if (!items || items.length === 0) return null
    const customConfig = getCustomSectionConfig(data, sec.key) || getCustomSectionConfig(data, sec.id)
    const layout = customConfig?.layout || 'structured'
    const styledItems = items as StyledCustomSectionItem[]

    return (
      <div {...getSectionProps(sec, override)} data-custom-layout={layout}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <div className={styles.sectionEntries}>
          {layout === 'keyValue' ? (
            <div className={styles.keyValueGrid}>
              {styledItems.map((item) => (
                <div key={item.id} data-no-break="true" className={styles.experienceItem}>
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
                  {renderBullets(item.description, false)}
                </div>
              ))}
            </div>
          ) : layout === 'text' ? (
            styledItems.map((item) => {
              const bullets = (item.description || []).filter((b) => typeof b === 'string' && b.trim())
              if (bullets.length === 0 && !item.title) return null
              return (
                <div key={item.id} data-no-break="true" className={styles.projectEntry}>
                  {item.title && item.title.trim() !== title.trim() && (
                    <div className={styles.projectTitle}>
                      <InlineBold text={item.title} />
                    </div>
                  )}
                  {bullets.map((line, idx) => (
                    <p key={idx} className={styles.summaryParagraph}>
                      <SafeHtml html={line.trim()} />
                    </p>
                  ))}
                </div>
              )
            })
          ) : layout === 'bullets' ? (
            styledItems.map((item) => (
              <div key={item.id} data-no-break="true" className={styles.projectEntry}>
                {item.title && item.title.trim() !== title.trim() && (
                  <div className={styles.projectTitle}>
                    <InlineBold text={item.title} />
                    {item.subtitle ? ` · ${item.subtitle}` : ''}
                    {item.years ? ` (${formatDateRange(item.years)})` : ''}
                  </div>
                )}
                {renderBullets(item.description, false)}
              </div>
            ))
          ) : (
            styledItems.map((item) => {
              const rawTitle = (item.title || '').trim()
              const effectiveTitle = rawTitle && rawTitle !== title.trim() ? rawTitle : ''
              const hasHeader = Boolean(effectiveTitle || item.subtitle || item.years)
              return (
                <div key={item.id} data-no-break="true" className={styles.projectEntry}>
                  {hasHeader && (
                    <div className={styles.companyBar}>
                      <div className={styles.companyBarLeft}>
                        <span
                          className={styles.institutionName}
                          style={override?.itemTitleFontSize ? { fontSize: `${override.itemTitleFontSize}px` } : undefined}
                        >
                          <InlineBold text={effectiveTitle} />
                          {item.subtitle
                            ? effectiveTitle
                              ? ` · ${item.subtitle}`
                              : item.subtitle
                            : ''}
                        </span>
                      </div>
                      <div className={styles.entryDate}>{formatDateRange(item.years)}</div>
                    </div>
                  )}
                  {Array.isArray(item.extraFields) && item.extraFields.length > 0 && (
                    <div className={styles.keyValueGrid}>
                      {item.extraFields.map((ef) => (
                        <div key={ef.id} className={styles.keyValueRow}>
                          <span className={styles.keyValueLabel}>{ef.label}：</span>
                          <span className={styles.keyValueValue}>{ef.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {renderBullets(item.description, true)}
                </div>
              )
            })
          )}
        </div>
      </div>
    )
  }

  // Row 1：手机 | 邮箱 | 个人站点（无 GitHub 时）| 城市（无头衔时）
  const contactSegments: React.ReactNode[] = []
  if (personalInfo?.phone) {
    contactSegments.push(
      <span key="phone" className={styles.metaItem}>
        {showContactIcons && <Phone className={styles.metaIcon} />}
        <span>{personalInfo.phone}</span>
      </span>
    )
  }
  if (personalInfo?.email) {
    contactSegments.push(
      <span key="email" className={styles.metaItem}>
        {showContactIcons && <Mail className={styles.metaIcon} />}
        <a href={`mailto:${personalInfo.email}`}>{personalInfo.email}</a>
      </span>
    )
  }
  if (!personalInfo?.title && personalInfo?.location) {
    contactSegments.push(
      <span key="location" className={styles.metaItem}>
        <span>{personalInfo.location}</span>
      </span>
    )
  }
  if (!personalInfo?.github && personalInfo?.website) {
    contactSegments.push(
      <span key="website-inline" className={styles.metaItem}>
        {showContactIcons && <Globe className={styles.metaIcon} />}
        <a href={toExternalHref(personalInfo.website)} target="_blank" rel="noopener noreferrer">
          {personalInfo.website.replace(/^https?:\/\//, '')}
        </a>
      </span>
    )
  }

  // Row 2：城市 · 求职定位（加粗强行）
  const identityText = personalInfo?.title
    ? [personalInfo.location, personalInfo.title].filter(Boolean).join(' · ')
    : ''

  // Row 3：GitHub / 主页强行
  const hasRepoRow = Boolean(personalInfo?.github)

  return (
    <div
      className={`${styles.container} ${compactMode ? styles.compact : ''}`}
      style={containerStyle}
      {...(styleContext?.themeColor ? { 'data-theme-color': styleContext.themeColor } : {})}
    >
      {/* 顶部 Header */}
      <div className={`${styles.headerGrid} ${!personalInfo?.photo ? styles.headerGridNoPhoto : ''}`}>
        <div className={styles.headerLeft}>
          <h1 className={styles.candidateName}>{personalInfo?.name || 'Your Name'}</h1>

          {contactSegments.length > 0 && (
            <div className={styles.metaRow}>
              {contactSegments.map((seg, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span className={styles.metaDivider}>|</span>}
                  {seg}
                </React.Fragment>
              ))}
            </div>
          )}

          {identityText && (
            <div className={styles.metaRow}>
              {showContactIcons && <User className={styles.metaIcon} />}
              <strong>{identityText}</strong>
            </div>
          )}

          {hasRepoRow && (
            <div className={styles.metaRow}>
              {showContactIcons && <Github className={styles.metaIcon} />}
              <strong>
                <a
                  href={toExternalHref(personalInfo!.github!)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {personalInfo!.github!.replace(/^https?:\/\//, '')}
                </a>
                {personalInfo?.website && (
                  <>
                    {' · '}
                    <a
                      href={toExternalHref(personalInfo.website)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {personalInfo.website.replace(/^https?:\/\//, '')}
                    </a>
                  </>
                )}
              </strong>
            </div>
          )}
        </div>

        {/* 照片插槽（28×36mm） */}
        <div
          className={`${styles.photoSlot} ${
            personalInfo?.photo ? styles.photoSlotHasPhoto : styles.photoSlotNoPhoto
          }`}
        >
          {personalInfo?.photo ? (
            <img src={personalInfo.photo} alt="Profile" className={styles.photoImg} />
          ) : (
            <div className={styles.photoSlotEmpty}>证件照<br />28×36mm</div>
          )}
        </div>
      </div>

      {/* 按照 sectionMeta 排序渲染各章节（纯中文标题） */}
      {sortedSections.map((sec) => {
        const override = lookupSectionStyle(styleContext?.sectionStyles, sec.id, sec.key)
        switch (sec.key) {
          case 'personalInfo':
            return null
          case 'education':
            return (
              <React.Fragment key={sec.id}>
                {renderEducation(sec, education as StyledEducation[], normalizeSectionTitle(sec.displayName, '教育经历'), override)}
              </React.Fragment>
            )
          case 'fullTimeExperience':
            return (
              <React.Fragment key={sec.id}>
                {renderWorkExperience(sec, fullTimeExperience as StyledExperience[], normalizeSectionTitle(sec.displayName, '工作经历'), override)}
              </React.Fragment>
            )
          case 'workExperience':
            return (
              <React.Fragment key={sec.id}>
                {renderWorkExperience(sec, internshipItems as StyledExperience[], normalizeSectionTitle(sec.displayName, '实习经历'), override)}
              </React.Fragment>
            )
          case 'personalProjects':
            return (
              <React.Fragment key={sec.id}>
                {renderProjects(sec, personalProjects as StyledProject[], normalizeSectionTitle(sec.displayName, '项目经历'), false, override)}
              </React.Fragment>
            )
          case 'openSource':
            return (
              <React.Fragment key={sec.id}>
                {renderProjects(sec, openSource as StyledProject[], normalizeSectionTitle(sec.displayName, '开源经历'), true, override)}
              </React.Fragment>
            )
          case 'skills':
            return (
              <React.Fragment key={sec.id}>
                {renderSkills(sec, skills, normalizeSectionTitle(sec.displayName, '专业技能'), override)}
              </React.Fragment>
            )
          case 'awards':
            return (
              <React.Fragment key={sec.id}>
                {renderAwards(sec, awards, normalizeSectionTitle(sec.displayName, '荣誉奖项'), override)}
              </React.Fragment>
            )
          case 'summary':
            return (
              <React.Fragment key={sec.id}>
                {renderSummary(sec, summary, normalizeSectionTitle(sec.displayName, '自我评价'), override)}
              </React.Fragment>
            )
          default: {
            const custom = customSections?.[sec.key]
            if (custom?.items?.length) {
              return (
                <React.Fragment key={sec.id}>
                  {renderCustomSection(sec, custom.items, normalizeSectionTitle(sec.displayName, sec.key), override)}
                </React.Fragment>
              )
            }
            return null
          }
        }
      })}
    </div>
  )
}

export default ResumeAsuTech
