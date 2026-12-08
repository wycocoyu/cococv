// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ResumeAsuTech } from './templates/ResumeAsuTech'
import { ResumeAsuVariant } from './templates/ResumeAsuVariant'
import {
  DEFAULT_TEMPLATE_SETTINGS,
  PLAIN_BLACK_COLOR,
  applyTemplatePreset,
  createCustomizableBaseSettings,
  buildAsuContainerCssVars,
  resolveSectionStyleVars,
  normalizeCssColor,
  resolveFontFamilyCss,
  settingsToCssVars,
  type AsuVariantId,
} from './settings'
import {
  buildStyleContextFromGlobalSettings,
  syncGlobalSettingsWithBuilder,
  toBuilderResumeData,
} from './adapter'
import { generateHTML } from '../Workspace/v2/utils/generateHTML'
import { DEFAULT_MENU_SECTIONS, type ResumeData } from '../Workspace/v2/types'

function createSampleResumeData(overrides?: Partial<ResumeData>): ResumeData {
  return {
    id: 'test-resume-1',
    title: '测试简历',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    templateId: 'asu-tech',
    templateType: 'html',
    basic: {
      name: '张测试',
      title: '后端开发工程师',
      email: 'candidate@example.com',
      phone: '13800000000',
      location: '上海',
      blog: 'https://example.com',
    },
    education: [
      {
        id: 'edu-1',
        school: '示例大学',
        major: '计算机科学与技术',
        degree: '硕士',
        startDate: '2021.09',
        endDate: '2024.06',
        schoolNameFontSize: 19,
        description: '<p>GPA 3.9/4.0</p>',
      },
    ],
    workExperience: [
      {
        id: 'work-1',
        company: '星河科技有限公司',
        position: '高级工程师',
        date: '2024.07 - 至今',
        details: '<ul><li>主导高并发网关重构</li></ul>',
        companyNameFontSize: 18,
      },
    ],
    experience: [
      {
        id: 'exp-1',
        company: '启航云计算',
        position: '后端实习生',
        date: '2023.06 - 2023.09',
        details: '<ul><li>优化缓存命中率</li></ul>',
        companyNameFontSize: 17,
      },
    ],
    projects: [
      {
        id: 'proj-1',
        name: '分布式任务调度引擎',
        role: '核心作者',
        date: '2023.10 - 2024.05',
        description: '<ul><li>支持分片与故障转移</li></ul>',
        link: 'https://example.com/scheduler',
        visible: true,
        projectNameFontSize: 20,
        projectLinkFontSize: 11,
      },
    ],
    openSource: [
      {
        id: 'os-1',
        name: 'open-kv',
        role: 'Maintainer',
        repo: 'https://github.com/example/open-kv',
        date: '2024.01 - 2024.12',
        description: '<ul><li>支持持久化快照</li></ul>',
        projectNameFontSize: 17,
        repoUrlFontSize: 10,
      },
    ],
    awards: [
      {
        id: 'aw-1',
        title: '程序设计竞赛一等奖',
        issuer: 'ACM 组委会',
        date: '2023.05',
        description: '区域赛金奖',
      },
    ],
    customData: {
      custom_research: [
        {
          id: 'c-1',
          title: '模型推理加速论文',
          subtitle: 'CCF-A 一作',
          dateRange: '2024',
          description: '<p>降低显存占用 35%</p>',
          visible: true,
        },
      ],
      custom_certs: [
        {
          id: 'c-2',
          title: '英语能力',
          subtitle: '雅思 7.5',
          dateRange: '有效期内',
          description: '',
          visible: true,
          extraFields: [{ id: 'f-1', label: '口语', value: '7.0' }],
        },
      ],
    },
    selfEvaluation: '<p>具备扎实系统设计与工程落地能力。</p>',
    skillContent: '<ul><li>Go / TypeScript / Rust</li></ul>',
    activeSection: 'basic',
    draggingProjectId: null,
    menuSections: [
      ...DEFAULT_MENU_SECTIONS,
      { id: 'custom_certs', title: '语言与证书', icon: '📌', enabled: true, order: 10 },
    ],
    globalSettings: {
      baseFontSize: 16,
      lineHeight: 1.5,
      sectionSpacing: 20,
    },
    ...overrides,
  }
}

describe('ASu-Tech & ASu-01..18 样式解锁、纯黑配色、字号与 HTML 导出测试', () => {
  it('global heading sizes inherit into sections while module overrides remain exact', () => {
    const ctx = buildStyleContextFromGlobalSettings({
      headerSize: 18.5,
      subheaderSize: 15,
      sectionStyles: { education: { titleFontSize: 22, itemTitleFontSize: 17 } },
    })
    expect(buildAsuContainerCssVars(ctx)).toMatchObject({
      '--section-title-size': '18.5px',
      '--section-item-title-size': '15px',
    })
    expect(resolveSectionStyleVars(ctx?.sectionStyles?.education)).toMatchObject({
      '--section-title-size': '22px',
      '--section-item-title-size': '17px',
    })
    expect(buildAsuContainerCssVars(buildStyleContextFromGlobalSettings({
      headerSize: Number.NaN, subheaderSize: 99,
    }))).toBeUndefined()
  })

  it.each(['asu-tech', ...Array.from({ length: 18 }, (_, i) => `asu-${String(i + 1).padStart(2, '0')}`)])(
    '%s inherits global heading sizes without replacing per-module sizes', (template) => {
      const data = toBuilderResumeData(createSampleResumeData({
        globalSettings: {
          headerSize: 18,
          subheaderSize: 15,
          sectionStyles: { education: { titleFontSize: 21, bodyFontSize: 12 } },
        },
      }))
      const markup = renderToStaticMarkup(template === 'asu-tech'
        ? <ResumeAsuTech data={data} />
        : <ResumeAsuVariant data={data} variantId={template as AsuVariantId} />)
      const doc = new DOMParser().parseFromString(markup, 'text/html')
      expect(doc.body.firstElementChild?.getAttribute('style')).toContain('--section-title-size:18px')
      expect(doc.body.firstElementChild?.getAttribute('style')).toContain('--section-item-title-size:15px')
      expect(doc.querySelector('[data-section-id="education"]')?.getAttribute('style')).toContain('--section-title-size:21px')
      expect(doc.querySelector('[data-section-id="projects"]')?.getAttribute('style')).toBeNull()
    },
  )

  it('默认未修改设置下不强行注入 ASu 覆盖变量（零回归保护）', () => {
    const vars = settingsToCssVars(DEFAULT_TEMPLATE_SETTINGS) as Record<string, unknown>
    expect(vars['--asu-accent-override']).toBeUndefined()
    expect(vars['--asu-body-font-override']).toBeUndefined()
    expect(vars['--asu-font-size-override']).toBeUndefined()
  })

  it('开启纯黑 #151515 / 自定义字体 / 字号后输出完整 ASu CSS 自定义变量', () => {
    const blackVars = settingsToCssVars({
      ...DEFAULT_TEMPLATE_SETTINGS,
      accentColor: 'black',
      customFontFamily: '"PingFang SC", sans-serif',
      fontCustomized: true,
      customBaseFontSizePx: 14,
      customLineHeight: 1.38,
      customTextColor: '#111111',
    }) as Record<string, unknown>

    expect(blackVars['--asu-accent-override']).toBe('#151515')
    expect(blackVars['--asu-text-override']).toBe('#111111')
    expect(String(blackVars['--asu-body-font-override'])).toContain('PingFang SC')
    expect(blackVars['--asu-font-size-override']).toBe('14px')
    expect(blackVars['--asu-line-height-override']).toBe(1.38)
  })

  it('拒绝非法 CSS 颜色与潜在注入字符', () => {
    expect(normalizeCssColor('#000')).toBe('#000000')
    expect(normalizeCssColor('black')).toBe(PLAIN_BLACK_COLOR)
    expect(normalizeCssColor('#151515; body { color: red }')).toBeUndefined()
    expect(resolveFontFamilyCss('Arial; } body { display: none')).toBeUndefined()
  })

  it('createCustomizableBaseSettings 创建纯黑不锁样板基础配置，普通模板切换重置 presetMode', () => {
    const customBase = createCustomizableBaseSettings()
    expect(customBase.template).toBe('asu-tech')
    expect(customBase.presetMode).toBe('custom-base')
    expect(customBase.accentColor).toBe('black')
    expect(customBase.customAccentColor).toBe(PLAIN_BLACK_COLOR)
    expect(customBase.accentCustomized).toBe(true)

    const switched = applyTemplatePreset(customBase, 'asu-02')
    expect(switched.template).toBe('asu-02')
    expect(switched.presetMode).toBe('default')
  })

  it('本地 skill JSON 的顶层 themeColor / fontFamily / baseFontSize 能双向同步到 builderSettings', () => {
    const synced = syncGlobalSettingsWithBuilder({
      themeColor: '#151515',
      fontFamily: 'Songti SC',
      baseFontSize: 15,
    })
    expect((synced.builderSettings as Record<string, unknown>)?.customAccentColor).toBe('#151515')
    expect((synced.builderSettings as Record<string, unknown>)?.accentColor).toBe('black')
    expect((synced.builderSettings as Record<string, unknown>)?.customFontFamily).toBe('Songti SC')
    expect((synced.builderSettings as Record<string, unknown>)?.customBaseFontSizePx).toBe(15)

    const ctx = buildStyleContextFromGlobalSettings(synced)
    expect(ctx?.themeColor).toBe('#151515')
    expect(ctx?.fontFamily).toBe('Songti SC')
    expect(ctx?.baseFontSizePx).toBe(15)
  })

  it('ResumeAsuTech 真实渲染纯黑 #151515、单模块 sectionStyles、per-item 字号与自定义模块布局', () => {
    const resume = createSampleResumeData({
      globalSettings: {
        themeColor: '#151515',
        fontFamily: 'PingFang SC',
        baseFontSize: 14,
        sectionStyles: {
          projects: {
            style: 'card',
            accentColor: '#dc2626',
            titleFontSize: 20,
            bodyFontSize: 13,
          },
          custom_certs: {
            style: 'compact',
            accentColor: '#15803d',
          },
        },
        customSectionConfigs: {
          custom_research: { layout: 'text' },
          custom_certs: { layout: 'keyValue' },
        },
      },
    })
    const builderData = toBuilderResumeData(resume)
    const html = renderToStaticMarkup(<ResumeAsuTech data={builderData} />)

    expect(html).toContain('--asu-accent-override:#151515')
    expect(html).toContain('--asu-font-size-override:14px')
    expect(html).toContain('--section-accent:#dc2626')
    expect(html).toContain('--section-title-size:20px')
    expect(html).toContain('--section-body-size:13px')
    // Per-item font sizes applied instead of no-op
    expect(html).toContain('font-size:19px') // schoolNameFontSize
    expect(html).toContain('font-size:18px') // workExperience companyNameFontSize
    expect(html).toContain('font-size:20px') // projectNameFontSize
    expect(html).toContain('font-size:11px') // projectLinkFontSize
    // Custom keyValue & text sections rendered
    expect(html).toContain('模型推理加速论文')
    expect(html).toContain('英语能力')
    expect(html).toContain('口语：')
    expect(html).toContain('7.0')
  })

  it('ResumeAsuVariant (含单栏/侧栏/双栏 asu-02/asu-05/asu-08/asu-15) 均应用覆盖变量并渲染自定义模块', () => {
    const variants: AsuVariantId[] = ['asu-02', 'asu-05', 'asu-08', 'asu-15']
    const resume = createSampleResumeData({
      globalSettings: {
        themeColor: '#151515',
        projectNameFontSize: 21,
        sectionStyles: {
          custom_research: { accentColor: '#151515', style: 'timeline' },
        },
        customSectionConfigs: {
          custom_certs: { layout: 'keyValue' },
        },
      },
    })
    const builderData = toBuilderResumeData(resume)

    for (const variantId of variants) {
      const html = renderToStaticMarkup(
        <ResumeAsuVariant data={builderData} variantId={variantId} />,
      )
      expect(html).toContain('--asu-accent-override:#151515')
      expect(html).toContain('示例大学')
      expect(html).toContain('模型推理加速论文')
      expect(html).toContain('英语能力')
    }
  })

  it('generateHTML 在 asu-tech 与 asu-08 下导出纯黑 #151515、单模块样式、per-item 字号和 custom_*', () => {
    const resume = createSampleResumeData({
      templateId: 'asu-tech',
      templateType: 'html',
      globalSettings: {
        themeColor: '#151515',
        fontFamily: 'Songti SC',
        baseFontSize: 15,
        sectionStyles: {
          experience: { style: 'timeline', accentColor: '#1d4ed8', titleFontSize: 22 },
        },
        customSectionConfigs: {
          custom_certs: { layout: 'keyValue' },
        },
      },
    })

    const asuTechHtml = generateHTML(resume, 'asu-tech', { editable: false })
    expect(asuTechHtml).toContain('--theme-color: #151515;')
    expect(asuTechHtml).not.toContain('border-bottom: 2px solid #2458b8;')
    expect(asuTechHtml).toContain('var(--section-accent, var(--theme-color))')
    expect(asuTechHtml).toContain('section-style-timeline')
    expect(asuTechHtml).toContain('--section-accent:#1d4ed8')
    expect(asuTechHtml).toContain('font-size:19px')
    expect(asuTechHtml).toContain('font-size:20px')
    expect(asuTechHtml).toContain('font-size:11px')
    expect(asuTechHtml).toContain('data-section-id="custom_certs"')
    expect(asuTechHtml).toContain('key-value-grid')
    expect(asuTechHtml).toContain('口语：')

    const asu08Html = generateHTML(resume, 'asu-08', { editable: false })
    expect(asu08Html).toContain('template-asu-variant template-asu-08')
    expect(asu08Html).toContain('--theme-color: #151515;')
  })

  it('per-item 字号 > 单模块 sectionStyles.itemTitleFontSize > 全局 *NameFontSize 优先级生效（不被全局兜底遮蔽）', () => {
    const resume = createSampleResumeData({
      education: [
        {
          id: 'edu-global-override',
          school: 'Section覆盖大学',
          major: '软件工程',
          degree: '本科',
          startDate: '2018.09',
          endDate: '2022.06',
        },
        {
          id: 'edu-item-override',
          school: '条目覆盖大学',
          major: '计算机',
          degree: '硕士',
          startDate: '2022.09',
          endDate: '2025.06',
          schoolNameFontSize: 24,
        },
      ],
      workExperience: [
        {
          id: 'work-section',
          company: 'Section覆盖公司',
          position: '工程师',
          date: '2024 - 至今',
          details: '<ul><li>工作内容</li></ul>',
        },
      ],
      experience: [
        {
          id: 'exp-item',
          company: '条目覆盖实习公司',
          position: '实习生',
          date: '2023.06 - 2023.09',
          details: '<ul><li>实习内容</li></ul>',
          companyNameFontSize: 23,
        },
      ],
      projects: [
        {
          id: 'proj-section',
          name: 'Section覆盖项目',
          role: '作者',
          date: '2024',
          description: '<ul><li>项目内容</li></ul>',
          visible: true,
        },
        {
          id: 'proj-item',
          name: '条目覆盖项目',
          role: '作者',
          date: '2024',
          description: '<ul><li>项目内容</li></ul>',
          visible: true,
          projectNameFontSize: 25,
        },
      ],
      globalSettings: {
        companyNameFontSize: 13,
        schoolNameFontSize: 13,
        projectNameFontSize: 13,
        sectionStyles: {
          education: { itemTitleFontSize: 20 },
          workExperience: { itemTitleFontSize: 19 },
          projects: { itemTitleFontSize: 21 },
        },
      },
    })

    const builderData = toBuilderResumeData(resume)
    const techHtml = renderToStaticMarkup(<ResumeAsuTech data={builderData} />)
    const variantHtml = renderToStaticMarkup(<ResumeAsuVariant data={builderData} variantId="asu-02" />)
    const exportHtml = generateHTML(resume, 'asu-tech', { editable: false })

    for (const output of [techHtml, variantHtml]) {
      expect(output).toContain('font-size:20px') // Section覆盖大学 overrides global 13px
      expect(output).toContain('font-size:24px') // 条目覆盖大学 overrides section 20px
      expect(output).toContain('font-size:19px') // Section覆盖公司 overrides global 13px
      expect(output).toContain('font-size:23px') // 条目覆盖实习公司 overrides section 19px
      expect(output).toContain('font-size:21px') // Section覆盖项目 overrides global 13px
      expect(output).toContain('font-size:25px') // 条目覆盖项目 overrides section 21px
      expect(output).not.toContain('font-size:13px') // global 13px never shadows section override
    }

    expect(exportHtml).toContain('font-size:20px')
    expect(exportHtml).toContain('font-size:24px')
    expect(exportHtml).toContain('font-size:19px')
    expect(exportHtml).toContain('font-size:21px')
    expect(exportHtml).toContain('font-size:25px')
  })
})
