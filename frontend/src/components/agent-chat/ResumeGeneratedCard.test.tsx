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
  return [...container.querySelectorAll('button')].find((item) => item.textContent === text)!
}

describe('ResumeGeneratedCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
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
    expect(container.textContent).toContain('张三')
    expect(container.textContent).toContain('3 段工作经历')
    expect(container.textContent).toContain('1 个项目')
    expect(container.textContent).toContain('1 段教育经历')
    expect(container.firstElementChild?.classList.contains('rounded-2xl')).toBe(true)
    expect(container.innerHTML).not.toContain('purple-')
  })

  it.each([
    ['workExperience only', { workExperience: resume.workExperience, experience: [] }, 2],
    ['experience only', { workExperience: undefined, experience: resume.experience }, 1],
    ['missing collections', { workExperience: undefined, experience: undefined }, 0],
  ] as const)('handles %s and hides empty optional counts', (_, work, expected) => {
    const data = { ...resume, ...work, projects: [], education: [] } as ResumeData
    act(() => root.render(<ResumeGeneratedCard resume={data} summary="简历已生成" onDismiss={vi.fn()} />))

    expect(container.textContent).toContain(`${expected} 段工作经历`)
    expect(container.textContent).not.toContain('个项目')
    expect(container.textContent).not.toContain('段教育经历')
  })

  it('imports the original resume through context and dismisses once', () => {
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
    act(() => button(container, '导入到编辑器').click())

    expect(imported).toBe(resume)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('discards without importing into context', () => {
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
    act(() => button(container, '放弃').click())

    expect(imported).toBeNull()
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('preserves both dismiss actions without a provider', () => {
    const onDismiss = vi.fn()
    act(() => root.render(<ResumeGeneratedCard resume={resume} summary="简历已生成" onDismiss={onDismiss} />))
    act(() => button(container, '导入到编辑器').click())
    expect(onDismiss).toHaveBeenCalledTimes(1)
    act(() => button(container, '放弃').click())
    expect(onDismiss).toHaveBeenCalledTimes(2)
    for (const action of container.querySelectorAll('button')) {
      expect(action.type).toBe('button')
      expect(action.classList.contains('focus-visible:ring-2')).toBe(true)
    }
  })
})
