// @vitest-environment jsdom

import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PreviewPanel } from './index'
import type { ResumeData } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../constants/companyLogos', () => ({
  fetchLogos: vi.fn(async () => []),
  onLogosLoaded: vi.fn(() => () => {}),
}))

vi.mock('../constants/schoolLogos', () => ({
  fetchSchoolLogos: vi.fn(async () => []),
}))

vi.mock('../../../../components/PDFEditor', () => ({
  PDFViewerSelector: ({ onNumPagesChange }: { onNumPagesChange?: (n: number) => void }) => {
    useEffect(() => {
      onNumPagesChange?.(3)
    }, [onNumPagesChange])
    return <div data-testid="mock-pdf-viewer" />
  },
}))

vi.mock('../../../Builder/templates/ResumeRenderer', () => ({
  default: () => <div data-testid="mock-html-renderer" />,
}))

vi.mock('../../../Builder/components/PaginatedPreview', () => ({
  PaginatedPreview: () => <div data-testid="mock-paginated-preview" />,
}))

const LATEX_RESUME = {
  templateType: 'latex',
  basic: {
    name: '张三',
    title: '后端开发工程师',
    email: 'test@example.com',
    phone: '13800138000',
    location: '北京',
  },
  education: [],
  workExperience: [],
  experience: [],
  projects: [],
  openSource: [],
  awards: [],
  skillContent: '',
  selfEvaluation: '',
  customData: {},
  menuSections: [],
  globalSettings: {},
} as unknown as ResumeData

describe('PreviewPanel LaTeX PDF preview toolbar', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    localStorage.setItem('app-language', 'zh')
    class MockResizeObserver {
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver)
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders a single floating toolbar with zoom, margin and page count', async () => {
    root = createRoot(container)
    await act(async () => {
      root!.render(
        <PreviewPanel
          resumeData={LATEX_RESUME}
          pdfBlob={new Blob(['%PDF-1.4'], { type: 'application/pdf' })}
          loading={false}
          progress=""
          onRender={vi.fn()}
          onDownload={vi.fn()}
        />,
      )
      await Promise.resolve()
    })

    const byTitle = (title: string) => container.querySelectorAll(`button[title="${title}"]`)

    // Only one set of controls survives: the legacy bottom bar is gone.
    expect(byTitle('缩小')).toHaveLength(1)
    expect(byTitle('放大')).toHaveLength(1)
    expect(byTitle('显示或隐藏页面排版边距辅助线')).toHaveLength(1)

    const toolbar = container.querySelector('div.absolute.bottom-6')
    expect(toolbar).toBeTruthy()

    // Page count lives inside the floating pill, not in a separate footer.
    const pages = toolbar!.querySelector('[data-testid="floating-toolbar-pages"]')
    expect(pages).toBeTruthy()
    expect(pages!.textContent).toContain('共 3 页')

    // The scroll container reserves bottom space so the pill never covers the page.
    const scroller = container.querySelector('[data-testid="mock-pdf-viewer"]')?.closest('div.overflow-auto')
    expect(scroller?.className).toContain('pb-20')
  })
})
