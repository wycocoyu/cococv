import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react'
import { useLocale } from '@/contexts/LocaleContext'
import {
  BYOK_PROVIDER_LIST,
  BYOK_PROVIDER_PRESETS,
  clearByokConfig,
  getDefaultByokConfig,
  loadByokConfig,
  saveByokConfig,
  type ByokConfig,
  type ByokProviderId,
} from '@/services/agentByokConfig'

export const BYOK_PRIVACY_NOTICE =
  'API Key 仅保存在当前浏览器的本地存储（localStorage）中，仅在发起对话时直接透传模型请求，服务器不会落盘或保留您的密钥。'

export interface ByokConfigModalProps {
  open: boolean
  onClose: () => void
  onConfigChange?: (config: ByokConfig) => void
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export default function ByokConfigModal({
  open,
  onClose,
  onConfigChange,
}: ByokConfigModalProps) {
  const { t } = useLocale()
  const [enabled, setEnabled] = useState(true)
  const [provider, setProvider] = useState<ByokProviderId>('deepseek')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(BYOK_PROVIDER_PRESETS.deepseek.baseUrl)
  const [model, setModel] = useState(BYOK_PROVIDER_PRESETS.deepseek.model)
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const saved = loadByokConfig()
    setProvider(saved.provider)
    setApiKey(saved.apiKey)
    setBaseUrl(saved.baseUrl)
    setModel(saved.model)
    // 首次尚未填密钥时默认勾选启用，填好保存即可生效；已有密钥则尊重上次开关态
    setEnabled(saved.apiKey.trim() ? saved.enabled : true)
    setShowKey(false)
    setError(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const preset = BYOK_PROVIDER_PRESETS[provider] ?? BYOK_PROVIDER_PRESETS.deepseek

  const handleProviderChange = (nextProvider: ByokProviderId) => {
    const nextPreset = BYOK_PROVIDER_PRESETS[nextProvider]
    setProvider(nextProvider)
    setBaseUrl(nextPreset.baseUrl)
    setModel(nextPreset.model)
    setError(null)
  }

  const handleSave = (event: FormEvent) => {
    event.preventDefault()
    const trimmedKey = apiKey.trim()
    const trimmedUrl = baseUrl.trim()
    const trimmedModel = model.trim()

    if (enabled) {
      if (!trimmedKey) {
        setError(t('chat.byok.errNoKey'))
        return
      }
      if (!trimmedUrl || !isValidHttpUrl(trimmedUrl)) {
        setError(t('chat.byok.errBadUrl'))
        return
      }
      if (!trimmedModel) {
        setError(t('chat.byok.errNoModel'))
        return
      }
    }

    const saved = saveByokConfig({
      enabled,
      provider,
      apiKey: trimmedKey,
      baseUrl: trimmedUrl,
      model: trimmedModel,
    })
    onConfigChange?.(saved)
    onClose()
  }

  const handleClear = () => {
    clearByokConfig()
    const reset = getDefaultByokConfig('deepseek')
    onConfigChange?.(reset)
    onClose()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-hairline bg-paper-50 p-6 text-ink shadow-elev-lg neo:rounded-none neo:border-2 neo:border-black neo:bg-white neo:shadow-[6px_6px_0px_0px_#000000]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-brand-soft text-brand neo:rounded-none neo:border-black">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="byok-modal-title"
                className="text-base font-bold text-ink"
              >
                {t('chat.byok.title')}
              </h2>
              <p className="text-xs text-ink-500">
                {t('chat.byok.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('chat.byok.closeAria')}
            className="rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-paper-100 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          {/* 启用开关 */}
          <div className="flex items-center justify-between rounded-xl border border-hairline bg-paper-100/70 px-3.5 py-2.5 neo:rounded-none neo:border-black">
            <div>
              <div className="text-sm font-medium text-ink">
                {t('chat.byok.enableTitle')}
              </div>
              <div className="text-xs text-ink-500">
                {t('chat.byok.enableDesc')}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={t('chat.byok.enableTitle')}
              onClick={() => {
                setEnabled((prev) => !prev)
                setError(null)
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                enabled
                  ? 'border-brand bg-brand'
                  : 'border-hairline bg-paper-200'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* 服务商预设 */}
          <div>
            <label
              htmlFor="byok-provider"
              className="mb-1.5 block text-xs font-semibold text-ink-700"
            >
              {t('chat.byok.providerLabel')}
            </label>
            <select
              id="byok-provider"
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as ByokProviderId)}
              className="w-full rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
            >
              {BYOK_PROVIDER_LIST.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            {preset.hint && (
              <p className="mt-1 text-[11px] text-ink-500">
                {preset.hint}
              </p>
            )}
          </div>

          {/* API Key */}
          <div>
            <label
              htmlFor="byok-api-key"
              className="mb-1.5 block text-xs font-semibold text-ink-700"
            >
              API Key
            </label>
            <div className="relative">
              <input
                id="byok-api-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value)
                  setError(null)
                }}
                placeholder="sk-..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-lg border border-hairline bg-paper-50 py-2 pl-3 pr-10 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? t('chat.byok.hideKey') : t('chat.byok.showKey')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 hover:bg-paper-100 hover:text-ink"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Base URL + Model */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="byok-base-url"
                className="mb-1.5 block text-xs font-semibold text-ink-700"
              >
                Base URL
              </label>
              <input
                id="byok-base-url"
                type="url"
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value)
                  setError(null)
                }}
                placeholder="https://api.deepseek.com"
                spellCheck={false}
                className="w-full rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
              />
            </div>

            <div>
              <label
                htmlFor="byok-model"
                className="mb-1.5 block text-xs font-semibold text-ink-700"
              >
                {t('chat.byok.modelLabel')}
              </label>
              <input
                id="byok-model"
                type="text"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value)
                  setError(null)
                }}
                placeholder={preset.modelPlaceholder || t('chat.byok.modelPlaceholder')}
                spellCheck={false}
                className="w-full rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
              />
            </div>
          </div>

          {/* 隐私说明 */}
          <div className="flex items-start gap-2 rounded-xl border border-brand/25 bg-brand-soft px-3 py-2.5 text-xs leading-relaxed text-ink-700 neo:rounded-none neo:border-black">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <span>{t('chat.byok.privacy')}</span>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 neo:rounded-none dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* 操作按钮 */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 neo:rounded-none neo:border-black dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('chat.byok.clear')}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-hairline bg-paper-50 px-4 py-2 text-xs font-semibold text-ink-700 transition-colors hover:bg-paper-100 neo:rounded-none neo:border-black"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-brand-deep neo:rounded-none neo:border neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]"
              >
                {t('chat.byok.save')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
