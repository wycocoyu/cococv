import { toast } from '@/lib/toast'
import { useCallback, useEffect, useRef, useState } from 'react'
import { saveResume, setCurrentResumeId } from '../../../../services/resumeStorage'
import type { ResumeData } from '../types'

export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

interface UseAutoSaveResumeProps {
  resumeData: ResumeData
  currentResumeId: string | null
  routeResumeId?: string
  routePathname?: string
  isDataLoaded: boolean
  setCurrentId: (id: string | null) => void
  delayMs?: number
}

const DEFAULT_AUTO_SAVE_DELAY_MS = 800

export function useAutoSaveResume({
  resumeData,
  currentResumeId,
  routeResumeId,
  routePathname,
  isDataLoaded,
  setCurrentId,
  delayMs = DEFAULT_AUTO_SAVE_DELAY_MS,
}: UseAutoSaveResumeProps) {
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const mountedRef = useRef(true)
  const initializedRef = useRef(false)
  const lastSavedDataRef = useRef('')
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isSavingRef = useRef(false)
  const pendingResaveRef = useRef(false)
  const createdResumeIdRef = useRef<string | null>(null)
  const resumeDataRef = useRef(resumeData)
  const currentResumeIdRef = useRef(currentResumeId)
  const routeResumeIdRef = useRef(routeResumeId)
  const routePathnameRef = useRef(routePathname)

  resumeDataRef.current = resumeData
  currentResumeIdRef.current = currentResumeId
  routeResumeIdRef.current = routeResumeId
  routePathnameRef.current = routePathname

  useEffect(() => {
    createdResumeIdRef.current = null
  }, [routeResumeId])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const clearSaveTimer = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
  }, [])

  const serializeResume = useCallback((data: ResumeData) => JSON.stringify(data), [])

  const saveNow = useCallback(async () => {
    clearSaveTimer()
    if (!isDataLoaded || !initializedRef.current) return

    if (isSavingRef.current) {
      pendingResaveRef.current = true
      return
    }

    const data = resumeDataRef.current
    const dataStr = serializeResume(data)
    if (dataStr === lastSavedDataRef.current) {
      setSaveStatus('idle')
      return
    }

    isSavingRef.current = true
    setSaveStatus('saving')
    setSaveError(null)

    try {
      const existingId =
        routeResumeIdRef.current ||
        currentResumeIdRef.current ||
        createdResumeIdRef.current ||
        undefined
      const saved = await saveResume(data as any, existingId)
      if (!currentResumeIdRef.current && saved.id) {
        createdResumeIdRef.current = saved.id
        setCurrentId(saved.id)
        setCurrentResumeId(saved.id)
        currentResumeIdRef.current = saved.id
      }
      // 首次从 /workspace/new（或裸 /workspace）创建并持久化后，就地替换浏览器 URL 为 /workspace/:id，
      // 防止刷新页面再次进入 /workspace/new 触发 resetEditorToBlank，同时不惊动 useResumeData 路由重载或丢弃编辑态。
      if (
        mountedRef.current &&
        !routeResumeIdRef.current &&
        !existingId &&
        saved.id &&
        typeof window !== 'undefined'
      ) {
        const activePath = routePathnameRef.current ?? window.location.pathname
        if (activePath === '/workspace/new' || activePath === '/workspace') {
          const nextUrl = `/workspace/${encodeURIComponent(saved.id)}`
          if (window.location.pathname !== nextUrl) {
            window.history.replaceState(window.history.state, '', nextUrl)
          }
        }
      }
      lastSavedDataRef.current = dataStr
      if (mountedRef.current) {
        const latestDataStr = serializeResume(resumeDataRef.current)
        setSaveStatus(latestDataStr === dataStr ? 'saved' : 'pending')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '自动保存失败'
      console.error('自动保存失败:', error)
      if (mountedRef.current) {
        setSaveError(message)
        setSaveStatus('error')
        toast.error(`自动保存失败：${message}`)
      }
    } finally {
      isSavingRef.current = false
      if (pendingResaveRef.current) {
        pendingResaveRef.current = false
        if (
          mountedRef.current &&
          serializeResume(resumeDataRef.current) !== lastSavedDataRef.current
        ) {
          void saveNow()
        }
      }
    }
  }, [clearSaveTimer, isDataLoaded, serializeResume, setCurrentId])

  useEffect(() => {
    if (!isDataLoaded) return

    const dataStr = serializeResume(resumeData)
    if (!initializedRef.current) {
      initializedRef.current = true
      lastSavedDataRef.current = dataStr
      setSaveStatus('idle')
      setSaveError(null)
      return
    }

    if (dataStr === lastSavedDataRef.current) {
      clearSaveTimer()
      setSaveStatus('idle')
      return
    }

    clearSaveTimer()
    setSaveStatus('pending')
    saveTimerRef.current = setTimeout(() => {
      void saveNow()
    }, delayMs)

    return clearSaveTimer
  }, [clearSaveTimer, delayMs, isDataLoaded, resumeData, saveNow, serializeResume])

  useEffect(() => clearSaveTimer, [clearSaveTimer])

  return {
    saveStatus,
    saveError,
    saveNow,
  }
}
