// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFPage } from './PDFPage'
import { computeRenderScale, MAX_CANVAS_PIXELS } from './utils/renderScale'

// A4 页面在 scale=1 下的 PDF.js 视口尺寸（595pt x 842pt）
const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842

vi.mock('pdfjs-dist', () => ({}))

vi.mock('./hooks/useTextLayer', () => ({
  useTextLayer: () => ({ textItems: [], loading: false, error: null }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// 永不 resolve 的 render promise：测试全程页面处于「渲染中」，
// 画布尺寸在 render 调用前已同步写入，可直接断言
const createMockPage = () => ({
  getViewport: ({ scale }: { scale: number }) => ({
    width: Math.floor(PAGE_WIDTH * scale),
    height: Math.floor(PAGE_HEIGHT * scale),
  }),
  render: () => ({
    promise: new Promise(() => {}),
    cancel: vi.fn(),
  }),
})

const baseProps = {
  pageNumber: 1,
  pageEdits: [],
  onStartEdit: vi.fn(),
  onUpdateEdit: vi.fn(),
  onFinishEdit: vi.fn(),
  onCancelEdit: vi.fn(),
  onReEdit: vi.fn(),
}

describe('computeRenderScale', () => {
  it('手机缩小预览（scale=0.6, dpr=3）时遵循真实 dpr 按 3x 渲染', () => {
    const { renderScale, pixelRatio } = computeRenderScale(0.6, 3, PAGE_WIDTH, PAGE_HEIGHT)
    expect(pixelRatio).toBe(3)
    expect(renderScale / 0.6).toBe(3)
  })

  it('桌面 dpr=1 时按保底 2x 超采样', () => {
    const { renderScale } = computeRenderScale(1.2, 1, PAGE_WIDTH, PAGE_HEIGHT)
    expect(renderScale / 1.2).toBe(2)
  })

  it('dpr 超过 3 时封顶 3x', () => {
    const { pixelRatio } = computeRenderScale(1, 4, PAGE_WIDTH, PAGE_HEIGHT)
    expect(pixelRatio).toBe(3)
  })

  it('高倍放大（scale=2.0, dpr=3）时命中像素上限防 OOM', () => {
    const { renderScale } = computeRenderScale(2.0, 3, PAGE_WIDTH, PAGE_HEIGHT)
    expect(renderScale).toBeLessThan(2.0 * 3)
    expect(PAGE_WIDTH * renderScale * PAGE_HEIGHT * renderScale).toBeLessThanOrEqual(MAX_CANVAS_PIXELS)
  })
})

describe('PDFPage canvas 分辨率', () => {
  let container: HTMLDivElement
  let root: Root
  const originalDpr = window.devicePixelRatio
  const originalInnerWidth = window.innerWidth

  const setEnv = (dpr: number, innerWidth: number) => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, writable: true, value: dpr })
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: innerWidth })
  }

  const render = async (scale: number) => {
    await act(async () => {
      root.render(
        <PDFPage
          {...baseProps}
          page={createMockPage() as never}
          scale={scale}
        />,
      )
    })
    return container.querySelector('canvas') as HTMLCanvasElement
  }

  beforeEach(() => {
    // jsdom 无 canvas 实现，getContext 返 null 会让组件提前 return；
    // render 行为已被 page mock 接管，这里只需让 context 非空
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    setEnv(originalDpr, originalInnerWidth)
  })

  it('手机 390px + dpr=3 + scale=0.6：画布位图清晰度达到 2x（不再硬锁 1x 发虚）', async () => {
    setEnv(3, 390)
    const canvas = await render(0.6)

    const ratioX = canvas.width / (PAGE_WIDTH * 0.6)
    const ratioY = canvas.height / (PAGE_HEIGHT * 0.6)
    expect(ratioX).toBeGreaterThanOrEqual(2)
    expect(ratioY).toBeGreaterThanOrEqual(2)
    // CSS 展示尺寸仍按 displayViewport（scale）渲染，与文本层坐标对齐
    expect(canvas.style.width).toBe(`${Math.floor(PAGE_WIDTH * 0.6)}px`)
  })

  it('桌面 dpr=1 + scale=1.2：按保底 2x 超采样输出高清位图', async () => {
    setEnv(1, 1440)
    const canvas = await render(1.2)

    const ratioX = canvas.width / (PAGE_WIDTH * 1.2)
    expect(ratioX).toBeGreaterThanOrEqual(1.99)
  })

  it('手机 dpr=3 + scale=2.0：总像素压进 12M 预算防白屏/OOM', async () => {
    setEnv(3, 390)
    const canvas = await render(2.0)

    expect(canvas.width * canvas.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS)
    // 位图倍率被预算压低（理想值是 2.0 * 3 = 6.0），但仍保持超采样不糊
    const ratioX = canvas.width / (PAGE_WIDTH * 2.0)
    expect(ratioX).toBeLessThan(3)
    expect(ratioX).toBeGreaterThan(1.5)
  })
})
