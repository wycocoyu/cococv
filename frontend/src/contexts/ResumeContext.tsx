import React, { createContext, useContext, useState, useCallback, useRef } from 'react'
import type { ResumeData } from '@/pages/Workspace/v2/types'
import { applyPatchPaths, inferPatchOperation, type ResumePatchOperation } from '@/utils/resumePatch'
import { saveResume } from '@/services/resumeStorage'
import { toast } from '@/lib/toast'

export type PendingPatchStatus = 'pending' | 'applied' | 'rejected' | 'superseded' | 'undone'

export interface PendingPatch {
  patch_id:   string
  message_id: string
  paths:      string[]
  before:     Record<string, any>
  after:      Record<string, any>
  summary:    string
  operation?: ResumePatchOperation
  status:     PendingPatchStatus
}

interface ResumeContextValue {
  resume:         ResumeData | null
  pendingPatches: PendingPatch[]
  patchAppliedAt: number        // Monotonic revision after applying/undoing patches, not a timestamp.
  setResume:      (r: ResumeData | null) => void
  pushPatch:      (patch: Omit<PendingPatch, 'status'>) => void
  /** Apply an already-persisted backend event locally, without saving it again. */
  receiveAppliedPatch: (patch: Omit<PendingPatch, 'status'>) => void
  applyPatch:     (patch_id: string) => void
  /** 批量应用（「全部应用」）：把多个 pending patch 一次合并进简历、只持久化一次。 */
  applyPatches:   (patch_ids: string[]) => void
  undoPatch:      (patch_id: string) => void
  canUndoPatch:   (patch_id: string) => boolean
  undoPatches:    (patch_ids: string[]) => void
  canUndoPatches: (patch_ids: string[]) => boolean
  rejectPatch:    (patch_id: string) => void
  /** 把所有当前 pending 的 patch 标记为 superseded（新一轮消息开始时调用）。 */
  supersedePendingPatches: () => void
  /** 完整清理所有 patch（切换会话或退出时调用）。 */
  clearAllPatches: () => void
  /** 恢复历史会话时整体替换 patch 列表（含 applied/rejected 等终态卡，用于时间线回显 diff）。 */
  restorePatches: (patches: PendingPatch[]) => void
  /** 把 message_id === 'current' 的 patch 绑定到最终的 message id。 */
  rebindCurrentPatches: (newMessageId: string) => void
}

const ResumeContext = createContext<ResumeContextValue | null>(null)

export function ResumeProvider({ children }: { children: React.ReactNode }) {
  const [resume, setResumeState] = useState<ResumeData | null>(null)
  const [pendingPatches, setPendingPatchesState] = useState<PendingPatch[]>([])
  const [patchAppliedAt, setPatchAppliedAt] = useState(0)
  // Refs advance synchronously so batched events never read a stale render's state.
  const resumeRef = useRef<ResumeData | null>(null)
  const patchesRef = useRef<PendingPatch[]>([])
  const undoSnapshots = useRef(new Map<string, { before: ResumeData; after: string }>())

  const persistResume = useCallback((payload: ResumeData) => {
    const resumeId =
      (payload as any).resume_id ??
      (payload as any)._meta?.resume_id ??
      (payload as any).id
    if (!resumeId) return
    void saveResume(payload, resumeId || undefined).catch((error) => {
      console.error('[ResumeContext] 保存简历失败:', error)
    })
  }, [])

  const setResume = useCallback((newResume: ResumeData | null) => {
    resumeRef.current = newResume
    setResumeState(newResume)
  }, [])

  const setPendingPatches = useCallback((patches: PendingPatch[]) => {
    patchesRef.current = patches
    setPendingPatchesState(patches)
  }, [])

  const pushPatch = useCallback((patch: Omit<PendingPatch, 'status'>) => {
    if (patchesRef.current.some(p => p.patch_id === patch.patch_id)) return
    setPendingPatches([...patchesRef.current, { ...patch, status: 'pending' }])
  }, [setPendingPatches])

  const applyResumePatches = useCallback((patches: Omit<PendingPatch, 'status'>[]) => {
    let updated = resumeRef.current
    if (!updated) return null
    for (const patch of patches) {
      const before = structuredClone(updated)
      updated = applyPatchPaths(updated, patch.paths, patch.after, inferPatchOperation(patch)) as ResumeData
      undoSnapshots.current.set(patch.patch_id, { before, after: JSON.stringify(updated) })
    }
    setResume(updated)
    setPatchAppliedAt(revision => revision + 1)
    return updated
  }, [setResume])

  const receiveAppliedPatch = useCallback((patch: Omit<PendingPatch, 'status'>) => {
    if (patchesRef.current.some(p => p.patch_id === patch.patch_id)) return
    applyResumePatches([patch])
    setPendingPatches([...patchesRef.current, { ...patch, status: 'applied' }])
  }, [applyResumePatches, setPendingPatches])

  const getUndoResume = useCallback((patch_ids: string[]) => {
    let current = resumeRef.current
    if (!current || patch_ids.length === 0) return null
    // Validate the entire reverse chain before changing state or persisting a batch undo.
    for (const id of [...patch_ids].reverse()) {
      const snapshot = undoSnapshots.current.get(id)
      if (
        !snapshot ||
        !patchesRef.current.some(p => p.patch_id === id && p.status === 'applied') ||
        JSON.stringify(current) !== snapshot.after
      ) return null
      current = snapshot.before
    }
    return current
  }, [])

  const canUndoPatches = useCallback((patch_ids: string[]) => {
    return getUndoResume(patch_ids) !== null
  }, [getUndoResume])

  const canUndoPatch = useCallback((patch_id: string) => {
    return canUndoPatches([patch_id])
  }, [canUndoPatches])

  const undoPatches = useCallback((patch_ids: string[]) => {
    const snapshot = getUndoResume(patch_ids)
    if (!snapshot) return
    const restored = structuredClone(snapshot)
    const ids = new Set(patch_ids)
    for (const id of ids) undoSnapshots.current.delete(id)
    setResume(restored)
    setPendingPatches(patchesRef.current.map(p => ids.has(p.patch_id) ? { ...p, status: 'undone' } : p))
    setPatchAppliedAt(revision => revision + 1)
    persistResume(restored)
  }, [getUndoResume, setResume, setPendingPatches, persistResume])

  const undoPatch = useCallback((patch_id: string) => {
    undoPatches([patch_id])
  }, [undoPatches])

  const applyPatches = useCallback((patch_ids: string[]) => {
    const ids = new Set(patch_ids)
    const toApply = patchesRef.current.filter(p => ids.has(p.patch_id) && p.status === 'pending')
    if (toApply.length === 0) return
    const updated = applyResumePatches(toApply)
    if (!updated) return
    const appliedIds = new Set(toApply.map(p => p.patch_id))
    setPendingPatches(patchesRef.current.map(p => appliedIds.has(p.patch_id) ? { ...p, status: 'applied' } : p))
    persistResume(updated)
    toast.success(
      toApply.length === 1 ? '已应用修改' : `已应用 ${toApply.length} 处修改`,
      {
        action: {
          label: '撤销',
          onClick: () => undoPatches([...appliedIds]),
        },
      },
    )
  }, [applyResumePatches, setPendingPatches, persistResume, undoPatches])

  const applyPatch = useCallback((patch_id: string) => {
    applyPatches([patch_id])
  }, [applyPatches])

  const rejectPatch = useCallback((patch_id: string) => {
    setPendingPatches(patchesRef.current.map(p => p.patch_id === patch_id ? { ...p, status: 'rejected' } : p))
  }, [setPendingPatches])

  const supersedePendingPatches = useCallback(() => {
    setPendingPatches(patchesRef.current.map(p => p.status === 'pending' ? { ...p, status: 'superseded' } : p))
  }, [setPendingPatches])

  const clearAllPatches = useCallback(() => {
    undoSnapshots.current.clear()
    setPendingPatches([])
  }, [setPendingPatches])

  const restorePatches = useCallback((patches: PendingPatch[]) => {
    undoSnapshots.current.clear()
    setPendingPatches([...patches])
  }, [setPendingPatches])

  const rebindCurrentPatches = useCallback((newMessageId: string) => {
    setPendingPatches(patchesRef.current.map(p => p.message_id === 'current' ? { ...p, message_id: newMessageId } : p))
  }, [setPendingPatches])

  return (
    <ResumeContext.Provider value={{
      resume, pendingPatches, patchAppliedAt,
      setResume, pushPatch, receiveAppliedPatch, applyPatch, applyPatches, undoPatch, canUndoPatch, undoPatches, canUndoPatches, rejectPatch,
      supersedePendingPatches, clearAllPatches, restorePatches, rebindCurrentPatches,
    }}>
      {children}
    </ResumeContext.Provider>
  )
}

export function useResumeContext() {
  const ctx = useContext(ResumeContext)
  if (!ctx) throw new Error('useResumeContext must be used within ResumeProvider')
  return ctx
}

export function useOptionalResumeContext() {
  return useContext(ResumeContext)
}
