/**
 * 自动保存常驻状态指示器（保存中… / 已保存 / 保存失败）
 */
import { Check, CloudOff, Loader2 } from 'lucide-react'
import { useLocale } from '@/contexts/LocaleContext'
import type { AutoSaveStatus } from '../hooks/useAutoSaveResume'

interface SaveStatusIndicatorProps {
  status: AutoSaveStatus
  error?: string | null
}

export function SaveStatusIndicator({ status, error }: SaveStatusIndicatorProps) {
  const { t } = useLocale()
  if (status === 'idle') return null

  if (status === 'pending' || status === 'saving') {
    return (
      <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-400 select-none">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        {t('ws.save.saving')}
      </span>
    )
  }

  if (status === 'error') {
    return (
      <span
        className="flex items-center gap-1.5 whitespace-nowrap text-xs text-red-500 select-none"
        title={error || t('ws.save.errorTitle')}
      >
        <CloudOff className="w-3.5 h-3.5" />
        {t('ws.save.error')}
      </span>
    )
  }

  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-emerald-500 select-none">
      <Check className="w-3.5 h-3.5" />
      {t('ws.save.saved')}
    </span>
  )
}
