// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let mockPathname = '/workspace/existing-1'
let mockRouteResumeId: string | undefined = 'existing-1'
let mockSearch = ''

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: mockPathname, search: mockSearch }),
  useParams: () => ({ resumeId: mockRouteResumeId }),
}))

const stableSetResume = vi.fn()
vi.mock('@/contexts/ResumeContext', () => ({
  useResumeContext: () => ({ resume: null, setResume: stableSetResume }),
}))

let mockIsAuthenticated = false
const mockOpenModal = vi.fn()
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    loading: false,
    user: mockIsAuthenticated ? { id: 'user-1', email: 'u@example.com' } : null,
    openModal: mockOpenModal,
  }),
}))

const mockGetResume = vi.fn()
const mockSaveResume = vi.fn()
let mockCurrentId: string | null = null
const mockSetCurrentResumeId = vi.fn((id: string | null) => {
  mockCurrentId = id
})

vi.mock('../../../services/resumeStorage', () => ({
  getResume: (...args: unknown[]) => mockGetResume(...args),
  saveResume: (...args: unknown[]) => mockSaveResume(...args),
  getCurrentResumeId: () => mockCurrentId,
  setCurrentResumeId: (id: string | null) => mockSetCurrentResumeId(id),
}))

vi.mock('@/services/resumeStorage', () => ({
  getResume: (...args: unknown[]) => mockGetResume(...args),
  saveResume: (...args: unknown[]) => mockSaveResume(...args),
  getCurrentResumeId: () => mockCurrentId,
  setCurrentResumeId: (id: string | null) => mockSetCurrentResumeId(id),
}))

const mockRecordPdfDownload = vi.fn()
const mockRenderPDFStream = vi.fn()
const mockRenderPDF = vi.fn()
vi.mock('../../../services/api', () => ({
  recordPdfDownload: (...args: unknown[]) => mockRecordPdfDownload(...args),
  renderPDFStream: (...args: unknown[]) => mockRenderPDFStream(...args),
  renderPDF: (...args: unknown[]) => mockRenderPDF(...args),
}))

vi.mock('@/services/api', () => ({
  recordPdfDownload: (...args: unknown[]) => mockRecordPdfDownload(...args),
  renderPDFStream: (...args: unknown[]) => mockRenderPDFStream(...args),
  renderPDF: (...args: unknown[]) => mockRenderPDF(...args),
}))

const mockSaveAs = vi.fn()
vi.mock('file-saver', () => ({
  saveAs: (...args: unknown[]) => mockSaveAs(...args),
}))

vi.mock('@/lib/toast', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

vi.mock('@/lib/skin', () => ({
  getStoredSkin: () => 'fresh',
}))

vi.mock('@/lib/runtimeEnv', () => ({
  getStoredAuthRole: () => 'user',
  isAuthEnabled: () => false,
}))

vi.mock('@/services/pdfRenderMode', () => ({
  getStoredPDFRenderMode: () => 'local',
  setStoredPDFRenderMode: vi.fn(),
}))

vi.mock('./constants/companyLogos', () => ({
  fetchLogos: vi.fn(async () => []),
  onLogosLoaded: vi.fn(() => () => {}),
  matchCompanyLogo: vi.fn(() => undefined),
}))

vi.mock('./constants/schoolLogos', () => ({
  fetchSchoolLogos: vi.fn(async () => []),
  matchSchoolLogo: vi.fn(() => undefined),
}))

vi.mock('@/pages/WorkspaceLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-workspace-layout">{children}</div>
  ),
}))

vi.mock('./components/SkinPickerModal', () => ({
  default: () => null,
}))

vi.mock('./shared/AIImportModal', () => ({
  default: () => null,
}))

vi.mock('./shared/TranslateDialog', () => ({
  default: () => null,
}))

vi.mock('./shared/HealthCheckDialog', () => ({
  default: () => null,
}))

vi.mock('./EditPreviewLayout', () => ({
  default: (props: {
    resumeData: { basic: { name: string } }
    updateBasicInfo: (data: { name: string }) => void
    handleDownload: () => void
    toolbarActions?: React.ReactNode
  }) => (
    <div data-testid="mock-edit-preview-layout">
      <div data-testid="toolbar-slot">{props.toolbarActions}</div>
      <span data-testid="editor-name">{props.resumeData?.basic?.name || ''}</span>
      <button
        type="button"
        data-testid="edit-name-btn"
        onClick={() => props.updateBasicInfo({ name: '已修改姓名' })}
      >
        edit
      </button>
      <button
        type="button"
        data-testid="edit-second-btn"
        onClick={() => props.updateBasicInfo({ name: '再次修改姓名' })}
      >
        edit-second
      </button>
      <button
        type="button"
        data-testid="revert-name-btn"
        onClick={() => props.updateBasicInfo({ name: '已保存老简历' })}
      >
        revert
      </button>
      <button
        type="button"
        data-testid="download-pdf-btn"
        onClick={() => props.handleDownload()}
      >
        download
      </button>
    </div>
  ),
}))

import WorkspaceV2 from './index'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function dispatchBeforeUnload(): BeforeUnloadEvent {
  const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
  window.dispatchEvent(event)
  return event
}

describe('WorkspaceV2 · beforeunload, /workspace/new reload persistence, & non-blocking PDF download (#110 / #84)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockPathname = '/workspace/existing-1'
    mockRouteResumeId = 'existing-1'
    mockSearch = ''
    mockCurrentId = null
    mockIsAuthenticated = false
    mockGetResume.mockReset()
    mockSaveResume.mockReset()
    mockSetCurrentResumeId.mockClear()
    mockRecordPdfDownload.mockReset()
    mockRenderPDFStream.mockReset()
    mockRenderPDF.mockReset()
    mockSaveAs.mockReset()
    mockRenderPDFStream.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
    window.history.replaceState(null, '', '/workspace/existing-1')
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
    window.history.replaceState(null, '', '/')
  })

  it('does not trigger beforeunload on unmodified /workspace/<id> async load, fires only during pending/saving/error, and clears on saved/idle', async () => {
    let resolveLoad!: (value: unknown) => void
    mockGetResume.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve
        }),
    )

    await act(async () => {
      root.render(<WorkspaceV2 />)
    })

    // While loading (isDataLoaded=false), beforeunload must not fire
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

    // Resolve saved resume whose data differs from DEFAULT_RESUME_TEMPLATE (while saveSuccess === false)
    await act(async () => {
      resolveLoad({
        id: 'existing-1',
        name: '已保存老简历',
        templateType: 'latex',
        data: {
          basic: { name: '已保存老简历', title: '前端专家', email: 'a@b.com', phone: '13900139000', location: '上海' },
          education: [],
          workExperience: [],
          experience: [],
          projects: [],
          openSource: [],
          awards: [],
          customData: {},
          selfEvaluation: '<p>个人总结</p>',
          skillContent: '<p>React</p>',
          menuSections: [{ id: 'basic', title: '基本信息', icon: '👤', enabled: true, order: 0 }],
          globalSettings: {},
          templateType: 'latex',
        },
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="editor-name"]')?.textContent).toBe('已保存老简历')
    // Loaded unmodified resume must NOT trigger beforeunload even though saveSuccess is false
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

    // Edit triggers 'pending' -> beforeunload MUST fire
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="edit-name-btn"]')?.click()
    })
    expect(container.querySelector('[data-testid="editor-name"]')?.textContent).toBe('已修改姓名')
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true)

    // Revert before debounce returns to 'idle' -> beforeunload must clear
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="revert-name-btn"]')?.click()
    })
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

    // Edit again and fail save -> 'error' -> beforeunload MUST fire
    mockSaveResume.mockRejectedValueOnce(new Error('save failed'))
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="edit-name-btn"]')?.click()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true)

    // Trigger in-flight save with a fresh edit -> 'saving' -> beforeunload fires -> resolves to 'saved' -> beforeunload clears
    let resolveSave!: (value: unknown) => void
    mockSaveResume.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve
        }),
    )
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="edit-second-btn"]')?.click()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true)

    await act(async () => {
      resolveSave({ id: 'existing-1', name: '已保存老简历' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)
  })

  it('syncs /workspace/new URL to /workspace/<saved.id> on auto-save so a simulated reload preserves saved data without resetEditorToBlank', async () => {
    mockPathname = '/workspace/new'
    mockRouteResumeId = undefined
    window.history.replaceState(null, '', '/workspace/new')

    let savedRecord: Record<string, unknown> | null = null
    mockSaveResume.mockImplementation(async (data: any) => {
      savedRecord = {
        id: 'resume_saved_99',
        name: data.basic.name,
        templateType: data.templateType,
        data,
      }
      return savedRecord
    })
    mockGetResume.mockImplementation(async (id: string) => (id === 'resume_saved_99' ? savedRecord : null))

    await act(async () => {
      root.render(<WorkspaceV2 />)
      await Promise.resolve()
    })

    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="edit-name-btn"]')?.click()
    })
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })

    expect(mockSaveResume).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/workspace/resume_saved_99')
    expect(container.querySelector('[data-testid="editor-name"]')?.textContent).toBe('已修改姓名')
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

    // Simulate browser reload using the replaced URL path
    act(() => root.unmount())
    mockPathname = window.location.pathname
    mockRouteResumeId = window.location.pathname.split('/').pop()
    root = createRoot(container)

    await act(async () => {
      root.render(<WorkspaceV2 />)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mockGetResume).toHaveBeenCalledWith('resume_saved_99')
    expect(container.querySelector('[data-testid="editor-name"]')?.textContent).toBe('已修改姓名')
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false)
  })

  it('allows authenticated PDF download in usePDFOperations without recordPdfDownload() 403 blocking', async () => {
    mockIsAuthenticated = true
    mockRecordPdfDownload.mockRejectedValue(new Error('403 forbidden'))
    mockGetResume.mockResolvedValue({
      id: 'existing-1',
      name: '王麻子',
      templateType: 'latex',
      data: {
        basic: { name: '王麻子', title: '工程师' },
        education: [],
        workExperience: [],
        experience: [],
        projects: [],
        openSource: [],
        awards: [],
        customData: {},
        selfEvaluation: '',
        skillContent: '',
        menuSections: [{ id: 'basic', title: '基本信息', icon: '👤', enabled: true, order: 0 }],
        globalSettings: {},
        templateType: 'latex',
      },
    })

    await act(async () => {
      root.render(<WorkspaceV2 />)
      await Promise.resolve()
      await Promise.resolve()
    })

    // Trigger initial debounced PDF render (300ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
      await Promise.resolve()
    })
    expect(mockRenderPDFStream).toHaveBeenCalledTimes(1)

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="download-pdf-btn"]')?.click()
      await Promise.resolve()
    })

    expect(mockRecordPdfDownload).not.toHaveBeenCalled()
    expect(mockSaveAs).toHaveBeenCalledTimes(1)
  })
})
