// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { generateHTML, generateHTMLFile, sanitizeRichText, isValidHttpUrl, formatFontFamily } from './generateHTML'
import type { GlobalSettings, ResumeData } from '../types'

const asuTypographyCases = [
  ['asu-tech', 10.5, 20, 13.5],
  ['asu-01', 9.8, 20, 13.5],
  ['asu-02', 9.8, 20, 13.5],
  ['asu-03', 9.8, 20, 13.5],
  ['asu-04', 9.8, 20, 13.5],
  ['asu-05', 9.8, 17, 11.5],
  ['asu-06', 9.8, 20, 13.5],
  ['asu-07', 9.8, 20, 13.5],
  ['asu-08', 9.8, 20, 12.5],
  ['asu-09', 9.8, 20, 13.5],
  ['asu-10', 9.8, 20, 13.5],
  ['asu-11', 9.8, 20, 13.5],
  ['asu-12', 9.2, 20, 13.5],
  ['asu-13', 9.2, 17, 11.5],
  ['asu-14', 9.2, 20, 12.5],
  ['asu-15', 9.8, 20, 13.5],
  ['asu-16', 8.8, 20, 11.5],
  ['asu-17', 9.2, 20, 13.5],
  ['asu-18', 9.2, 20, 13.5],
] as const

function cssRule(html: string, selector: string): string {
  const css = html.match(/<style>([\s\S]*?)<\/style>/)![1].replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    .find(([, selectors]) => selectors.split(',').some(value => value.trim() === selector))
  expect(rule, `Missing CSS rule: ${selector}`).toBeDefined()
  return rule![2]
}

describe('generateHTML - Self-contained offline editable HTML export', () => {
  const mockResumeData: ResumeData = {
    basic: {
      name: '张三',
      title: '资深全栈工程师',
      email: 'zhangsan@example.com',
      phone: '13800138000',
      location: '北京',
      github: 'https://github.com/zhangsan',
      website: 'https://zhangsan.dev',
    },
    education: [
      {
        id: 'edu-1',
        school: '清华大学',
        major: '计算机科学与技术',
        degree: '硕士',
        startDate: '2018-09',
        endDate: '2021-06',
        description: 'GPA 3.8/4.0',
      },
    ],
    experience: [
      {
        id: 'exp-1',
        company: '某知名科技公司',
        position: '高级技术专家',
        department: '基础架构部',
        startDate: '2021-07',
        endDate: '至今',
        description: '负责核心分布式存储系统架构设计与落地',
      },
    ],
    projects: [
      {
        id: 'proj-1',
        name: '高性能分布式向量搜索引擎',
        role: '技术负责人',
        startDate: '2022-03',
        endDate: '2023-10',
        projectLink: 'https://github.com/zhangsan/vector-db',
        description: '自研千万级向量检索索引算法，P99 降低 45%',
      },
    ],
    openSource: [],
    skills: [],
    awards: [],
    customSections: [],
    selfEvaluation: '扎实的计算机系统基础与工程交付能力',
    skillContent: '精通 Rust、Go、TypeScript，熟悉 Kubernetes 与 Linux 内核机制',
    sectionOrder: [
      { id: 'education', title: '教育背景' },
      { id: 'experience', title: '工作经历' },
      { id: 'projects', title: '项目经历' },
      { id: 'skills', title: '专业技能' },
      { id: 'selfEvaluation', title: '自我评价' },
    ],
    globalSettings: {
      template: 'asu-tech',
      themeColor: '#2563eb',
      fontSize: 10,
      lineHeight: 1.45,
      pagePadding: 32,
    },
  }

  describe.each(asuTypographyCases)('%s typography', (templateId, bodyPt, namePt, sectionPt) => {
    const denominator = templateId === 'asu-tech' ? 10.5 : 9.8
    const sectionDenominator = templateId === 'asu-16' ? 8.8 : denominator
    const asuSelector = `.html-template-container.${templateId === 'asu-tech' ? 'template-asu-tech' : 'template-asu-variant'}`
    const exportWith = (settings: GlobalSettings = {}) => generateHTML(
      { ...mockResumeData, globalSettings: settings }, templateId, { editable: false }
    )

    it('preserves the template baseline and uses scalable headings', () => {
      const html = exportWith()
      const root = cssRule(html, ':root')
      expect(root).toContain(`--base-font-size: ${bodyPt}pt;`)
      expect(root).toContain('--header-scale: 2;')
      expect(root).toContain('--section-header-scale: 1.2;')
      expect(root).not.toContain('--section-title-size:')
      expect(root).not.toContain('--section-item-title-size:')
      expect(cssRule(html, asuSelector)).toContain('--asu-font-size: var(--base-font-size);')
      expect(cssRule(html, `${asuSelector} .candidate-name`)).toContain(
        `font-size: var(--asu-header-size, calc(var(--asu-font-size) * ${namePt} / ${denominator} * var(--header-scale, 2) / 2));`
      )
      expect(cssRule(html, `${asuSelector} .section-title`)).toContain(
        `font-size: var(--section-title-size, calc(var(--asu-font-size) * ${sectionPt} / ${sectionDenominator} * var(--section-header-scale, 1.2) / 1.2));`
      )
      expect(html).toContain(`template-${templateId}`)
    })

    it('serializes all five builder heading scale levels', () => {
      for (const [level, header, section] of [[1, 1.5, 1], [2, 1.75, 1.1], [3, 2, 1.2], [4, 2.25, 1.3], [5, 2.5, 1.4]]) {
        const root = cssRule(exportWith({ builderSettings: { fontSize: { headerScale: level } } }), ':root')
        expect(root).toContain(`--header-scale: ${header};`)
        expect(root).toContain(`--section-header-scale: ${section};`)
        expect(root).toContain(`--base-font-size: ${bodyPt}pt;`)
      }
    })

    it('honors builder and global body sizes without fixed descendant sizes', () => {
      const settingsCases: [GlobalSettings, string][] = [
        [{ builderSettings: { fontSize: { base: 1 } } }, '11px'],
        [{ builderSettings: { fontSize: { base: 3 } } }, `${bodyPt}pt`],
        [{ builderSettings: { fontSize: { base: 5 } } }, '16px'],
        [{ baseFontSize: 16 }, `${bodyPt}pt`],
        [{ builderSettings: { customBaseFontSizePx: 16 } }, '16px'],
        [{ builderSettings: { customBaseFontSizePx: 18, fontSize: { base: 1 } }, fontSize: 10 }, '18px'],
        [{ fontSize: 11 }, '11pt'],
        [{ baseFontSize: 18 }, '18px'],
      ]
      for (const [settings, size] of settingsCases) {
        const html = exportWith(settings)
        expect(cssRule(html, ':root')).toContain(`--base-font-size: ${size};`)
        expect(cssRule(html, 'body')).toContain('font-size: var(--base-font-size);')
        expect(cssRule(html, '.template-section .item-description')).toContain('font-size: var(--section-body-size, inherit);')
        for (const selector of ['.contact-row', '.key-value-grid', '.item-dept', '.item-description', '.item-overview']) {
          expect(cssRule(html, selector)).toContain('font-size: var(--section-body-size, calc(var(--base-font-size) * 0.95));')
        }
        expect(cssRule(html, '.item-title')).toContain('font-size: var(--section-item-title-size, calc(var(--base-font-size) * 1.05));')
        expect(html).not.toContain('font-size: 9.5pt;')
      }
    })

    it('keeps exact global titles unscaled and lets a scoped title win', () => {
      for (const headerSize of [10, 20, 36]) {
        const html = exportWith({
          headerSize,
          builderSettings: { customBaseFontSizePx: 18, fontSize: { headerScale: 5 } },
          sectionStyles: { education: { titleFontSize: 19, bodyFontSize: 17 } },
        })
        expect(cssRule(html, ':root')).toContain(`--section-title-size: ${headerSize}px;`)
        expect(cssRule(html, `${asuSelector} .section-title`)).toContain('font-size: var(--section-title-size, calc(')
        const doc = new DOMParser().parseFromString(html, 'text/html')
        expect(doc.querySelector('[data-section-id="education"]')?.getAttribute('style')).toContain('--section-title-size:19px')
        expect(doc.querySelector('[data-section-id="education"]')?.getAttribute('style')).toContain('--section-body-size:17px')
        expect(doc.querySelector('[data-section-id="projects"]')?.hasAttribute('style')).toBe(false)
      }
    })

    it('honors subheaders while preserving item, scoped and field-specific precedence', () => {
      const settings: GlobalSettings = {
        subheaderSize: 15,
        companyNameFontSize: 18,
        projectNameFontSize: 19,
        builderSettings: { fontSize: { headerScale: 5 } },
        sectionStyles: { experience: { itemTitleFontSize: 20 } },
      }
      const html = generateHTML({
        ...mockResumeData,
        experience: [
          { ...mockResumeData.experience[0], companyNameFontSize: 25 },
          { ...mockResumeData.experience[0], id: 'exp-2' },
        ],
        globalSettings: settings,
      }, templateId)
      expect(cssRule(html, ':root')).toContain('--section-item-title-size: 15px;')
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const titles = doc.querySelectorAll('[data-section-id="experience"] .item-title')
      expect(titles[0].getAttribute('style')).toBe('font-size:25px')
      expect(titles[1].getAttribute('style')).toBe('font-size:20px')
      expect(doc.querySelector('[data-section-id="experience"]')?.getAttribute('style')).toContain('--section-item-title-size:20px')
      expect(doc.querySelector('[data-section-id="education"] .item-title')?.hasAttribute('style')).toBe(false)
      expect(doc.querySelector('[data-section-id="projects"] .item-title')?.getAttribute('style')).toBe('font-size:19px')
      const unscopedDoc = new DOMParser().parseFromString(exportWith({ ...settings, sectionStyles: {} }), 'text/html')
      expect(unscopedDoc.querySelector('[data-section-id="experience"] .item-title')?.getAttribute('style')).toBe('font-size:18px')
    })
  })

  it('keeps classic default typography and honors explicit global sizes', () => {
    const html = generateHTML({ ...mockResumeData, globalSettings: {} }, 'html-classic')
    expect(cssRule(html, ':root')).toContain('--base-font-size: 10pt;')
    expect(cssRule(html, '.candidate-name')).toContain('font-size: calc(var(--base-font-size) * 2.4 * var(--header-scale, 2) / 2);')
    expect(cssRule(html, '.section-title')).toContain('font-size: var(--section-title-size, calc(var(--base-font-size) * 1.25 * var(--section-header-scale, 1.2) / 1.2));')
    expect(cssRule(html, '.item-title')).toContain('font-size: var(--section-item-title-size, calc(var(--base-font-size) * 1.05));')
    expect(html).toContain('class="html-template-container"')
    const customHtml = generateHTML({
      ...mockResumeData,
      globalSettings: { baseFontSize: 18, headerSize: 24, subheaderSize: 16 },
    }, 'html-classic')
    const root = cssRule(customHtml, ':root')
    expect(root).toContain('--base-font-size: 18px;')
    expect(root).toContain('--section-title-size: 24px;')
    expect(root).toContain('--section-item-title-size: 16px;')
  })

  it.each([9, 99, Number.NaN, Number.POSITIVE_INFINITY, '18px;--injected:1'])('rejects invalid typography input %s via shared resolvers', (invalid) => {
    const html = generateHTML({
      ...mockResumeData,
      globalSettings: {
        headerSize: invalid,
        subheaderSize: invalid,
        builderSettings: {
          customBaseFontSizePx: invalid,
          fontSize: { base: '18px;--injected:1', headerScale: '18px;--injected:1' },
        },
        sectionStyles: { education: { titleFontSize: invalid, bodyFontSize: invalid, itemTitleFontSize: invalid } },
      } as unknown as GlobalSettings,
    }, 'asu-tech')
    const root = cssRule(html, ':root')
    expect(root).toContain('--base-font-size: 10.5pt;')
    expect(root).not.toContain('--section-title-size:')
    expect(root).not.toContain('--section-item-title-size:')
    expect(html).not.toContain('--injected:')
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('[data-section-id="education"]')?.hasAttribute('style')).toBe(false)
    expect(doc.querySelector('[data-section-id="education"] .item-title')?.hasAttribute('style')).toBe(false)
  })

  it('outputs complete self-contained HTML document', () => {
    const html = generateHTML(mockResumeData, 'asu-tech', { editable: true })
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<html lang="zh-CN">')
    expect(html).toContain('张三 - 简历导出')
    expect(html).toContain('</html>')
  })

  it('injects contenteditable="true" and spellcheck="false" on key resume fields', () => {
    const html = generateHTML(mockResumeData, 'asu-tech', { editable: true })
    expect(html).toContain('contenteditable="true"')
    expect(html).toContain('spellcheck="false"')
    expect(html).toContain('张三')
    expect(html).toContain('资深全栈工程师')
    expect(html).toContain('清华大学')
    expect(html).toContain('某知名科技公司')
    expect(html).toContain('高性能分布式向量搜索引擎')
  })

  it('contains embedded local toolbar and print styles without external CDN assets', () => {
    const html = generateHTML(mockResumeData, 'asu-tech', { editable: true, autoOnePage: true })
    expect(html).toContain('local-toolbar')
    expect(html).toContain('runAutoOnePage()')
    expect(html).toContain('printDocument()')
    expect(html).toContain('window.print()')
    expect(html).toContain('@page {')
    expect(html).toContain('size: A4 portrait;')

    // Zero external CDN references
    expect(html).not.toMatch(/https?:\/\/fonts\.googleapis\.com/)
    expect(html).not.toMatch(/https?:\/\/cdn\./)
    expect(html).not.toMatch(/https?:\/\/unpkg\.com/)
  })

  it('generateHTMLFile backward compatibility wrapper works', () => {
    const html = generateHTMLFile(mockResumeData)
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('张三')
  })

  it('sanitizes dangerous markup and scripts in rich text fields', () => {
    // Direct unit tests on sanitizeRichText
    expect(sanitizeRichText('Hello<script>alert(1)</script>World')).toBe('HelloWorld')
    expect(sanitizeRichText('<img src=x onerror="alert(1)">')).toBe('')
    expect(sanitizeRichText('<b onclick="evil()">Safe</b>')).toBe('<b>Safe</b>')
    expect(sanitizeRichText('<ul><li>Point 1</li><li>Point 2</li></ul>')).toBe('<ul><li>Point 1</li><li>Point 2</li></ul>')
    expect(sanitizeRichText('<p>Para 1<br/>Para 2</p>')).toBe('<p>Para 1<br />Para 2</p>')

    const dangerousData: ResumeData = {
      ...mockResumeData,
      selfEvaluation: '正常评价<script>alert("xss")</script><img src=x onerror="alert(1)"><b>安全粗体</b>',
      skillContent: 'JavaScript <iframe src="evil.com"></iframe><i>斜体技能</i>',
      education: [
        {
          ...mockResumeData.education[0],
          description: '<p onmouseover="alert(1)">第一段</p><script>evil()</script><br/>',
        },
      ],
      projects: [
        {
          ...mockResumeData.projects[0],
          description: '<ul><li>项目亮点</li></ul><style>body{display:none}</style>',
        },
      ],
    }

    const html = generateHTML(dangerousData, 'asu-tech', { editable: true })
    expect(html).not.toContain('alert("xss")')
    expect(html).not.toContain('evil.com')
    expect(html).not.toContain('onerror=')
    expect(html).not.toContain('onmouseover=')
    expect(html).not.toContain('evil()')
    expect(html).not.toContain('display:none')
    expect(html).toContain('<b>安全粗体</b>')
    expect(html).toContain('<i>斜体技能</i>')
    expect(html).toContain('<li>项目亮点</li>')
  })

  it('validates project links to only allow http/https and block javascript: URIs', () => {
    expect(isValidHttpUrl('https://example.com')).toBe(true)
    expect(isValidHttpUrl('http://example.com')).toBe(true)
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isValidHttpUrl('data:text/html,...')).toBe(false)
    expect(isValidHttpUrl(null)).toBe(false)

    const linkAttackData: ResumeData = {
      ...mockResumeData,
      projects: [
        {
          ...mockResumeData.projects[0],
          projectLink: 'javascript:alert(document.cookie)',
        },
      ],
    }

    const htmlWithBadLink = generateHTML(linkAttackData, 'asu-tech', { editable: true })
    expect(htmlWithBadLink).not.toContain('javascript:')
    expect(htmlWithBadLink).not.toContain('🔗 Link')

    const safeLinkData: ResumeData = {
      ...mockResumeData,
      projects: [
        {
          ...mockResumeData.projects[0],
          projectLink: 'https://github.com/safe/project',
        },
      ],
    }

    const htmlWithSafeLink = generateHTML(safeLinkData, 'asu-tech', { editable: true })
    expect(htmlWithSafeLink).toContain('href="https://github.com/safe/project"')
    expect(htmlWithSafeLink).toContain('🔗 Link')
  })

  it('ensures font family with spaces/special characters are properly quoted', () => {
    expect(formatFontFamily('PingFang SC')).toContain('"PingFang SC"')
    expect(formatFontFamily('Microsoft YaHei')).toContain('"Microsoft YaHei"')
    expect(formatFontFamily()).toContain('"PingFang SC"')
    expect(formatFontFamily()).toContain('"Microsoft YaHei"')
    expect(formatFontFamily()).toContain('"Helvetica Neue"')

    const fontData: ResumeData = {
      ...mockResumeData,
      globalSettings: {
        ...mockResumeData.globalSettings,
        fontFamily: 'PingFang SC',
      },
    }

    const html = generateHTML(fontData, 'asu-tech', { editable: true })
    expect(html).toContain('"PingFang SC"')
    expect(html).toContain('"Microsoft YaHei"')
    expect(html).toContain('"Helvetica Neue"')
  })

  it('includes openSource in default activeSections fallback array', () => {
    const dataWithoutOrder: ResumeData = {
      ...mockResumeData,
      sectionOrder: [],
      openSource: [
        {
          id: 'os-1',
          project: 'Awesome-Resume-Agent',
          role: 'Core Contributor',
          stars: 1200,
          description: '贡献了核心自适应渲染引擎',
        },
      ],
    }

    const html = generateHTML(dataWithoutOrder, 'asu-tech', { editable: true })
    expect(html).toContain('开源经历')
    expect(html).toContain('Awesome-Resume-Agent')
    expect(html).toContain('贡献了核心自适应渲染引擎')
  })

  it('does not render toolbar or edit-mode class when editable: false', () => {
    const html = generateHTML(mockResumeData, 'asu-tech', { editable: false })
    expect(html).not.toContain('<div class="local-toolbar')
    expect(html).not.toContain('id="btn-edit-toggle"')
    expect(html).not.toContain('<body class="edit-mode">')
    expect(html).toContain('<body class="">')
  })
})
