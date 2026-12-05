// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuthState = {
  user: { id: 'u_1', username: 'alice', email: 'alice@example.com', credits: 0, plan: 'free' },
  isAuthenticated: true,
  loading: false,
  logout: vi.fn(),
  openModal: vi.fn(),
}

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}))

vi.mock('@/lib/runtimeEnv', () => ({
  getApiBaseUrl: () => 'http://localhost:9000',
  getDirectApiBaseUrl: () => 'http://localhost:9000',
  canUseAdminFeature: () => false,
  useRuntimeFeatures: () => ({
    authEnabled: true,
    agentEnabled: false,
    editorAiEnabled: true,
    loaded: true,
  }),
}))

import { fetchPdfDownloadQuota, recordPdfDownload } from '@/services/api'
import UserMenu from '@/components/UserMenu'
import AccountPage from '@/pages/Account'
import { ExportButton } from '@/pages/Workspace/v2/components/ExportButton'
import { LegalLayout, SUPPORT_EMAIL } from '@/pages/Legal/LegalLayout'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('Issue #84 quota, credits badge, pricing & refund removal', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.setItem('app-language', 'zh')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  it('fetchPdfDownloadQuota and recordPdfDownload are unlimited no-ops with zero network calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await expect(fetchPdfDownloadQuota()).resolves.toEqual({
      limit: null,
      used: 0,
      remaining: null,
      unlimited: true,
    })
    await expect(recordPdfDownload()).resolves.toEqual({
      limit: null,
      used: 0,
      remaining: null,
      unlimited: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('UserMenu renders account link without credit badge or /pricing link', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <UserMenu />
        </MemoryRouter>,
      )
    })

    expect(container.textContent).toContain('alice')
    expect(container.textContent).not.toContain('额度')
    expect(container.querySelector('a[href="/pricing"]')).toBeNull()
  })

  it('AccountPage hides credits, billing placeholder, and /pricing links', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <AccountPage />
        </MemoryRouter>,
      )
    })

    expect(container.textContent).toContain('我的账户')
    expect(container.textContent).not.toContain('剩余额度')
    expect(container.textContent).not.toContain('购买额度')
    expect(container.textContent).not.toContain('支付功能即将开放')
    expect(container.querySelector('a[href="/pricing"]')).toBeNull()
  })

  it('LegalLayout uses non-PII SUPPORT_EMAIL and omits /refund link', async () => {
    expect(SUPPORT_EMAIL).toBe('support@cococv.cn')

    await act(async () => {
      root.render(
        <MemoryRouter>
          <LegalLayout title="测试页" lastUpdated="2026-11-21">
            <div>正文</div>
          </LegalLayout>
        </MemoryRouter>,
      )
    })

    expect(container.querySelector('a[href="/refund"]')).toBeNull()
    expect(container.textContent).not.toContain('退款政策')
  })

  it('ExportButton opens export modal and exports PDF without quota checks', async () => {
    const onDownloadPDF = vi.fn().mockResolvedValue(undefined)
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

    await act(async () => {
      root.render(
        <ExportButton
          resumeData={{ templateType: 'latex' }}
          resumeName="测试简历"
          pdfBlob={blob}
          onDownloadPDF={onDownloadPDF}
        />,
      )
    })

    const openBtn = container.querySelector('button')!
    await act(async () => {
      openBtn.click()
    })

    expect(document.body.textContent).toContain('免费不限次数导出')
    expect(document.body.textContent).not.toContain('剩余')
    expect(document.body.textContent).not.toContain('下载额度')

    const confirmBtn = Array.from(document.body.querySelectorAll('button'))
      .filter((b) => b.textContent?.trim() === '导出')
      .pop()
    expect(confirmBtn).toBeDefined()
    await act(async () => {
      confirmBtn!.click()
      await Promise.resolve()
    })

    expect(onDownloadPDF).toHaveBeenCalledTimes(1)
  })
})
