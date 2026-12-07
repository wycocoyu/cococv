// @vitest-environment jsdom

import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_RESUME_TEMPLATE } from '@/data/defaultTemplate'
import type { ResumeData } from '@/pages/Workspace/v2/types'
import { saveResume } from '@/services/resumeStorage'
import { toast } from '@/lib/toast'
import { ResumeProvider, useResumeContext, type PendingPatch } from './ResumeContext'

vi.mock('@/services/resumeStorage', () => ({ saveResume: vi.fn() }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn() } }))

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true

function patch(id: string, path = 'basic.name', value = id): Omit<PendingPatch, 'status'> {
  return {
    patch_id: id,
    message_id: 'current',
    paths: [path],
    before: { _raw: 'untrusted backend before value' },
    after: { _raw: value },
    summary: `Update ${path}`,
    operation: 'update',
  }
}

describe('ResumeContext', () => {
  let root: Root
  let container: HTMLDivElement
  let ctx: ReturnType<typeof useResumeContext>
  let original: ResumeData

  function Consumer() {
    ctx = useResumeContext()
    return null
  }

  beforeEach(() => {
    vi.clearAllMocks()
    original = { ...structuredClone(DEFAULT_RESUME_TEMPLATE), id: 'resume-1' }
    vi.mocked(saveResume).mockResolvedValue({
      id: original.id, name: original.title, data: original, createdAt: 0, updatedAt: 0,
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<StrictMode><ResumeProvider><Consumer /></ResumeProvider></StrictMode>))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  function toastUndo() {
    const calls = vi.mocked(toast.success).mock.calls
    const undo = calls[calls.length - 1]?.[1]?.action?.onClick
    expect(undo).toBeTypeOf('function')
    return undo!
  }

  it('applies same-tick incoming bursts to the latest resume without saving or pending cards', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000)
    act(() => {
      ctx.setResume(original)
      ctx.receiveAppliedPatch(patch('first'))
      ctx.receiveAppliedPatch(patch('second', 'basic.email', 'new@example.com'))
      ctx.receiveAppliedPatch(patch('third'))
    })
    expect(ctx.resume?.basic).toEqual({ ...original.basic, name: 'third', email: 'new@example.com' })
    expect(original.basic.name).toBe(DEFAULT_RESUME_TEMPLATE.basic.name)
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['applied', 'applied', 'applied'])
    expect(ctx.patchAppliedAt).toBe(3)
    expect(saveResume).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('deduplicates incoming patch ids in a burst, across renders, and after undo', () => {
    const incoming = patch('delete')
    incoming.paths = ['experience[0]']
    incoming.operation = 'delete'
    incoming.after = {}
    act(() => {
      ctx.setResume(original)
      ctx.receiveAppliedPatch(incoming)
      ctx.receiveAppliedPatch(incoming)
    })
    act(() => ctx.receiveAppliedPatch(incoming))
    expect(ctx.resume?.experience).toEqual(original.experience.slice(1))
    expect(ctx.pendingPatches).toHaveLength(1)
    expect(ctx.patchAppliedAt).toBe(1)
    act(() => ctx.undoPatch('delete'))
    act(() => ctx.receiveAppliedPatch(incoming))
    expect(ctx.resume).toEqual(original)
    expect(ctx.pendingPatches[0].status).toBe('undone')
    expect(ctx.patchAppliedAt).toBe(2)
    expect(saveResume).toHaveBeenCalledTimes(1)
  })

  it('only undoes matching snapshots, then permits undoing the preceding patch', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000)
    act(() => {
      ctx.setResume(original)
      ctx.receiveAppliedPatch(patch('first'))
      ctx.receiveAppliedPatch(patch('second', 'basic.email', 'new@example.com'))
    })
    expect(ctx.canUndoPatch('first')).toBe(false)
    expect(ctx.canUndoPatch('second')).toBe(true)
    expect(ctx.canUndoPatch('missing')).toBe(false)
    act(() => ctx.undoPatch('first'))
    expect(ctx.resume?.basic.email).toBe('new@example.com')
    expect(ctx.patchAppliedAt).toBe(2)
    expect(saveResume).not.toHaveBeenCalled()

    act(() => {
      ctx.undoPatch('second')
      expect(ctx.canUndoPatch('first')).toBe(true)
      ctx.undoPatch('first')
    })
    expect(ctx.resume).toEqual(original)
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['undone', 'undone'])
    expect(ctx.canUndoPatch('first')).toBe(false)
    expect(ctx.patchAppliedAt).toBe(4)
    expect(saveResume).toHaveBeenNthCalledWith(1, {
      ...original, basic: { ...original.basic, name: 'first' },
    }, original.id)
    expect(saveResume).toHaveBeenNthCalledWith(2, original, original.id)
    act(() => ctx.undoPatch('first'))
    expect(saveResume).toHaveBeenCalledTimes(2)
  })

  it('keeps snapshots through UI synchronization but never overwrites unrelated edits or another resume', () => {
    act(() => {
      ctx.setResume(original)
      ctx.receiveAppliedPatch(patch('first'))
    })
    const applied = ctx.resume!
    act(() => ctx.setResume(applied))
    expect(ctx.canUndoPatch('first')).toBe(true)
    act(() => ctx.setResume(structuredClone(applied)))
    expect(ctx.canUndoPatch('first')).toBe(true)

    const edited = { ...applied, skillContent: 'Manual edit after patch' }
    act(() => {
      ctx.setResume(edited)
      expect(ctx.canUndoPatch('first')).toBe(false)
      ctx.undoPatch('first')
    })
    expect(ctx.resume).toEqual(edited)
    act(() => {
      ctx.setResume({ ...applied, id: 'another-resume' })
      ctx.undoPatch('first')
    })
    expect(ctx.canUndoPatch('first')).toBe(false)
    expect(ctx.resume?.id).toBe('another-resume')
    expect(ctx.pendingPatches[0].status).toBe('applied')
    expect(ctx.patchAppliedAt).toBe(1)
    expect(saveResume).not.toHaveBeenCalled()
  })

  it('restores complete array snapshots for additions and inferred deletions', () => {
    const added = { id: 'new', company: 'New company', position: 'Engineer', date: '', details: 'Work', visible: true }
    act(() => {
      ctx.setResume(original)
      ctx.receiveAppliedPatch({
        ...patch('add'), operation: 'add', paths: [`experience[${original.experience.length}]`],
        after: { _raw: JSON.stringify(added) },
      })
      ctx.receiveAppliedPatch({
        ...patch('delete'), operation: undefined, summary: '删除了经历',
        paths: ['experience[0]'], after: {},
      })
    })
    expect(ctx.resume?.experience).toEqual([...original.experience.slice(1), added])
    act(() => ctx.undoPatch('delete'))
    expect(ctx.resume?.experience).toEqual([...original.experience, added])
    act(() => ctx.undoPatch('add'))
    expect(ctx.resume).toEqual(original)
    expect(saveResume).toHaveBeenCalledTimes(2)
  })

  it('captures actual before data independently of later mutation of the input resume', () => {
    const expected = structuredClone(original)
    act(() => {
      ctx.setResume(original)
      ctx.receiveAppliedPatch(patch('first'))
    })
    original.basic.name = 'Changed outside context'
    act(() => ctx.undoPatch('first'))
    expect(ctx.resume).toEqual(expected)
  })

  it.each(['clear', 'restore'] as const)('%s removes undo snapshots and disables stale toast actions', (method) => {
    act(() => {
      ctx.setResume(original)
      ctx.pushPatch(patch('first'))
      ctx.applyPatch('first')
    })
    const undo = toastUndo()
    const applied = ctx.resume
    const historical = ctx.pendingPatches
    vi.mocked(saveResume).mockClear()
    act(() => {
      if (method === 'clear') ctx.clearAllPatches()
      else ctx.restorePatches(historical)
    })
    expect(ctx.canUndoPatch('first')).toBe(false)
    act(() => {
      ctx.undoPatch('first')
      undo()
    })
    expect(ctx.resume).toEqual(applied)
    expect(ctx.pendingPatches).toEqual(method === 'clear' ? [] : historical)
    expect(saveResume).not.toHaveBeenCalled()
  })

  it('keeps legacy batches pending until apply, saves once, and safely undoes the entire batch once', () => {
    act(() => {
      ctx.setResume(original)
      ctx.pushPatch(patch('first'))
      ctx.pushPatch(patch('second', 'basic.email', 'new@example.com'))
    })
    expect(ctx.resume).toEqual(original)
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['pending', 'pending'])
    expect(saveResume).not.toHaveBeenCalled()
    act(() => {
      ctx.applyPatches(['first', 'second', 'first', 'missing'])
      ctx.applyPatches(['first', 'second'])
    })
    expect(ctx.resume?.basic).toEqual({ ...original.basic, name: 'first', email: 'new@example.com' })
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['applied', 'applied'])
    expect(saveResume).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(ctx.patchAppliedAt).toBe(1)
    const undo = toastUndo()
    act(() => undo())
    expect(ctx.resume).toEqual(original)
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['undone', 'undone'])
    expect(ctx.patchAppliedAt).toBe(2)
    expect(saveResume).toHaveBeenCalledTimes(2)
    act(() => undo())
    expect(saveResume).toHaveBeenCalledTimes(2)
  })

  it('prevents stale legacy toast undo from discarding later edits', () => {
    act(() => {
      ctx.setResume(original)
      ctx.pushPatch(patch('legacy'))
      ctx.applyPatch('legacy')
    })
    const undo = toastUndo()
    act(() => ctx.receiveAppliedPatch(patch('later')))
    act(() => undo())
    expect(ctx.resume?.basic.name).toBe('later')
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['applied', 'applied'])
    expect(saveResume).toHaveBeenCalledTimes(1)
    act(() => ctx.undoPatch('later'))
    act(() => undo())
    expect(ctx.resume).toEqual(original)
    expect(saveResume).toHaveBeenCalledTimes(3)
  })

  it('preserves reject, supersede, rebind, and restored legacy pending apply behavior', () => {
    act(() => {
      ctx.setResume(original)
      ctx.restorePatches([
        { ...patch('rejected'), status: 'pending' },
        { ...patch('skipped'), status: 'pending' },
        { ...patch('historical'), status: 'applied' },
        { ...patch('restored'), status: 'pending' },
      ])
      ctx.rejectPatch('rejected')
      ctx.applyPatch('restored')
      ctx.supersedePendingPatches()
      ctx.rebindCurrentPatches('message-final')
    })
    expect(ctx.pendingPatches.map(p => p.status)).toEqual(['rejected', 'superseded', 'applied', 'applied'])
    expect(ctx.pendingPatches.every(p => p.message_id === 'message-final')).toBe(true)
    expect(ctx.canUndoPatch('historical')).toBe(false)
    expect(ctx.canUndoPatch('restored')).toBe(true)
    expect(ctx.resume?.basic.name).toBe('restored')
    expect(saveResume).toHaveBeenCalledTimes(1)
  })

  it('does not mark legacy patches applied or persist when no resume is loaded', () => {
    act(() => {
      ctx.pushPatch(patch('first'))
      ctx.applyPatch('first')
    })
    expect(ctx.resume).toBeNull()
    expect(ctx.pendingPatches[0].status).toBe('pending')
    expect(ctx.patchAppliedAt).toBe(0)
    expect(saveResume).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })
})
