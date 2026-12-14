// @vitest-environment jsdom

import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ResumeSelector from './ResumeSelector'
import { getAllResumes } from '@/services/resumeStorage'
import type { SavedResume } from '@/services/storage/StorageAdapter'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/services/resumeStorage', () => ({ getAllResumes: vi.fn() }))

const resumes: SavedResume[] = Array.from({ length: 4 }, (_, index) => ({
  id: `resume-${index}`,
  name: `简历 ${index + 1}`,
  alias: index === 0 ? ' 投递前端 ' : undefined,
  data: {} as SavedResume['data'],
  createdAt: new Date(2026, 11, 1).getTime(),
  updatedAt: new Date(2026, 11, 2).getTime(),
}))

function button(container: Element, text: string) {
  return [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text))!
}

function expectModernSurface(container: HTMLElement) {
  const shell = container.firstElementChild!
  expect(shell.classList.contains('rounded-2xl')).toBe(true)
  expect(shell.classList.contains('border-slate-200/90')).toBe(true)
  expect(shell.classList.contains('dark:border-slate-700/80')).toBe(true)
  expect(shell.classList.contains('dark:bg-slate-900')).toBe(true)
  expect(container.innerHTML).not.toMatch(/fresh:|rounded-none|border-black|shadow-\[/)
  for (const action of container.querySelectorAll('button')) {
    expect(action.classList.contains('focus-visible:ring-2')).toBe(true)
  }
}

describe('ResumeSelector', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.mocked(getAllResumes).mockReset().mockResolvedValue(resumes)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  async function render(props: Partial<ComponentProps<typeof ResumeSelector>> = {}) {
    await act(async () => root.render(<ResumeSelector onSelect={vi.fn()} {...props} />))
  }

  it('preserves all entry callbacks and layout notifications', async () => {
    const onCreateResume = vi.fn()
    const onImportResume = vi.fn()
    const onFillCreatePrompt = vi.fn()
    const onCancel = vi.fn()
    const onLayoutChange = vi.fn()
    await render({ onCreateResume, onImportResume, onFillCreatePrompt, onCancel, onLayoutChange })

    act(() => button(container, '对话创建简历').click())
    act(() => button(container, '导入简历').click())
    act(() => button(container, '新建简历').click())
    act(() => button(container, '取消').click())

    expect(onFillCreatePrompt).toHaveBeenCalledTimes(1)
    expect(onImportResume).toHaveBeenCalledTimes(1)
    expect(onCreateResume).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onLayoutChange).toHaveBeenCalled()
    expect(getAllResumes).toHaveBeenCalledTimes(1)
    expectModernSurface(container)
  })

  it('paginates, selects the original resume, and resets after returning to entry', async () => {
    const onSelect = vi.fn()
    const onCancel = vi.fn()
    const onLayoutChange = vi.fn()
    await render({ initialStep: 'existing', onSelect, onCancel, onLayoutChange })
    const pageButton = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!

    expect(container.textContent).toContain('共 4 份简历可选')
    expect(container.textContent).toContain('投递前端')
    expect(container.textContent).toContain('更新于 12/2')
    expect(container.querySelectorAll('h4')).toHaveLength(3)
    expect(pageButton('上一页').disabled).toBe(true)
    onLayoutChange.mockClear()
    act(() => pageButton('下一页').click())
    expect(container.querySelectorAll('h4')).toHaveLength(1)
    expect(pageButton('下一页').disabled).toBe(true)
    expect(pageButton('第 2 页').getAttribute('aria-current')).toBe('page')
    expect(onLayoutChange).toHaveBeenCalled()
    act(() => button(container, '简历 4').click())
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(resumes[3])
    act(() => pageButton('上一页').click())
    expect(pageButton('上一页').disabled).toBe(true)
    act(() => pageButton('第 2 页').click())
    expect(container.textContent).toContain('简历 4')
    expectModernSurface(container)

    act(() => button(container, '返回').click())
    expect(container.textContent).toContain('开始处理简历')
    act(() => button(container, '选择已有').click())
    expect(container.textContent).toContain('简历 1')
    expect(container.textContent).not.toContain('简历 4')
    act(() => button(container, '取消').click())
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('shows a styled loading state until saved resumes arrive', async () => {
    let resolve!: (value: SavedResume[]) => void
    vi.mocked(getAllResumes).mockReturnValue(new Promise((done) => { resolve = done }))
    await render({ initialStep: 'existing' })

    expect(container.querySelector('[role="status"]')?.textContent).toContain('正在加载简历列表...')
    expectModernSurface(container)
    await act(async () => resolve(resumes))
    expect(container.textContent).toContain('选择一份简历')
    expect(container.querySelector('[role="status"]')).toBeNull()
  })

  it('keeps error recovery actions available', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getAllResumes).mockRejectedValue(new Error('offline'))
    const onCreateResume = vi.fn()
    await render({ initialStep: 'existing', onCreateResume })

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('暂时无法读取远端简历列表')
    expectModernSurface(container)
    act(() => button(container, '去新建简历').click())
    expect(onCreateResume).toHaveBeenCalledTimes(1)
    act(() => button(container, '返回').click())
    expect(container.textContent).toContain('开始处理简历')
  })

  it('preserves empty-dialog labels, cancellation, backdrop dismissal, and creation', async () => {
    vi.mocked(getAllResumes).mockResolvedValue([])
    const onCreateResume = vi.fn()
    const onCancel = vi.fn()
    await render({ initialStep: 'existing', onCreateResume, onCancel })

    let dialog = container.querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('当前没有可用简历')
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toContain('还没有检测到已保存简历')
    expectModernSurface(container)
    act(() => button(dialog, '取消').click())
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(onCancel).not.toHaveBeenCalled()
    expect(onCreateResume).not.toHaveBeenCalled()

    act(() => button(container, '选择已有').click())
    dialog = container.querySelector('[role="dialog"]')!
    act(() => dialog.querySelector<HTMLElement>('[aria-hidden="true"]')!.click())
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    act(() => button(container, '选择已有').click())
    dialog = container.querySelector('[role="dialog"]')!
    act(() => button(dialog, '去新建简历').click())
    expect(onCreateResume).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })
})
