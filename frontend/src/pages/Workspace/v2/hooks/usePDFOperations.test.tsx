// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/services/api', () => ({ renderPDFStream: vi.fn(), renderPDF: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false, openModal: vi.fn() }),
}))
vi.mock('@/services/resumeStorage', () => ({ saveResume: vi.fn(), setCurrentResumeId: vi.fn() }))
vi.mock('file-saver', () => ({ saveAs: vi.fn() }))

import { renderPDF, renderPDFStream } from '@/services/api'
import { usePDFOperations } from './usePDFOperations'
import type { ResumeData } from '../types'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const resumeData = {
  basic: { name: '张三', title: '工程师', phone: '', email: '', location: '' },
  selfEvaluation: '',
  skillContent: '',
  experience: [],
  workExperience: [],
  projects: [],
  openSource: [],
  awards: [],
  education: [],
  customData: {},
  menuSections: [],
  globalSettings: {},
} as unknown as ResumeData

describe('usePDFOperations', () => {
  let container: HTMLDivElement
  let root: Root
  let operations: ReturnType<typeof usePDFOperations>

  function Probe() {
    operations = usePDFOperations({ resumeData, currentResumeId: null, setCurrentId: vi.fn() })
    return null
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('app-language', 'zh')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<Probe />))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  it('skips the redundant fallback render when the server has no LaTeX compiler', async () => {
    vi.mocked(renderPDFStream).mockRejectedValue(new Error('  eval "$(/usr/libexec/path_helper)"'))

    await act(async () => { await operations.handleRender() })

    expect(renderPDF).not.toHaveBeenCalled()
    expect(operations.renderError).toBe('当前环境未安装 PDF 编译引擎（XeLaTeX），可点击上方「HTML 实时」切换实时预览与导出。')
    expect(operations.renderError).not.toContain('apt-get')
    expect(operations.loading).toBe(false)
  })

  it('still falls back to the plain render for unrelated stream failures', async () => {
    vi.mocked(renderPDFStream).mockRejectedValue(new Error('network down'))
    vi.mocked(renderPDF).mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }))

    await act(async () => { await operations.handleRender() })

    expect(renderPDF).toHaveBeenCalledTimes(1)
    expect(operations.renderError).toBeNull()
    expect(operations.pdfBlob).toBeInstanceOf(Blob)
  })

  it('reports the English guidance when the locale is en', async () => {
    localStorage.setItem('app-language', 'en')
    vi.mocked(renderPDFStream).mockRejectedValue(new Error('xelatex not found'))

    await act(async () => { await operations.handleRender() })

    expect(renderPDF).not.toHaveBeenCalled()
    expect(operations.renderError).toBe('PDF compiler unavailable on this server. Switch to HTML Live above for instant preview and export.')
  })
})
