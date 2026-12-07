// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ResumeGeneratedCard } from './ResumeGeneratedCard'
import { ResumeProvider, useResumeContext } from '@/contexts/ResumeContext'
import type { ResumeData } from '@/pages/Workspace/v2/types'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true

const resume: ResumeData = {
  id: 'generated-resume',
  title: '前端工程师',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-01',
  templateId: null,
  basic: { name: '张三', title: '', email: '', phone: '', location: '' },
  workExperience: [
    { id: 'w1', company: '公司一', position: '工程师', date: '', details: '' },
    { id: 'w2', company: '公司二', position: '工程师', date: '', details: '' },
  ],
  experience: [{ id: 'e1', company: '公司三', position: '实习生', date: '', details: '' }],
  projects: [{ id: 'p1', name: '项目一', role: '开发', date: '', description: '', visible: true }],
  education: [{ id: 'edu1', school: '大学', major: '计算机', degree: '本科', startDate: '', endDate: '' }],
  openSource: [],
  awards: [],
  customData: {},
  selfEvaluation: '',
  skillContent: '',
  activeSection: 'basic',
  draggingProjectId: null,
  menuSections: [],
  globalSettings: {},
}

function button(container: HTMLElement, text: string) {
  return [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text))!
}

describe('ResumeGeneratedCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.setItem('app-language', 'zh')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('combines work collections and shows project and education counts', () => {
    act(() => root.render(<ResumeGeneratedCard resume={resume} summary="简历已生成" onDismiss={vi.fn()} />))

    expect(container.textContent).toContain('简历已生成')
    const name = [...container.querySelectorAll('span')].find((item) => item.textContent === '张三')
    expect(name?.classList.contains('rounded-full')).toBe(true)
    expect(container.textContent).not.toContain('导入到编辑器')
    expect(container.textContent).not.toContain('放弃')
    expect(container.textContent).toContain('3 段工作经历')
    expect(container.textContent).toContain('1 个项目')
    expect(container.textContent).toContain('1 段教育经历')
    expect(container.firstElementChild?.classList.contains('rounded-2xl')).toBe(true)
    expect(container.innerHTML).not.toContain('purple-')
  })

  it.each([
    ['workExperience only', { workExperience: resume.workExperience, experience: [] }, '2 段工作经历'],
    ['experience only', { workExperience: undefined, experience: resume.experience }, '1 段工作经历'],
    ['missing collections', { workExperience: undefined, experience: undefined }, null],
  ] as const)('handles %s and hides empty optional counts', (_, work, expected) => {
    const data = { ...resume, ...work, projects: [], education: [] } as ResumeData
    act(() => root.render(<ResumeGeneratedCard resume={data} summary="简历已生成" onDismiss={vi.fn()} />))

    if (expected) expect(container.textContent).toContain(expected)
    else expect(container.textContent).not.toContain('段工作经历')
    expect(container.textContent).not.toContain('个项目')
    expect(container.textContent).not.toContain('段教育经历')
  })

  it('renders English chrome and counts when the locale is en', () => {
    localStorage.setItem('app-language', 'en')
    act(() => root.render(<ResumeGeneratedCard resume={resume} summary="Resume ready" onOpenArtifact={vi.fn()} />))

    expect(container.textContent).toContain('3 work exp')
    expect(container.textContent).toContain('1 projects')
    expect(container.textContent).toContain('1 education')
    expect(button(container, 'View resume')).toBeDefined()
  })

  it('opens the original resume through context without dismissing', () => {
    let imported: ResumeData | null = null
    const onDismiss = vi.fn()
    function ResumeProbe() {
      imported = useResumeContext().resume
      return null
    }
    act(() => root.render(
      <ResumeProvider>
        <ResumeProbe />
        <ResumeGeneratedCard resume={resume} summary="简历已生成" onDismiss={onDismiss} />
      </ResumeProvider>,
    ))
    act(() => button(container, '查看产物').click())

    expect(imported).toBe(resume)
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('closes through the accessible icon without importing into context', () => {
    let imported: ResumeData | null = null
    const onDismiss = vi.fn()
    function ResumeProbe() {
      imported = useResumeContext().resume
      return null
    }
    act(() => root.render(
      <ResumeProvider>
        <ResumeProbe />
        <ResumeGeneratedCard resume={resume} summary="简历已生成" onDismiss={onDismiss} />
      </ResumeProvider>,
    ))
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="关闭产物卡片"]')!.click())

    expect(imported).toBeNull()
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('opens the workspace without dismissing or importing (provider: %s)', (withProvider) => {
    const onOpenArtifact = vi.fn()
    const onDismiss = vi.fn()
    let imported: ResumeData | null = null
    function ResumeProbe() {
      imported = useResumeContext().resume
      return null
    }
    const card = <ResumeGeneratedCard resume={resume} summary="简历已生成" onOpenArtifact={onOpenArtifact} onDismiss={onDismiss} />
    act(() => root.render(withProvider ? <ResumeProvider><ResumeProbe />{card}</ResumeProvider> : card))
    act(() => button(container, '查看产物').click())

    expect(onOpenArtifact).toHaveBeenCalledTimes(1)
    expect(onDismiss).not.toHaveBeenCalled()
    expect(imported).toBeNull()
    for (const action of container.querySelectorAll('button')) {
      expect(action.type).toBe('button')
      expect(action.classList.contains('focus-visible:ring-2')).toBe(true)
    }
  })

  it('allows an open-only card and disables opening when no destination exists', () => {
    const onOpenArtifact = vi.fn()
    act(() => root.render(<ResumeGeneratedCard resume={resume} summary="简历已生成" onOpenArtifact={onOpenArtifact} />))
    expect(container.querySelectorAll('button')).toHaveLength(1)
    act(() => button(container, '查看产物').click())
    expect(onOpenArtifact).toHaveBeenCalledTimes(1)

    act(() => root.render(<ResumeGeneratedCard resume={resume} summary="简历已生成" />))
    expect(button(container, '查看产物').disabled).toBe(true)
    expect(container.querySelector('[aria-label="关闭产物卡片"]')).toBeNull()
  })
})
