// @vitest-environment jsdom

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: null,
    loading: false,
    logout: vi.fn(),
    openModal: vi.fn(),
  }),
}))

vi.mock('@/pages/WorkspaceLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <div data-testid="workspace-layout">{children}</div>,
}))

vi.mock('@/pages/Builder/templates/ResumeRenderer', () => ({
  default: () => <div data-testid="mock-renderer" />,
}))

import { LocaleProvider } from '@/contexts/LocaleContext'
import { DICTS } from '@/i18n/dict'
import { setLocale } from '@/lib/i18n'
import { SKINS, setStoredSkin } from '@/lib/skin'
import CreateNew from '@/pages/CreateNew'
import Terms from '@/pages/Legal/Terms'
import Privacy from '@/pages/Legal/Privacy'
import Changelog from '@/pages/Changelog'
import TemplatesPage from '@/pages/Templates'
import { SkinPickerModal } from '@/pages/Workspace/v2/components/SkinPickerModal'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('Pages i18n, anti-hype copy & skin support', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-skin')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    localStorage.clear()
    document.documentElement.removeAttribute('data-skin')
  })

  it('keeps Landing FAQ copy grounded without hype or guarantee claims in zh and en', () => {
    expect(DICTS.zh['faq.q1']).toBe('收费吗？')
    expect(DICTS.zh['faq.a1']).toContain('27 套模板')
    expect(DICTS.zh['faq.a4']).not.toContain('仅供参考')
    expect(DICTS.en['faq.a1']).toContain('27 templates')
    expect(DICTS.en['faq.a4']).toContain('draft')
  })

  it('renders TemplatesPage in English when locale is en', async () => {
    localStorage.setItem('app-language', 'en')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <TemplatesPage />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(container.textContent).toContain('Pick a template and start writing')
    expect(container.textContent).toContain('All templates')
    expect(container.textContent).toContain('Try online')
    expect(container.textContent).toContain('Copy prompt')
  })

  it('renders CreateNew with ed-canvas skin support and zh/en copy without hype', async () => {
    localStorage.setItem('app-language', 'zh')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <CreateNew />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.querySelector('.ed-canvas')).not.toBeNull()
    expect(container.textContent).toContain('从哪里开始')
    expect(container.textContent).not.toContain('永久使用')
    expect(container.textContent).not.toContain('专业简历')

    await act(async () => {
      setLocale('en')
    })
    expect(container.textContent).toContain('Where to start')
    expect(container.textContent).toContain('Import from file')
    expect(container.textContent).toContain('Start with chat')
  })

  it('renders Terms, Privacy, and Changelog in English with ed-canvas', async () => {
    localStorage.setItem('app-language', 'en')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <Terms />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.querySelector('.ed-canvas')).not.toBeNull()
    expect(container.textContent).toContain('Terms of Service')
    expect(container.textContent).toContain('1. About the service')

    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <Privacy />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.textContent).toContain('Privacy Policy')
    expect(container.textContent).toContain('2. Information we collect')

    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <Changelog />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.textContent).toContain('Changelog')
    expect(container.textContent).toContain('Added')
  })

  it('renders all 5 skins in SkinPickerModal in English and updates data-skin attribute', async () => {
    localStorage.setItem('app-language', 'en')
    const onPicked = vi.fn()
    await act(async () => {
      root.render(
        <LocaleProvider>
          <SkinPickerModal open={true} onPicked={onPicked} />
        </LocaleProvider>,
      )
    })

    expect(SKINS).toHaveLength(5)
    expect(document.body.textContent).toContain('Interface skin')
    expect(document.body.textContent).toContain('Draft')
    expect(document.body.textContent).toContain('Ink Night')
    expect(document.body.textContent).toContain('Aurora')

    const draftBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Draft'),
    ) as HTMLButtonElement
    await act(async () => {
      draftBtn.click()
    })
    expect(document.documentElement.getAttribute('data-skin')).toBe('draft')
    expect(onPicked).toHaveBeenCalledWith('draft')

    setStoredSkin('ink')
    expect(document.documentElement.getAttribute('data-skin')).toBe('ink')
  })
})
