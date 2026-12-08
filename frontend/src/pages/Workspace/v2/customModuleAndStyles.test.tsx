// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Reorder } from 'framer-motion'
import { MemoryRouter } from 'react-router-dom'
import { ResumeProvider } from '@/contexts/ResumeContext'
import LayoutItem from './SidePanel/LayoutItem'
import CustomPanel from './EditPanel/CustomPanel'
import { TemplateTab, FormatTab } from './SidePanel/SettingsDrawer'
import { useResumeData } from './hooks/useResumeData'
import { convertToBackendFormat } from './utils/convertToBackend'
import { DEFAULT_MENU_SECTIONS, type CustomItem, type CustomSectionConfig, type GlobalSettings, type MenuSection, type ResumeData, type SectionStyleOverride } from './types'
import { PLAIN_BLACK_COLOR, withSettingsDefaults } from '../../Builder/settings'
import { buildStyleContextFromGlobalSettings } from '../../Builder/adapter'

vi.mock('./shared/RichEditor', () => ({
  default: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (val: string) => void
    placeholder?: string
  }) => (
    <textarea
      aria-label="富文本编辑区"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}))

vi.mock('../../../services/resumeStorage', async () => {
  const actual = await vi.importActual<typeof import('../../../services/resumeStorage')>('../../../services/resumeStorage')
  return {
    ...actual,
    getCurrentResumeId: () => 'test-resume-id',
    setCurrentResumeId: vi.fn(),
    getResume: vi.fn().mockResolvedValue(null),
  }
})

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function setNativeInputValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value')
  descriptor?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Workspace v2 模块重命名、自定义模块配置、排版设置抽屉与数据持久化', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('app-language', 'zh')
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
  })

  it('LayoutItem 支持内置模块与自定义模块内联重命名并拦截空白标题', async () => {
    let currentSections: MenuSection[] = [
      { id: 'education', title: '教育经历', icon: '🎓', enabled: true, order: 1 },
      { id: 'custom_award_2', title: '竞赛记录', icon: '📌', enabled: true, order: 2 },
    ]
    const updateMenuSections = vi.fn((next: MenuSection[]) => {
      currentSections = next
    })

    const renderList = async () => {
      await act(async () => {
        root = root || createRoot(container)
        root.render(
          <Reorder.Group axis="y" values={currentSections} onReorder={() => {}}>
            {currentSections.map((item) => (
              <LayoutItem
                key={item.id}
                item={item}
                activeSection="education"
                setActiveSection={vi.fn()}
                toggleSectionVisibility={vi.fn()}
                updateMenuSections={updateMenuSections}
                menuSections={currentSections}
              />
            ))}
          </Reorder.Group>,
        )
      })
    }

    await renderList()

    // 1) 重命名内置模块 education -> 学历与科研
    const renameEduBtn = container.querySelector('button[aria-label="重命名 教育经历"]') as HTMLButtonElement
    expect(renameEduBtn).toBeTruthy()
    await act(async () => {
      renameEduBtn.click()
    })

    const eduInput = container.querySelector('input[aria-label="编辑标题 教育经历"]') as HTMLInputElement
    expect(eduInput).toBeTruthy()
    await act(async () => {
      setNativeInputValue(eduInput, '  ')
    })
    const confirmBtn = container.querySelector('button[aria-label="确认"]') as HTMLButtonElement
    await act(async () => {
      confirmBtn.click()
    })
    // 空白不提交修改
    expect(updateMenuSections).not.toHaveBeenCalled()

    // 再次进入编辑，输入合法新标题并用 Enter 确认
    await act(async () => {
      ;(container.querySelector('button[aria-label="重命名 教育经历"]') as HTMLButtonElement).click()
    })
    const eduInput2 = container.querySelector('input[aria-label="编辑标题 教育经历"]') as HTMLInputElement
    await act(async () => {
      setNativeInputValue(eduInput2, '学历与科研')
      eduInput2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })

    expect(updateMenuSections).toHaveBeenCalledTimes(1)
    expect(currentSections.find((s) => s.id === 'education')?.title).toBe('学历与科研')

    // 2) 重命名自定义模块 custom_award_2 -> 技术认证
    await renderList()
    const renameCustomBtn = container.querySelector('button[aria-label="重命名 竞赛记录"]') as HTMLButtonElement
    await act(async () => {
      renameCustomBtn.click()
    })
    const customInput = container.querySelector('input[aria-label="编辑标题 竞赛记录"]') as HTMLInputElement
    await act(async () => {
      setNativeInputValue(customInput, '技术认证')
      ;(container.querySelector('button[aria-label="确认"]') as HTMLButtonElement).click()
    })
    expect(currentSections.find((s) => s.id === 'custom_award_2')?.title).toBe('技术认证')
  })

  it('CustomPanel 支持版式切换（键值/纯文本）、字段配置、自由文本时间和条目上下移动', async () => {
    const items: CustomItem[] = [
      { id: 'c1', title: '英语', subtitle: '雅思 7.5', dateRange: '2024', description: '<p>流利沟通</p>', visible: true },
      { id: 'c2', title: 'AWS SAA', subtitle: '有效', dateRange: '2025', description: '', visible: true },
    ]
    let config: CustomSectionConfig | undefined
    let style: SectionStyleOverride | undefined

    const onUpdateConfig = vi.fn((_id: string, next: CustomSectionConfig) => {
      config = next
    })
    const onUpdateSectionStyle = vi.fn((_id: string, next: SectionStyleOverride | null) => {
      style = next || undefined
    })
    const onReorder = vi.fn()

    const renderPanel = async () => {
      await act(async () => {
        root = root || createRoot(container)
        root.render(
          <CustomPanel
            sectionId="custom_certs"
            items={items}
            onCreate={vi.fn()}
            onUpdate={vi.fn()}
            onDelete={vi.fn()}
            onReorder={onReorder}
            config={config}
            onUpdateConfig={onUpdateConfig}
            sectionStyle={style}
            onUpdateSectionStyle={onUpdateSectionStyle}
          />,
        )
      })
    }

    await renderPanel()

    // 切换版式到 键值属性
    const kvBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === '键值属性')!
    await act(async () => {
      kvBtn.click()
    })
    expect(onUpdateConfig).toHaveBeenCalled()
    expect(config?.layout).toBe('keyValue')

    // 展开字段配置并使用 论文/专利 预设 + 修改时间输入为自由文本
    await renderPanel()
    const toggleCfgBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === '自定义字段/预设')!
    await act(async () => {
      toggleCfgBtn.click()
    })

    const paperPresetBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === '论文/专利')!
    await act(async () => {
      paperPresetBtn.click()
    })
    expect(config?.layout).toBe('structured')
    expect(config?.fields?.find((f) => f.key === 'dateRange')?.inputMode).toBe('text')

    // 验证自由文本输入框可渲染而不是强制日期下拉
    await renderPanel()
    const dateInput = container.querySelector('input[placeholder*="2025"]') as HTMLInputElement
    expect(dateInput).toBeTruthy()

    // 切换时间输入模式回 dateRange 后再切回 text
    const modeSelect = container.querySelector('select[aria-label="时间输入方式"]') as HTMLSelectElement
    expect(modeSelect.value).toBe('text')
    await act(async () => {
      setNativeInputValue(modeSelect, 'dateRange')
    })
    expect(config?.fields?.find((f) => f.key === 'dateRange')?.inputMode).toBe('dateRange')

    // 快捷纯黑配色按钮
    const plainBlackBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === '纯黑')!
    await act(async () => {
      plainBlackBtn.click()
    })
    expect(style?.accentColor).toBe(PLAIN_BLACK_COLOR)

    // 第一条下移按钮
    const moveDownBtns = container.querySelectorAll('button[aria-label="下移条目"]')
    await act(async () => {
      ;(moveDownBtns[0] as HTMLButtonElement).click()
    })
    expect(onReorder).toHaveBeenCalledWith('custom_certs', [items[1], items[0]])
  })

  it.each([
    ['zh', '全局模块标题字号 (px)', '恢复自动标题字号'],
    ['en', 'Section Title Size (px)', 'Reset title size to auto'],
  ])('FormatTab exposes global section sizing and reset in %s', async (locale, label, resetLabel) => {
    localStorage.setItem('app-language', locale)
    let settings: GlobalSettings = { sectionStyles: { education: { titleFontSize: 22 } } }
    const renderTab = async () => {
      await act(async () => {
        root = root || createRoot(container)
        root.render(<FormatTab templateType="html" globalSettings={settings}
          updateGlobalSettings={(patch) => { settings = { ...settings, ...patch } }} />)
      })
    }
    await renderTab()
    expect(container.querySelector('label[for="html-section-title-size"]')?.textContent).toBe(label)
    const input = container.querySelector('#html-section-title-size') as HTMLInputElement
    await act(async () => setNativeInputValue(input, '18.5'))
    expect(settings.headerSize).toBe(18.5)
    await renderTab()
    await act(async () => setNativeInputValue(input, '99'))
    expect(settings.headerSize).toBe(18.5)
    await act(async () => (container.querySelector(`button[aria-label="${resetLabel}"]`) as HTMLButtonElement).click())
    expect(settings.headerSize).toBeUndefined()
    expect(settings.sectionStyles?.education.titleFontSize).toBe(22)
  })

  it('FormattingControls replaces stale global sizes when selecting base and heading scales', async () => {
    let settings: GlobalSettings = {
      baseFontSize: 15, fontSize: 11, headerSize: 18,
      builderSettings: { ...withSettingsDefaults({}), customBaseFontSizePx: 15 },
      sectionStyles: { education: { titleFontSize: 22 } },
    }
    const renderTab = async () => {
      await act(async () => {
        root = root || createRoot(container)
        root.render(<FormatTab templateType="html" globalSettings={settings}
          updateGlobalSettings={(patch) => { settings = { ...settings, ...patch } }} />)
      })
    }
    const chooseLevel = async (label: string, level: string) => {
      const row = Array.from(container.querySelectorAll('span')).find(node => node.textContent === `${label}:`)!.parentElement!
      const button = Array.from(row.querySelectorAll('button')).find(node => node.textContent === level)!
      await act(async () => button.click())
      await renderTab()
    }
    await renderTab()
    await chooseLevel('正文', '5')
    expect(buildStyleContextFromGlobalSettings(settings)?.baseFontSizePx).toBe(16)
    expect(settings.baseFontSize).toBeUndefined()
    expect(settings.fontSize).toBeUndefined()
    await chooseLevel('正文', '3')
    expect(buildStyleContextFromGlobalSettings(settings)?.baseFontSizePx).toBeUndefined()
    await chooseLevel('标题', '5')
    expect(withSettingsDefaults(settings.builderSettings).fontSize.headerScale).toBe(5)
    expect(settings.headerSize).toBeUndefined()
    expect(settings.sectionStyles?.education.titleFontSize).toBe(22)
  })

  it('SettingsDrawer TemplateTab 自由基础模板 与 FormatTab HTML/LaTeX 纯黑及单模块样式覆盖', async () => {
    const onSelectTemplate = vi.fn()
    let gs: GlobalSettings = {
      baseFontSize: 16,
      latexFontSize: 11,
      latexMargin: 'standard',
      latexLineSpacing: 1.0,
    }
    const updateGlobalSettings = vi.fn((patch: Partial<GlobalSettings>) => {
      gs = { ...gs, ...patch }
    })

    const renderTabs = async (mode: 'html' | 'latex') => {
      await act(async () => {
        root = root || createRoot(container)
        root.render(
          <div>
            <TemplateTab
              templateType={mode}
              globalSettings={gs}
              onSelectTemplate={onSelectTemplate}
              updateGlobalSettings={updateGlobalSettings}
            />
            <FormatTab
              templateType={mode}
              globalSettings={gs}
              updateGlobalSettings={updateGlobalSettings}
            />
          </div>,
        )
      })
    }

    // 1) HTML 模式：点击 自由基础模板 + 纯黑 #151515 + 单模块样式卡片
    await renderTabs('html')
    const baseTemplateBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('自由基础模板'),
    )!
    await act(async () => {
      baseTemplateBtn.click()
    })
    expect(onSelectTemplate).toHaveBeenCalledWith({ type: 'html', template: 'asu-tech' })
    expect(gs.themeColor).toBe(PLAIN_BLACK_COLOR)
    expect((gs.builderSettings as Record<string, unknown>)?.presetMode).toBe('custom-base')

    const htmlBlackBtn = container.querySelector('button[aria-label="HTML主题色-纯黑-#151515"]') as HTMLButtonElement
    await act(async () => {
      htmlBlackBtn.click()
    })
    expect(gs.themeColor).toBe('#151515')

    // 单模块样式覆盖默认展开，切换并点击卡片样式
    await renderTabs('html')
    const collapseModuleBtn = container.querySelector('button[aria-label="收起单模块样式"]') as HTMLButtonElement
    expect(collapseModuleBtn).toBeTruthy()
    const cardBtn = container.querySelector('button[aria-label="模块风格-卡片"]') as HTMLButtonElement
    await act(async () => {
      cardBtn.click()
    })
    expect(Object.values(gs.sectionStyles || {})[0]?.style).toBe('card')

    // 2) LaTeX 模式：切换风格预设、中文字体与纯黑强调色
    await renderTabs('latex')
    const latexBlackBtn = container.querySelector('button[aria-label="LaTeX强调色-纯黑-#151515"]') as HTMLButtonElement
    await act(async () => {
      latexBlackBtn.click()
    })
    expect(gs.latexAccentColor).toBe('#151515')

    // 下拉选择现代风格预设与黑体
    const styleDropdown = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('经典学术'),
    )!
    await act(async () => {
      styleDropdown.click()
    })
    const modernOpt = Array.from(container.querySelectorAll('[role="option"]')).find((b) =>
      b.textContent?.includes('现代醒目'),
    ) as HTMLButtonElement
    await act(async () => {
      modernOpt.click()
    })
    expect(gs.latexStylePreset).toBe('modern')

    await renderTabs('latex')
    const fontDropdown = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('默认混排'),
    )!
    await act(async () => {
      fontDropdown.click()
    })
    const sansOpt = Array.from(container.querySelectorAll('[role="option"]')).find((b) =>
      b.textContent?.includes('现代黑体'),
    ) as HTMLButtonElement
    await act(async () => {
      sansOpt.click()
    })
    expect(gs.latexFontFamily).toBe('sans')
  })

  it('useResumeData 的 renameSection / updateSectionStyle / updateCustomSectionConfig / 删除自定义模块清理闭环有效', async () => {
    let hookApi: ReturnType<typeof useResumeData> | null = null
    function Harness() {
      const api = useResumeData()
      hookApi = api
      return <div data-testid="title">{api.resumeData.menuSections[1]?.title}</div>
    }

    await act(async () => {
      root = createRoot(container)
      root.render(
        <MemoryRouter>
          <ResumeProvider>
            <Harness />
          </ResumeProvider>
        </MemoryRouter>,
      )
    })

    expect(hookApi).not.toBeNull()

    await act(async () => {
      hookApi!.renameSection('education', '教育背景与学术')
      hookApi!.updateSectionStyle('projects', { style: 'timeline', accentColor: '#151515' })
      hookApi!.addCustomSection()
    })

    const addedSection = hookApi!.resumeData.menuSections.find(
      (s) => s.id.startsWith('custom_') && s.id !== 'custom_research',
    )
    expect(addedSection).toBeTruthy()
    expect(hookApi!.resumeData.menuSections.find((s) => s.id === 'education')?.title).toBe('教育背景与学术')
    expect(hookApi!.resumeData.globalSettings.sectionStyles?.projects?.style).toBe('timeline')

    // 配置新自定义模块与样式，然后删除该模块确认孤立配置被清理
    const addedId = addedSection!.id
    await act(async () => {
      hookApi!.updateCustomSectionConfig(addedId, { layout: 'keyValue' })
      hookApi!.updateSectionStyle(addedId, { style: 'card' })
    })
    expect(hookApi!.resumeData.globalSettings.customSectionConfigs?.[addedId]?.layout).toBe('keyValue')

    await act(async () => {
      hookApi!.updateMenuSections(hookApi!.resumeData.menuSections.filter((s) => s.id !== addedId))
    })
    expect(hookApi!.resumeData.globalSettings.customSectionConfigs?.[addedId]).toBeUndefined()
    expect(hookApi!.resumeData.globalSettings.sectionStyles?.[addedId]).toBeUndefined()
  })

  it('convertToBackendFormat 保留 extraFields、per-item 字号并同步 globalSettings', () => {
    const resume: ResumeData = {
      id: 'r1',
      title: '测试',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      templateId: 'asu-tech',
      templateType: 'html',
      basic: { name: '张测试', title: '工程师', email: 'a@example.com', phone: '13800000000', location: '北京' },
      education: [
        { id: 'e1', school: '示例大学', major: 'CS', degree: '本科', startDate: '2020.09', endDate: '2024.06', schoolNameFontSize: 18 },
      ],
      experience: [],
      projects: [
        { id: 'p1', name: '项目A', role: '作者', date: '2024', description: 'desc', visible: true, projectNameFontSize: 19, projectLinkFontSize: 11 },
      ],
      openSource: [],
      awards: [],
      customData: {
        custom_certs: [
          {
            id: 'c1',
            title: '语言能力',
            subtitle: '托福 105',
            dateRange: '2024',
            description: '',
            visible: true,
            extraFields: [{ id: 'f1', label: '口语', value: '26' }],
          },
          {
            id: 'c2',
            title: '荣誉',
            subtitle: '国奖',
            dateRange: '2023',
            description: '',
            visible: true,
          },
        ],
      },
      selfEvaluation: '',
      skillContent: '',
      activeSection: 'basic',
      draggingProjectId: null,
      menuSections: DEFAULT_MENU_SECTIONS,
      globalSettings: {
        themeColor: '#151515',
        latexFontFamily: 'sans',
        sectionStyles: { projects: { style: 'card', accentColor: '#151515' } },
      },
    }

    const backend = convertToBackendFormat(resume)
    expect(backend.education[0].schoolNameFontSize).toBe(18)
    expect(backend.projects[0].projectNameFontSize).toBe(19)
    expect(backend.projects[0].projectLinkFontSize).toBe(11)
    expect(backend.customData?.custom_certs?.[0]?.extraFields).toEqual([{ id: 'f1', label: '口语', value: '26' }])
    expect('extraFields' in (backend.customData?.custom_certs?.[1] || {})).toBe(false)
    expect((backend.globalSettings?.builderSettings as Record<string, unknown>)?.customAccentColor).toBe('#151515')
    expect(backend.globalSettings?.latexFontFamily).toBe('sans')
    expect(backend.globalSettings?.sectionStyles?.projects?.style).toBe('card')
  })
})
