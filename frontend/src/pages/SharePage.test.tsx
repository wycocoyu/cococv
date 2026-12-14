// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockNavigate = vi.fn()
const mockOpenModal = vi.fn()
const mockSaveResume = vi.fn()
const mockSetCurrentResumeId = vi.fn()
const mockToastSuccess = vi.fn()
const mockToastError = vi.fn()
const mockRenderPDFStream = vi.fn()
const mockSaveAs = vi.fn()
let mockIsAuthenticated = false
let mockAuthEnabled = false
let mockAuthLoading = false

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ shareId: 'share_test_1' }),
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    loading: mockAuthLoading,
    openModal: mockOpenModal,
  }),
}))

vi.mock('@/lib/runtimeEnv', () => ({
  getApiBaseUrl: () => 'http://localhost:9000',
  getDirectApiBaseUrl: () => 'http://localhost:9000',
  useRuntimeFeatures: () => ({
    authEnabled: mockAuthEnabled,
    agentEnabled: false,
    editorAiEnabled: true,
    auth_enabled: mockAuthEnabled,
    agent_enabled: false,
    editor_ai_enabled: true,
    loaded: true,
  }),
}))

vi.mock('@/services/resumeStorage', () => ({
  saveResume: (...args: unknown[]) => mockSaveResume(...args),
  setCurrentResumeId: (...args: unknown[]) => mockSetCurrentResumeId(...args),
}))

vi.mock('@/lib/toast', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}))

vi.mock('../components/PDFEditor/PDFViewerSelector', () => ({
  PDFViewerSelector: (props: { scale?: number }) => (
    <div data-testid="pdf-viewer" data-scale={String(props.scale)} />
  ),
}))

vi.mock('file-saver', () => ({
  saveAs: (...args: unknown[]) => mockSaveAs(...args),
}))

vi.mock('../services/api', () => ({
  renderPDFStream: (...args: unknown[]) => mockRenderPDFStream(...args),
}))

import './Workspace/v2/utils/convertToBackend'
import SharePage from './SharePage'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SHARED_PAYLOAD = {
  success: true,
  name: '测试候选人',
  expires_at: '2026-12-01T00:00:00',
  views: 2,
  data: {
    basic: { name: '测试候选人', title: '后端工程师', email: 'a@b.com', phone: '13800138000', location: '深圳' },
    education: [],
    experience: [],
    projects: [],
    openSource: [],
    awards: [],
    customData: {},
    selfEvaluation: '',
    skillContent: '',
    menuSections: [],
    globalSettings: {},
  },
}

describe('SharePage auth toggle & workspace continuation', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.setItem('app-language', 'zh')
    vi.useFakeTimers()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockAuthLoading = false
    mockNavigate.mockReset()
    mockOpenModal.mockReset()
    mockSaveResume.mockReset()
    mockSetCurrentResumeId.mockReset()
    mockToastSuccess.mockReset()
    mockToastError.mockReset()
    mockSaveAs.mockReset()
    mockRenderPDFStream.mockReset()
    mockRenderPDFStream.mockImplementation(() => new Promise(() => {}))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/pdf')) {
          return {
            ok: false,
            status: 404,
            blob: async () => new Blob([], { type: 'application/pdf' }),
          }
        }
        return {
          ok: true,
          status: 200,
          json: async () => SHARED_PAYLOAD,
        }
      })
    )
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('when authEnabled=false, renders PDF preview & downloads directly without login or quota gating', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockSaveResume.mockResolvedValue({ id: 'resume_local_123' })
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await Promise.resolve()
    })

    const buttonsBeforeTimer = Array.from(container.querySelectorAll('button'))
    expect(buttonsBeforeTimer.find((b) => b.textContent?.includes('登录后下载'))).toBeUndefined()
    const localEditBtn = buttonsBeforeTimer.find((b) => b.textContent?.includes('免登录存本机编辑'))
    expect(localEditBtn).toBeDefined()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mockRenderPDFStream).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="pdf-viewer"]')).not.toBeNull()

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('下载 PDF'),
    )
    expect(downloadBtn).toBeDefined()
    expect(downloadBtn!.disabled).toBe(false)

    await act(async () => {
      downloadBtn!.click()
      await Promise.resolve()
    })

    expect(mockOpenModal).not.toHaveBeenCalled()
    expect(mockSaveAs).toHaveBeenCalledTimes(1)

    await act(async () => {
      localEditBtn!.click()
      await Promise.resolve()
    })

    expect(mockSaveResume).toHaveBeenCalledWith(SHARED_PAYLOAD.data)
    expect(mockSetCurrentResumeId).toHaveBeenCalledWith('resume_local_123')
    expect(mockNavigate).toHaveBeenCalledWith('/workspace/resume_local_123')
    expect(mockToastSuccess).toHaveBeenCalled()
  })

  it('when authEnabled=true and unauthenticated, shows login button and gates PDF preview/download', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = true

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mockRenderPDFStream).not.toHaveBeenCalled()
    const buttons = Array.from(container.querySelectorAll('button'))
    const loginBtn = buttons.find((b) => b.textContent?.includes('登录后下载'))
    const downloadBtn = buttons.find((b) => b.textContent?.includes('下载 PDF'))
    expect(loginBtn).toBeDefined()
    expect(downloadBtn?.disabled).toBe(true)

    await act(async () => {
      loginBtn!.click()
    })
    expect(mockOpenModal).toHaveBeenCalledWith('login')
  })

  it('allows authenticated users to import into cloud workspace and download PDF directly without quota gating', async () => {
    mockIsAuthenticated = true
    mockAuthEnabled = true
    mockSaveResume.mockResolvedValue({ id: 'resume_cloud_456' })
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(0)
    })

    const buttons = Array.from(container.querySelectorAll('button'))
    const cloudEditBtn = buttons.find((b) => b.textContent?.includes('导入工作台编辑'))
    const downloadBtn = buttons.find((b) => b.textContent?.includes('下载 PDF'))
    expect(cloudEditBtn).toBeDefined()
    expect(downloadBtn?.disabled).toBe(false)

    await act(async () => {
      downloadBtn!.click()
      await Promise.resolve()
    })
    expect(mockSaveAs).toHaveBeenCalledTimes(1)

    await act(async () => {
      cloudEditBtn!.click()
      await Promise.resolve()
    })

    expect(mockSaveResume).toHaveBeenCalledWith(SHARED_PAYLOAD.data)
    expect(mockSetCurrentResumeId).toHaveBeenCalledWith('resume_cloud_456')
    expect(mockNavigate).toHaveBeenCalledWith('/workspace/resume_cloud_456')
  })

  it('passes zoom scale directly to PDFViewerSelector without CSS transform or maxWidth clipping', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(0)
    })

    const viewer = container.querySelector('[data-testid="pdf-viewer"]') as HTMLElement | null
    expect(viewer).not.toBeNull()
    expect(viewer?.getAttribute('data-scale')).toBe('1')
    expect(viewer?.parentElement?.style.transform).toBe('')
    expect(viewer?.parentElement?.style.maxWidth).toBe('')

    const buttons = Array.from(container.querySelectorAll('button'))
    const zoomOutBtn = buttons.find((b) => b.querySelector('.lucide-zoom-out'))
    expect(zoomOutBtn).toBeDefined()

    await act(async () => {
      zoomOutBtn!.click()
      zoomOutBtn!.click()
    })

    expect(viewer?.getAttribute('data-scale')).toBe('0.8')
  })

  it('serves the cached share PDF endpoint first without ever invoking the SSE stream renderer', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    const cachedBlob = new Blob(['%PDF-1.4-cached'], { type: 'application/pdf' })
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/pdf')) {
        return {
          ok: true,
          status: 200,
          blob: async () => cachedBlob,
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => SHARED_PAYLOAD,
      }
    })
    vi.stubGlobal('fetch', fetchMock)

    await act(async () => {
      root.render(<SharePage />)
    })
    // 不设任何人为延时：零计时器推进即应完成缓存 PDF 加载
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:9000/api/resume/share/share_test_1/pdf',
      expect.objectContaining({ headers: { Accept: 'application/pdf' } }),
    )
    expect(mockRenderPDFStream).not.toHaveBeenCalled()
    expect(container.querySelector('[data-testid="pdf-viewer"]')).not.toBeNull()

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('下载 PDF'),
    )
    expect(downloadBtn?.disabled).toBe(false)
  })

  it('when authEnabled=false, is not blocked by authLoading and still auto-renders the PDF', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockAuthLoading = true
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mockRenderPDFStream).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="pdf-viewer"]')).not.toBeNull()
  })

  it('auto-renders exactly once after stream failure (no infinite retry loop) while manual retry still works', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    // 流式渲染第一次失败，第二次（手动重试）成功
    mockRenderPDFStream
      .mockRejectedValueOnce(new Error('xelatex missing'))
      .mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    // 失败后 pdfLoading 复位但绝不再次自动触发，多轮状态更新后仍只有 1 次调用
    expect(mockRenderPDFStream).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
      await Promise.resolve()
    })
    expect(mockRenderPDFStream).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="pdf-viewer"]')).toBeNull()

    // 手动点击 PDF 按钮仍允许重试，并成功渲染
    const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.querySelector('.lucide-refresh-cw') && !b.textContent?.includes('下载'),
    )
    expect(retryBtn).toBeDefined()
    await act(async () => {
      retryBtn!.click()
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mockRenderPDFStream).toHaveBeenCalledTimes(2)
    expect(container.querySelector('[data-testid="pdf-viewer"]')).not.toBeNull()

    // 成功后保持幂等：不再有额外自动调用
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(mockRenderPDFStream).toHaveBeenCalledTimes(2)
  })

  it('fires the metadata JSON fetch and the direct /pdf prefetch in parallel without awaiting each other', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))

    const callOrder: string[] = []
    const pending = new Map<string, (value: unknown) => void>()
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        callOrder.push(url.endsWith('/pdf') ? 'pdf' : 'json')
        return new Promise((resolve) => {
          pending.set(url, resolve)
        })
      }),
    )

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await Promise.resolve()
    })

    // 两个请求都已在无任何一个 resolve 之前发出（并行而非串行等待）
    expect(callOrder).toContain('json')
    expect(callOrder).toContain('pdf')
    const jsonUrl = 'http://localhost:9000/api/resume/share/share_test_1'
    const pdfUrl = 'http://localhost:9000/api/resume/share/share_test_1/pdf'
    expect(pending.has(jsonUrl)).toBe(true)
    expect(pending.has(pdfUrl)).toBe(true)

    const pdfBlob = new Blob(['%PDF-1.4-cached'], { type: 'application/pdf' })
    await act(async () => {
      pending.get(jsonUrl)!({
        ok: true,
        status: 200,
        json: async () => SHARED_PAYLOAD,
      })
      await Promise.resolve()
    })
    await act(async () => {
      pending.get(pdfUrl)!({
        ok: true,
        status: 200,
        blob: async () => pdfBlob,
      })
      await vi.advanceTimersByTimeAsync(0)
    })

    // /pdf 命中缓存：复用在途 prefetch，不重复发第二次 /pdf，也不走 SSE 流式渲染
    expect(callOrder.filter((x) => x === 'pdf')).toHaveLength(1)
    expect(mockRenderPDFStream).not.toHaveBeenCalled()
    expect(container.querySelector('[data-testid="pdf-viewer"]')).not.toBeNull()
  })

  it('defaults zoom to viewport width on narrow mobile screens but keeps 100% on desktop', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })

    try {
      await act(async () => {
        root.render(<SharePage />)
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })

      const viewer = container.querySelector('[data-testid="pdf-viewer"]') as HTMLElement | null
      expect(viewer).not.toBeNull()
      // (390 - 32) / 595 * 100 = 60.16… → 60
      expect(viewer?.getAttribute('data-scale')).toBe('0.6')
      const zoomLabel = Array.from(container.querySelectorAll('span')).find((s) =>
        /%$/.test(s.textContent || ''),
      )
      expect(zoomLabel?.textContent).toBe('60%')
      // 同一次渲染树重挂载桌面宽度：初始缩放回到 100%
      await act(async () => {
        root.unmount()
      })
      container.remove()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
      container = document.createElement('div')
      document.body.appendChild(container)
      root = createRoot(container)

      await act(async () => {
        root.render(<SharePage />)
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })

      const desktopViewer = container.querySelector('[data-testid="pdf-viewer"]') as HTMLElement | null
      expect(desktopViewer?.getAttribute('data-scale')).toBe('1')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    }
  })

  it('falls back to stream rendering when the cached PDF endpoint errors', async () => {
    mockIsAuthenticated = false
    mockAuthEnabled = false
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/pdf')) {
          throw new Error('network down')
        }
        return {
          ok: true,
          status: 200,
          json: async () => SHARED_PAYLOAD,
        }
      })
    )

    await act(async () => {
      root.render(<SharePage />)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mockRenderPDFStream).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="pdf-viewer"]')).not.toBeNull()
  })
})
