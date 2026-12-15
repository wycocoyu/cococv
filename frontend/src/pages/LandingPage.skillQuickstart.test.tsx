// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '@/contexts/LocaleContext'
import { DICTS, type DictKey } from '@/i18n/dict'
import LandingPage from './LandingPage'

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), agentEnabled: true }))

vi.mock('react-router-dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  useNavigate: () => mocks.navigate,
}))
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, logout: vi.fn(), openModal: vi.fn() }),
}))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: false, setTheme: vi.fn() }) }))
vi.mock('@/lib/runtimeEnv', () => ({
  canUseAdminFeature: () => false,
  getDirectApiBaseUrl: () => '',
  useRuntimeFeatures: () => ({ agentEnabled: mocks.agentEnabled, authEnabled: false }),
}))
vi.mock('@/pages/Workspace/v2/components/SkinPickerModal', () => ({ SkinPickerModal: () => null }))
vi.mock('@/pages/Builder/components/TemplateSelector', () => ({ TemplateThumbnail: () => null }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const commands = [
  ['universal', 'mkdir -p ~/.agents/skills && git clone --depth 1 https://github.com/wycocoyu/cococv.git /tmp/cococv && cp -R /tmp/cococv/skills/resume-agent ~/.agents/skills/'],
  ['claude', 'mkdir -p ~/.claude/skills && git clone --depth 1 https://github.com/wycocoyu/cococv.git /tmp/cococv && cp -R /tmp/cococv/skills/resume-agent ~/.claude/skills/'],
  ['codex', 'mkdir -p ~/.codex/skills && git clone --depth 1 https://github.com/wycocoyu/cococv.git /tmp/cococv && cp -R /tmp/cococv/skills/resume-agent ~/.codex/skills/'],
  ['cli', 'pip install "git+https://github.com/wycocoyu/cococv.git" && cococv skill install --harness universal'],
] as const

describe('LandingPage Skill-First quickstart', () => {
  let container: HTMLDivElement
  let root: Root
  const writeText = vi.fn()
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  const execCommandDescriptor = Object.getOwnPropertyDescriptor(document, 'execCommand')

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    mocks.agentEnabled = true
    mocks.navigate.mockReset()
    writeText.mockReset().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ stargazers_count: 123 }) }))
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
      matches: true, addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
    else Reflect.deleteProperty(navigator, 'clipboard')
    if (execCommandDescriptor) Object.defineProperty(document, 'execCommand', execCommandDescriptor)
    else Reflect.deleteProperty(document, 'execCommand')
    localStorage.clear()
    sessionStorage.clear()
  })

  async function render(locale: 'zh' | 'en' = 'en') {
    localStorage.setItem('app-language', locale)
    await act(async () => {
      root.render(<MemoryRouter><LocaleProvider><LandingPage /></LocaleProvider></MemoryRouter>)
    })
  }

  function copyButton(label: string) {
    return container.querySelector<HTMLButtonElement>(`#skills-quickstart button[aria-label="${label}"]`)!
  }

  it.each(commands)('shows the exact %s installation command and selected panel', async (host, command) => {
    await render()
    const tab = container.querySelector<HTMLButtonElement>(`#skills-tab-${host}`)!
    await act(async () => tab.click())
    const panel = container.querySelector('[role="tabpanel"]')!
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id)
    expect(panel.querySelector('code')?.textContent).toBe(command)
    expect(container.querySelectorAll('[role="tab"][aria-selected="true"]')).toHaveLength(1)
  })

  it('supports arrow, Home and End keys with roving tab focus', async () => {
    await render()
    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    tabs[0].focus()
    for (const [key, index] of [['ArrowLeft', 3], ['ArrowRight', 0], ['End', 3], ['Home', 0]] as const) {
      await act(async () => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      })
      expect(document.activeElement).toBe(tabs[index])
      expect(tabs[index].tabIndex).toBe(0)
      expect(tabs[index].getAttribute('aria-selected')).toBe('true')
    }
  })

  it('copies the selected command and briefly confirms success', async () => {
    await render()
    vi.useFakeTimers()
    await act(async () => container.querySelector<HTMLButtonElement>('#skills-tab-cli')!.click())
    const button = copyButton('Copy command')
    await act(async () => button.click())
    expect(writeText).toHaveBeenCalledWith(commands[3][1])
    expect(button.textContent).toBe('Copied')
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(button.textContent).toBe('Copy command')
  })

  it('copies the localized sample prompt independently and clears stale command feedback on tab changes', async () => {
    await render('zh')
    await act(async () => copyButton('复制命令').click())
    await act(async () => container.querySelector<HTMLButtonElement>('#skills-tab-codex')!.click())
    expect(copyButton('复制命令').textContent).toBe('复制命令')
    await act(async () => copyButton('复制示例提示词').click())
    expect(writeText).toHaveBeenLastCalledWith(DICTS.zh['skills.prompt'])
    expect(copyButton('复制示例提示词').textContent).toBe('已复制')
    expect(copyButton('复制命令').textContent).toBe('复制命令')
  })

  it.each(['unavailable', 'rejected'])('falls back when the clipboard is %s and cleans up', async (mode) => {
    await render()
    if (mode === 'unavailable') Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    else writeText.mockRejectedValue(new Error('Permission denied'))
    const execCommand = vi.fn(() => {
      expect(document.querySelector('textarea')?.value).toBe(commands[0][1])
      return true
    })
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
    const button = copyButton('Copy command')
    button.focus()
    await act(async () => button.click())
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(button.textContent).toBe('Copied')
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('offers manual copying without false success if both clipboard methods fail', async () => {
    await render()
    writeText.mockRejectedValue(new Error('Permission denied'))
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
    await act(async () => copyButton('Copy command').click())
    expect(copyButton('Copy command').textContent).toBe('Copy command')
    expect(container.querySelector('#skills-quickstart [role="status"]')?.textContent).toBe(DICTS.en['skills.copyFailed'])
    expect(container.querySelector('code')?.textContent).toBe(commands[0][1])
    expect(document.querySelector('textarea')).toBeNull()
  })

  it.each(['zh', 'en'] as const)('renders complete %s copy, placement and destination links', async (locale) => {
    await render(locale)
    const dict = DICTS[locale]
    const section = container.querySelector('#skills-quickstart')!
    const keys = Object.keys(DICTS.zh).filter((key) => key.startsWith('skills.')) as DictKey[]
    for (const key of keys) {
      expect(Object.hasOwn(dict, key)).toBe(true)
      expect(dict[key].trim()).not.toBe('')
      expect(section.textContent).not.toContain(key)
    }
    expect(section.querySelector('h2')?.textContent).toBe(dict['skills.title'])
    for (const line of dict['skills.prompt'].split('\n')) {
      expect(section.textContent).toContain(line)
    }
    expect(section.textContent).toContain(dict['skills.step3.title'])
    // 三步流程 3 张步骤卡 + 40 秒实拍说明 3 条短列表项
    expect(section.querySelectorAll('ol li')).toHaveLength(6)
    expect(section.querySelectorAll('ol')).toHaveLength(2)
    expect(section.querySelector('a[href="/templates"]')?.textContent).toBe(dict['skills.templates'])
    expect(section.querySelector('a[href="/workspace/new"]')?.textContent).toBe(dict['skills.workspace'])
    expect(section.previousElementSibling?.querySelector('img[src*="latex-example"]')).not.toBeNull()
    expect(section.nextElementSibling?.textContent).toContain(dict['rewrite.title'])
    expect(container.querySelector('a[href="#skills-quickstart"]')?.textContent).toBe(dict['skills.jump'])
    expect(container.textContent).toContain(dict['cap.6.desc'])
  })

  it('embeds the 40-second demo video lazily with caption and GitHub fallback', async () => {
    await render()
    const dict = DICTS.en
    const section = container.querySelector('#skills-quickstart')!
    const video = section.querySelector('video')!
    expect(video.getAttribute('preload')).toBe('metadata')
    expect(video.getAttribute('controls')).not.toBeNull()
    expect(video.getAttribute('playsinline')).not.toBeNull()
    expect(video.getAttribute('src')).toBe('/videos/skill-demo.mp4')
    expect(video.getAttribute('poster')).toBe('/skill-demo-poster.png')
    expect(video.getAttribute('autoplay')).toBeNull()
    expect(section.textContent).toContain(dict['skills.videoTitle'])
    expect(section.textContent).toContain(dict['skills.videoCaption1'])
    expect(section.textContent).toContain(dict['skills.videoCaption2'])
    expect(section.textContent).toContain(dict['skills.videoCaption3'])
    const fallback = Array.from(section.querySelectorAll('a')).find((a) => a.textContent?.includes(dict['skills.videoFallback']))!
    expect(fallback).toBeTruthy()
    expect(fallback.getAttribute('href')).toBe('https://github.com/user-attachments/assets/4422d417-f957-4c53-acce-8214cd19273f')
    expect(fallback.getAttribute('target')).toBe('_blank')
    const guide = Array.from(section.querySelectorAll('a')).find((a) => a.textContent?.includes(dict['skills.githubGuide']))!
    expect(guide).toBeTruthy()
    expect(guide.getAttribute('href')).toBe('https://github.com/wycocoyu/cococv#readme')
  })

  it('shows Pi / WorkBuddy / CLI install hint on the cli host tab', async () => {
    await render()
    await act(async () => container.querySelector<HTMLButtonElement>('#skills-tab-cli')!.click())
    const panel = container.querySelector('[role="tabpanel"]')!
    expect(panel.textContent).toContain(DICTS.en['skills.installPiHint'])
    expect(panel.querySelector('code')?.textContent).toBe(commands[3][1])
  })

  it('preserves hero submission, JD handoff and template navigation', async () => {
    await render()
    const input = container.querySelector<HTMLInputElement>('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'My real experience')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(sessionStorage.getItem('agent_initial_text')).toBe('My real experience')
    expect(mocks.navigate).toHaveBeenCalledWith('/agent/new', { state: { fromHome: expect.any(Number) } })
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
    await act(async () => buttons.find((b) => b.textContent === DICTS.en['landing.stripJd'])!.click())
    expect(sessionStorage.getItem('agent_open_jd_card')).toBe('1')
    await act(async () => buttons.find((b) => b.getAttribute('aria-label') === DICTS.en['nav.templatesTitle'])!.click())
    expect(mocks.navigate).toHaveBeenLastCalledWith('/templates')
  })

  it('keeps quickstart available when the web chat feature is disabled', async () => {
    mocks.agentEnabled = false
    await render()
    expect(container.querySelector('form')).toBeNull()
    expect(container.querySelector('#skills-quickstart')).not.toBeNull()
    expect(container.querySelector('a[href="#skills-quickstart"]')).not.toBeNull()
    const dict = DICTS.en
    // 两条主线承接：工作台 CTA 跳转新建，Skills CTA 错向安装指南
    expect(container.textContent).toContain(dict['landing.laneWorkspaceTitle'])
    expect(container.textContent).toContain(dict['landing.laneSkillsTitle'])
    expect(container.textContent).toContain(dict['landing.laneWorkspaceDesc'])
    expect(container.textContent).toContain(dict['landing.laneSkillsDesc'])
    const start = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === dict['landing.laneWorkspaceCta'])!
    expect(start).toBeTruthy()
    await act(async () => start.click())
    expect(mocks.navigate).toHaveBeenLastCalledWith('/create-new')
    const skillsCta = Array.from(container.querySelectorAll('a[href="#skills-quickstart"]')).find((a) => a.textContent?.includes(dict['landing.laneSkillsCta']))!
    expect(skillsCta).toBeTruthy()
    expect(skillsCta.textContent).toContain(dict['landing.laneSkillsCta'])
    // 隐藏 Agent 后，顶栏与 Hero 不应出现 AI 助手入口
    expect(container.textContent).not.toContain(dict['nav.agent'])
  })
})
