// @vitest-environment jsdom

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let mockAuthLoading = false

vi.mock('./contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    loading: mockAuthLoading,
  }),
}))

vi.mock('./contexts/ResumeContext', () => ({
  ResumeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

vi.mock('./lib/runtimeEnv', () => ({
  canUseAdminFeature: () => false,
  useRuntimeFeatures: () => ({
    agentEnabled: false,
    authEnabled: false,
    editorAiEnabled: true,
    loaded: true,
  }),
}))

vi.mock('./components/ThemeInit', () => ({
  ThemeInit: () => null,
}))

vi.mock('./components/SkinInit', () => ({
  SkinInit: () => null,
}))

vi.mock('./components/AuthModal', () => ({
  AuthModal: () => null,
}))

vi.mock('./lib/toast', () => ({
  Toaster: () => null,
}))

vi.mock('./lib/confirm', () => ({
  ConfirmHost: () => null,
}))

vi.mock('./pages/ResumeDashboard', () => ({
  default: () => <div data-testid="resume-dashboard" />,
}))

vi.mock('./pages/LandingPage', () => ({
  default: () => <div data-testid="landing-page">CocoCV Landing</div>,
}))

vi.mock('./pages/SharePage', () => ({
  default: () => <div data-testid="share-page">Share Page Content</div>,
}))

vi.mock('./pages/Templates', () => ({
  default: () => <div data-testid="templates-page">Templates Content</div>,
}))

vi.mock('./pages/Workspace/v2', () => ({
  default: () => <div data-testid="workspace-page">Workspace Content</div>,
}))

vi.mock('./pages/AgentChat/CocoChat', () => ({
  default: () => <div data-testid="agent-chat-page">Agent Chat Content</div>,
}))

import App from './App'
import { LATEST_CHANGELOG } from './data/changelog'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

describe('App first-visit modals', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockAuthLoading = false
    localStorage.clear()
    localStorage.setItem('app-language', 'zh')
    window.history.pushState({}, '', '/')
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
  })

  it('does not show the removed BetaNoticeModal on first visit while keeping ChangelogModal intact', async () => {
    await act(async () => {
      root.render(<App />)
    })
    await flushUi()

    expect(container.textContent).toContain('CocoCV Landing')
    expect(container.textContent).toContain('有什么新变化')
    expect(container.textContent).toContain(`v${LATEST_CHANGELOG.version}`)
    expect(container.textContent).not.toContain('当前为 Beta 测试版')
    expect(container.textContent).not.toContain('感谢你愿意陪它一起成长')
    expect(localStorage.getItem('seen_beta_notice')).toBeNull()
  })

  it('renders public /share/:shareId immediately even while auth is still loading', async () => {
    mockAuthLoading = true
    window.history.pushState({}, '', '/share/abc123')

    await act(async () => {
      root.render(<App />)
    })
    await flushUi()

    expect(container.querySelector('[data-testid="share-page"]')).not.toBeNull()
    expect(container.textContent).not.toBe('加载中...')
  })

  it('renders public /templates and / immediately even while auth is still loading', async () => {
    mockAuthLoading = true
    window.history.pushState({}, '', '/templates')

    await act(async () => {
      root.render(<App />)
    })
    await flushUi()
    expect(container.querySelector('[data-testid="templates-page"]')).not.toBeNull()
  })

  it('still gates non-public routes behind global auth loading', async () => {
    mockAuthLoading = true
    window.history.pushState({}, '', '/workspace')

    await act(async () => {
      root.render(<App />)
    })
    await flushUi()

    expect(container.querySelector('[data-testid="workspace-page"]')).toBeNull()
    expect(container.textContent).toContain('加载中...')
  })

  it.each(['/agent/new', '/agent/resume-abc', '/workspace/agent/new', '/workspace/agent/resume-abc'])(
    'redirects hidden web agent route %s to /workspace when agentEnabled is false',
    async (path) => {
      window.history.pushState({}, '', path)

      await act(async () => {
        root.render(<App />)
      })
      await flushUi()

      expect(container.querySelector('[data-testid="agent-chat-page"]')).toBeNull()
      expect(container.querySelector('[data-testid="workspace-page"]')).not.toBeNull()
    },
  )
})
