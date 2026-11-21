// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResumeData } from '../types'

const mockSaveResume = vi.fn()
const mockSetCurrentResumeId = vi.fn()
const mockToastError = vi.fn()

vi.mock('../../../../services/resumeStorage', () => ({
  saveResume: (...args: unknown[]) => mockSaveResume(...args),
  setCurrentResumeId: (...args: unknown[]) => mockSetCurrentResumeId(...args),
}))

vi.mock('@/lib/toast', () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: vi.fn(),
  },
}))

import { useAutoSaveResume, type AutoSaveStatus } from './useAutoSaveResume'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeResume(name = '张三', title = '后端工程师'): ResumeData {
  return {
    id: 'draft-1',
    title: '我的简历',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    templateId: null,
    templateType: 'latex',
    basic: {
      name,
      title,
      email: 'zhangsan@example.com',
      phone: '13800138000',
      location: '北京',
    },
    education: [],
    workExperience: [],
    experience: [],
    projects: [],
    openSource: [],
    awards: [],
    customData: {},
    selfEvaluation: '',
    skillContent: '',
    activeSection: 'basic',
    draggingProjectId: null,
    menuSections: [{ id: 'basic', title: '基本信息', icon: '👤', enabled: true, order: 0 }],
    globalSettings: {},
  } as unknown as ResumeData
}

interface Snapshot {
  saveStatus: AutoSaveStatus
  saveError: string | null
  saveNow: () => Promise<void>
}

function Harness(props: {
  resumeData: ResumeData
  currentResumeId: string | null
  routeResumeId?: string
  routePathname?: string
  isDataLoaded: boolean
  setCurrentId: (id: string | null) => void
  onState: (s: Snapshot) => void
}) {
  const { onState, ...hookProps } = props
  const result = useAutoSaveResume(hookProps)
  onState(result)
  return null
}

describe('useAutoSaveResume · /workspace/new URL sync & status lifecycle (#110)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockSaveResume.mockReset()
    mockSetCurrentResumeId.mockReset()
    mockToastError.mockReset()
    window.history.replaceState(null, '', '/workspace/new')
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
    window.history.replaceState(null, '', '/')
  })

  it('replaces /workspace/new URL to /workspace/<saved.id> on first auto-save without overwriting state or looping', async () => {
    let latest!: Snapshot
    let currentId: string | null = null
    const setCurrentId = vi.fn((id: string | null) => {
      currentId = id
    })
    mockSaveResume.mockResolvedValue({ id: 'resume_new_123', name: '李四' })

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('张三')}
          currentResumeId={currentId}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })
    expect(latest.saveStatus).toBe('idle')
    expect(window.location.pathname).toBe('/workspace/new')

    // User edits resume name
    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('李四')}
          currentResumeId={currentId}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })
    expect(latest.saveStatus).toBe('pending')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })

    expect(mockSaveResume).toHaveBeenCalledTimes(1)
    expect(mockSaveResume).toHaveBeenCalledWith(expect.objectContaining({ basic: expect.objectContaining({ name: '李四' }) }), undefined)
    expect(setCurrentId).toHaveBeenCalledWith('resume_new_123')
    expect(mockSetCurrentResumeId).toHaveBeenCalledWith('resume_new_123')
    expect(window.location.pathname).toBe('/workspace/resume_new_123')
    expect(latest.saveStatus).toBe('saved')

    // Subsequent edit updates existing resume_new_123 instead of creating another
    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('李四', '架构师')}
          currentResumeId={currentId}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })
    expect(latest.saveStatus).toBe('pending')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })

    expect(mockSaveResume).toHaveBeenCalledTimes(2)
    expect(mockSaveResume).toHaveBeenLastCalledWith(
      expect.objectContaining({ basic: expect.objectContaining({ title: '架构师' }) }),
      'resume_new_123',
    )
    expect(window.location.pathname).toBe('/workspace/resume_new_123')
    expect(latest.saveStatus).toBe('saved')
  })

  it('does not replace URL when initial save on /workspace/new fails', async () => {
    let latest!: Snapshot
    const setCurrentId = vi.fn()
    mockSaveResume.mockRejectedValue(new Error('network down'))

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('张三')}
          currentResumeId={null}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('王五')}
          currentResumeId={null}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })

    expect(latest.saveStatus).toBe('error')
    expect(latest.saveError).toBe('network down')
    expect(window.location.pathname).toBe('/workspace/new')
    expect(setCurrentId).not.toHaveBeenCalled()
  })

  it('keeps saveStatus pending and follows up with PUT when edits occur while creation save is in-flight', async () => {
    let latest!: Snapshot
    let currentId: string | null = null
    const setCurrentId = vi.fn((id: string | null) => {
      currentId = id
    })

    let resolveFirst!: (value: { id: string }) => void
    mockSaveResume
      .mockImplementationOnce(
        () =>
          new Promise<{ id: string }>((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockResolvedValueOnce({ id: 'resume_race_1' })

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('A')}
          currentResumeId={currentId}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('AB')}
          currentResumeId={currentId}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })

    // Fire first save
    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })
    expect(latest.saveStatus).toBe('saving')
    expect(mockSaveResume).toHaveBeenCalledTimes(1)

    // User keeps editing while first save is still in-flight
    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('ABC')}
          currentResumeId={currentId}
          routePathname="/workspace/new"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })

    // First save resolves
    await act(async () => {
      resolveFirst({ id: 'resume_race_1' })
      await Promise.resolve()
    })

    expect(window.location.pathname).toBe('/workspace/resume_race_1')
    expect(latest.saveStatus).toBe('pending')

    // Second debounced save updates existing id rather than creating a duplicate
    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })
    expect(mockSaveResume).toHaveBeenCalledTimes(2)
    expect(mockSaveResume).toHaveBeenLastCalledWith(
      expect.objectContaining({ basic: expect.objectContaining({ name: 'ABC' }) }),
      'resume_race_1',
    )
    expect(latest.saveStatus).toBe('saved')
  })

  it('returns to idle when edit is reverted before auto-save fires, and leaves existing route URL untouched', async () => {
    let latest!: Snapshot
    const setCurrentId = vi.fn()
    const replaceSpy = vi.spyOn(window.history, 'replaceState')
    window.history.replaceState(null, '', '/workspace/existing-9')
    replaceSpy.mockClear()

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('原名')}
          currentResumeId="existing-9"
          routeResumeId="existing-9"
          routePathname="/workspace/existing-9"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })
    expect(latest.saveStatus).toBe('idle')

    // Edit then revert
    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('临时改动')}
          currentResumeId="existing-9"
          routeResumeId="existing-9"
          routePathname="/workspace/existing-9"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })
    expect(latest.saveStatus).toBe('pending')

    await act(async () => {
      root.render(
        <Harness
          resumeData={makeResume('原名')}
          currentResumeId="existing-9"
          routeResumeId="existing-9"
          routePathname="/workspace/existing-9"
          isDataLoaded={true}
          setCurrentId={setCurrentId}
          onState={(s) => (latest = s)}
        />,
      )
    })
    expect(latest.saveStatus).toBe('idle')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(mockSaveResume).not.toHaveBeenCalled()
    expect(replaceSpy).not.toHaveBeenCalled()
  })
})
