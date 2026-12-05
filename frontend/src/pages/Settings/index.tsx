import { toast } from '@/lib/toast'
/**
 * 设置页面：独立界面
 * 包含：AI 与 OCR 服务配置、账号与权限、界面皮肤、主题、语言、PDF 导出偏好、快捷键
 */
import { useCallback, useEffect, useState } from 'react'
import {
  Shield,
  Palette,
  Languages,
  Keyboard,
  FolderOpen,
  KeyRound,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Copy,
  Check,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import {
  DeepSeekLogo,
  ZhipuLogo,
  OpenAILogo,
  AnthropicLogo,
  GeminiLogo,
  ProviderLogo,
} from '@/components/common/ProviderLogos'
import WorkspaceLayout from '@/pages/WorkspaceLayout'
import { Avatar } from '@/components/Avatar'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/hooks/useTheme'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { useLocale } from '@/contexts/LocaleContext'
import { LanguagePicker } from '@/components/LanguageSwitch'
import {
  SKINS,
  SKIN_EVENT,
  getSkinOrDefault,
  setStoredSkin,
  type SkinMeta,
  type WorkspaceSkin,
} from '@/lib/skin'
import { getAuthHeaders } from '@/lib/authHeaders'
import { canUseAdminFeature, getApiBaseUrl, getRuntimeEnv } from '@/lib/runtimeEnv'
import {
  getPDFExportPreferences,
  setPDFExportPreferences,
  supportsDirectoryPicker,
  saveDefaultPDFDirectoryHandle,
  hasDefaultPDFDirectory,
  clearDefaultPDFDirectoryHandle,
  getDefaultPDFDirectoryLabel,
} from '@/services/pdfExportPreferences'

const LANGUAGE_KEY = 'app-language'

type ProviderId = 'deepseek' | 'zhipu'

interface ProviderKeyStatus {
  configured: boolean
  preview: string
  env_key?: string
  model?: string
}

interface KeysStatusResponse {
  deepseek: ProviderKeyStatus
  zhipu: ProviderKeyStatus
}

interface ProviderTestState {
  status: 'idle' | 'testing' | 'ok' | 'error'
  error?: string
  latencyMs?: number
}

function StatusBreathingDot({
  status,
  configured,
}: {
  status: 'idle' | 'testing' | 'ok' | 'error'
  configured: boolean
}) {
  if (!configured) {
    return <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600 inline-block shrink-0" />
  }
  if (status === 'testing') {
    return (
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500 shadow-glow-amber" />
      </span>
    )
  }
  if (status === 'error') {
    return (
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="animate-pulse absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 shadow-glow-rose" />
      </span>
    )
  }
  return (
    <span className="relative flex h-2.5 w-2.5 shrink-0">
      <span className="animate-ping-slow absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 shadow-glow-emerald" />
    </span>
  )
}

function getRoleFromToken(): string {
  // 2026-07-17 身份统一：旧 JWT 解码分支已删，角色唯一来源 = auth_user
  // （AuthContext 从 /api/auth/me(entitlements) 回填后落盘）。
  try {
    const authUserRaw = localStorage.getItem('auth_user')
    if (authUserRaw) {
      const authUser = JSON.parse(authUserRaw)
      return String(authUser?.role || '').toLowerCase()
    }
    return ''
  } catch {
    return ''
  }
}

function isLocalHostEnv(): boolean {
  if (import.meta.env.DEV && getRuntimeEnv() === 'local') return true
  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    return host === 'localhost' || host === '127.0.0.1'
  }
  return false
}

const LANG_OPTIONS = [
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'English' },
]

const SHORTCUTS = [
  { key: 'settings.shortcuts.cmdPalette' as const, keys: ['Ctrl', 'K'] },
  { key: 'settings.shortcuts.save' as const, keys: ['Ctrl', 'S'] },
  { key: 'settings.shortcuts.download' as const, keys: ['Ctrl', 'D'] },
]

/**
 * 皮肤缩略示意：用该皮肤真实的 swatches 画一张迷你界面，
 * 而不是写死预览——新增皮肤时无需改这里。
 */
function SkinThumb({ skin }: { skin: SkinMeta }) {
  const [canvas, card, ink, accent] = skin.swatches
  const isNeo = skin.id === 'neo'
  const radius = isNeo ? '0px' : '6px'
  const border = isNeo ? `2px solid ${ink}` : `1px solid ${ink}22`
  const shadow = isNeo ? `2px 2px 0 0 ${ink}` : 'none'

  return (
    <div
      className="flex h-full flex-col gap-2 p-3"
      style={{ backgroundColor: canvas }}
    >
      <div
        className="h-2.5 w-16"
        style={{ backgroundColor: accent, borderRadius: radius }}
      />
      <div
        className="h-4 w-full"
        style={{
          backgroundColor: card,
          border,
          borderRadius: radius,
          boxShadow: shadow,
        }}
      />
      <div
        className="h-4 w-3/4"
        style={{
          backgroundColor: card,
          border,
          borderRadius: radius,
          boxShadow: shadow,
        }}
      />
      <div
        className="mt-auto h-2 w-20"
        style={{
          backgroundColor: ink,
          opacity: 0.85,
          borderRadius: radius,
        }}
      />
    </div>
  )
}

function Card({
  icon,
  title,
  desc,
  badge,
  headerAction,
  children,
}: {
  icon: React.ReactNode
  title: string
  desc?: React.ReactNode
  badge?: React.ReactNode
  headerAction?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="ed-card overflow-hidden">
      <div className="px-5 pt-5 pb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-8 h-8 rounded-lg bg-paper-100 text-ink-700 flex items-center justify-center neo:rounded-none neo:border neo:border-black">
              {icon}
            </div>
            <h2 className="text-base font-bold text-ink">{title}</h2>
            {badge}
          </div>
          {desc && <p className="text-sm text-ink-500 mt-2">{desc}</p>}
        </div>
        {headerAction}
      </div>
      <div className="px-5 pb-5">{children}</div>
    </section>
  )
}

export default function SettingsPage() {
  const { user, isAuthenticated } = useAuth()
  const roleFromToken = getRoleFromToken()
  const [liveRole, setLiveRole] = useState<string>('')
  const { theme, setTheme } = useTheme()
  const { t } = useLocale()
  // 当前皮肤：初始读 localStorage，切换时跟着事件同步
  const [skin, setSkin] = useState<WorkspaceSkin>(() => getSkinOrDefault())
  useEffect(() => {
    const sync = () => setSkin(getSkinOrDefault())
    window.addEventListener(SKIN_EVENT, sync)
    return () => window.removeEventListener(SKIN_EVENT, sync)
  }, [])
  // 深色模式功能仅管理员可见/可用
  const canUseDarkMode = isAuthenticated && canUseAdminFeature()
  const canManageKeys =
    isLocalHostEnv() ||
    liveRole === 'admin' ||
    roleFromToken === 'admin' ||
    canUseAdminFeature()

  // 从 /api/auth/me 实时读 role（用 getApiBaseUrl 确保经过 BetterAuth 代理层）
  useEffect(() => {
    if (!isAuthenticated) return
    const url = `${getApiBaseUrl()}/api/auth/me`
    fetch(url, { headers: getAuthHeaders(), credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.role) setLiveRole(String(data.role).toLowerCase())
      })
      .catch(() => {})
  }, [isAuthenticated])

  // ============ AI 与 OCR 密钥管理状态 ============
  const [keysLoading, setKeysLoading] = useState(false)
  const [keysStatus, setKeysStatus] = useState<KeysStatusResponse>({
    deepseek: { configured: false, preview: '', env_key: 'DEEPSEEK_API_KEY', model: 'deepseek-flash' },
    zhipu: { configured: false, preview: '', env_key: 'ZHIPU_API_KEY', model: 'glm-ocr' },
  })
  const [deepseekInput, setDeepseekInput] = useState('')
  const [zhipuInput, setZhipuInput] = useState('')
  const [showDeepseekKey, setShowDeepseekKey] = useState(false)
  const [showZhipuKey, setShowZhipuKey] = useState(false)
  const [savingProvider, setSavingProvider] = useState<ProviderId | null>(null)
  const [testingAll, setTestingAll] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<ProviderId | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cococv_privacy_mode') !== 'false'
    } catch {
      return true
    }
  })
  const [testStates, setTestStates] = useState<Record<ProviderId, ProviderTestState>>({
    deepseek: { status: 'idle' },
    zhipu: { status: 'idle' },
  })

  const handleCopyPreview = (preview: string, label: string) => {
    if (!preview) return
    navigator.clipboard.writeText(preview).then(() => {
      setCopiedKey(preview)
      toast.success(`已复制 ${label} 脱敏密钥`)
      setTimeout(() => setCopiedKey(null), 2000)
    }).catch(() => {
      toast.error('复制失败，请手动复制')
    })
  }

  const handleTogglePrivacyMode = () => {
    const next = !privacyMode
    setPrivacyMode(next)
    try {
      localStorage.setItem('cococv_privacy_mode', String(next))
    } catch {}
    toast.success(next ? '已开启客户端隐私脱敏模式' : '已关闭客户端隐私脱敏模式')
  }

  const fetchKeysStatus = useCallback(async () => {
    if (!canManageKeys) return
    setKeysLoading(true)
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/config/keys`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      })
      if (!resp.ok) return
      const data = await resp.json()
      setKeysStatus({
        deepseek: {
          configured: Boolean(data?.deepseek?.configured),
          preview: data?.deepseek?.preview || '',
          env_key: data?.deepseek?.env_key || 'DEEPSEEK_API_KEY',
          model: data?.deepseek?.model || 'deepseek-flash',
        },
        zhipu: {
          configured: Boolean(data?.zhipu?.configured),
          preview: data?.zhipu?.preview || '',
          env_key: data?.zhipu?.env_key || 'ZHIPU_API_KEY',
          model: data?.zhipu?.model || 'glm-ocr',
        },
      })
    } catch {
      // 忽略首次探测静默错误
    } finally {
      setKeysLoading(false)
    }
  }, [canManageKeys])

  useEffect(() => {
    fetchKeysStatus()
  }, [fetchKeysStatus])

  const handleSaveKey = async (provider: ProviderId) => {
    const raw = (provider === 'deepseek' ? deepseekInput : zhipuInput).trim()
    if (!raw) {
      toast.error('请先输入新的 API Key 再点击保存')
      return
    }
    if (provider === 'deepseek') {
      if (raw.includes('.') && !raw.startsWith('sk-')) {
        toast.error('检测到这是智谱 GLM-OCR 密钥格式（含点号 .），请粘贴到下方「2. 智谱 GLM-OCR API Key」输入框')
        return
      }
      if (!raw.startsWith('sk-')) {
        toast.error('DeepSeek 官方 API Key 必须以 sk- 开头，请检查是否填错输入框')
        return
      }
    } else if (provider === 'zhipu') {
      if (raw.startsWith('sk-')) {
        toast.error('检测到这是 sk- 开头的模型密钥，请勿将 DeepSeek 密钥填入智谱输入框')
        return
      }
      if (!raw.includes('.')) {
        toast.error('智谱 GLM-OCR API Key 格式应为 id.secret（中间含英文点号 .）')
        return
      }
    }
    setSavingProvider(provider)
    try {
      const payload =
        provider === 'deepseek'
          ? { deepseek_key: raw }
          : { zhipu_key: raw }
      const resp = await fetch(`${getApiBaseUrl()}/api/config/keys`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}))
        throw new Error(err?.detail || `HTTP ${resp.status}`)
      }
      if (provider === 'deepseek') setDeepseekInput('')
      else setZhipuInput('')
      setTestStates((prev) => ({ ...prev, [provider]: { status: 'idle' } }))
      await fetchKeysStatus()
      toast.success(
        `${provider === 'deepseek' ? 'DeepSeek' : '智谱 GLM-OCR'} 密钥已保存并立即生效`
      )
    } catch (e: any) {
      toast.error(`保存失败: ${e?.message || '请稍后重试'}`)
    } finally {
      setSavingProvider(null)
    }
  }

  const handleDeleteKey = async (provider: ProviderId) => {
    setConfirmDelete(null)
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/config/keys/${provider}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      })
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}))
        throw new Error(err?.detail || `HTTP ${resp.status}`)
      }
      setTestStates((prev) => ({ ...prev, [provider]: { status: 'idle' } }))
      await fetchKeysStatus()
      toast.success(`已删除 ${provider === 'deepseek' ? 'DeepSeek' : '智谱 GLM-OCR'} 密钥`)
    } catch (e: any) {
      toast.error(`删除失败: ${e?.message || '请稍后重试'}`)
    }
  }

  const handleTestProvider = async (provider?: ProviderId) => {
    const targets: ProviderId[] = provider ? [provider] : ['deepseek', 'zhipu']
    if (!provider) setTestingAll(true)
    setTestStates((prev) => {
      const next = { ...prev }
      for (const p of targets) {
        if (keysStatus[p].configured) {
          next[p] = { status: 'testing' }
        }
      }
      return next
    })

    try {
      const query = provider ? `?provider=${provider}` : ''
      const startTime = performance.now()
      const resp = await fetch(`${getApiBaseUrl()}/api/ai/test-keys${query}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      })
      const latency = Math.round(performance.now() - startTime)
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}))
        throw new Error(err?.detail || `HTTP ${resp.status}`)
      }
      const data = await resp.json()
      setTestStates((prev) => {
        const next = { ...prev }
        for (const p of targets) {
          const item = data?.[p]
          if (!item || !item.configured) {
            next[p] = { status: 'idle' }
          } else if (item.ok) {
            next[p] = { status: 'ok', latencyMs: latency }
          } else {
            next[p] = { status: 'error', error: item.error || '连通性测试未通过' }
          }
        }
        return next
      })

      if (provider) {
        const res = data?.[provider]
        if (res?.ok) {
          toast.success(`${provider === 'deepseek' ? 'DeepSeek' : '智谱 GLM-OCR'} 接口连通正常`)
        } else {
          toast.error(`检测未通过: ${res?.error || '请检查密钥是否有效'}`)
        }
      } else {
        const allOk = targets.every((p) => !keysStatus[p].configured || data?.[p]?.ok)
        if (allOk) {
          toast.success('已配置密钥连通性检测通过')
        } else {
          toast.error('部分密钥检测未通过，请查看具体报错提示')
        }
      }
    } catch (e: any) {
      setTestStates((prev) => {
        const next = { ...prev }
        for (const p of targets) {
          next[p] = { status: 'error', error: e?.message || '请求失败' }
        }
        return next
      })
      toast.error(`检测失败: ${e?.message || '请稍后重试'}`)
    } finally {
      if (!provider) setTestingAll(false)
    }
  }

  const [displayName, setDisplayName] = useState(user?.username ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [language, setLanguage] = useState(() => {
    try {
      return localStorage.getItem(LANGUAGE_KEY) || 'zh'
    } catch {
      return 'zh'
    }
  })
  const [saved, setSaved] = useState(false)
  const [pdfPrefs, setPdfPrefs] = useState(() => getPDFExportPreferences())
  const [hasDefaultPdfDir, setHasDefaultPdfDir] = useState(false)
  const [defaultPdfDirLabel, setDefaultPdfDirLabel] = useState<string | null>(null)
  const [savingPdfDir, setSavingPdfDir] = useState(false)

  useEffect(() => {
    if (user) {
      setDisplayName(user.username)
      setEmail(user.email ?? '')
    }
  }, [user])

  useEffect(() => {
    hasDefaultPDFDirectory()
      .then(setHasDefaultPdfDir)
      .catch(() => setHasDefaultPdfDir(false))
    setDefaultPdfDirLabel(getDefaultPDFDirectoryLabel())
  }, [])

  const handleSaveAccount = () => {
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  const handleLanguageChange = (v: string) => {
    setLanguage(v)
    try {
      localStorage.setItem(LANGUAGE_KEY, v)
    } catch {}
  }

  const handlePDFBehaviorChange = (behavior: 'alwaysAsk' | 'preferDefault') => {
    const next = { behavior }
    setPdfPrefs(next)
    setPDFExportPreferences(next)
  }

  const handlePickPDFDirectory = async () => {
    if (!supportsDirectoryPicker()) {
      toast.error('当前浏览器不支持默认路径设置，请使用最新版 Chromium 浏览器。')
      return
    }
    setSavingPdfDir(true)
    try {
      const dirHandle = await (window as any).showDirectoryPicker({
        mode: 'readwrite',
      })
      await saveDefaultPDFDirectoryHandle(dirHandle)
      setHasDefaultPdfDir(true)
      setDefaultPdfDirLabel(getDefaultPDFDirectoryLabel())
      if (pdfPrefs.behavior !== 'preferDefault') {
        const next = { behavior: 'preferDefault' as const }
        setPdfPrefs(next)
        setPDFExportPreferences(next)
      }
      toast.success('默认 PDF 保存路径设置成功')
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        console.error('设置默认 PDF 路径失败:', error)
        toast.error('设置失败，请重试')
      }
    } finally {
      setSavingPdfDir(false)
    }
  }

  const handleClearPDFDirectory = async () => {
    try {
      await clearDefaultPDFDirectoryHandle()
      setHasDefaultPdfDir(false)
      setDefaultPdfDirLabel(null)
      toast.error('已清除默认 PDF 保存路径')
    } catch (error) {
      console.error('清除默认 PDF 路径失败:', error)
      toast.error('清除失败，请重试')
    }
  }

  const readyCount =
    (keysStatus.deepseek.configured ? 1 : 0) + (keysStatus.zhipu.configured ? 1 : 0)

  return (
    <WorkspaceLayout>
      <div className="h-full overflow-y-auto ed-canvas text-ink">
        <div className="max-w-4xl mx-auto p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h1 className="font-serif text-2xl font-bold text-ink">{t('settings.title')}</h1>
            <p className="text-sm text-ink-500">
              {t('settings.subtitle')}
            </p>
          </div>

          {canManageKeys && (
            <Card
              icon={<KeyRound className="w-4 h-4" />}
              title={t('settings.keys.title')}
              badge={
                <span
                  className={cn(
                    'px-2 py-0.5 text-xs font-semibold rounded-full',
                    readyCount === 2
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : readyCount === 1
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-red-500/15 text-red-600 dark:text-red-400'
                  )}
                >
                  {t('settings.keys.ready', { n: readyCount })}
                </span>
              }
              desc={
                <>
                  {t('settings.keys.descPrefix')}{' '}
                  <code className="px-1.5 py-0.5 rounded bg-paper-100 text-ink text-xs font-mono">
                    .env
                  </code>{' '}
                  {t('settings.keys.descSuffix')}
                </>
              }
              headerAction={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fetchKeysStatus()}
                    disabled={keysLoading}
                    title={t('settings.keys.refresh')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-hairline bg-paper-50 hover:bg-paper-100 text-ink-700 transition disabled:opacity-50 neo:rounded-none neo:border-black"
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5', keysLoading && 'animate-spin')} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTestProvider()}
                    disabled={testingAll || readyCount === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-hairline bg-paper-50 hover:bg-paper-100 text-ink transition disabled:opacity-50 disabled:cursor-not-allowed neo:rounded-none neo:border-black"
                  >
                    {testingAll ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span>{testingAll ? t('settings.keys.testing') : t('settings.keys.testAll')}</span>
                  </button>
                </div>
              }
            >
              <div className="space-y-4 border-t border-hairline pt-4">
                {/* 1. DeepSeek 官方 API Key */}
                <div className="rounded-xl border border-hairline bg-paper-100/70 p-4 space-y-3 neo:rounded-none neo:border-black">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <DeepSeekLogo size={20} className="shrink-0" />
                        <span className="text-sm font-bold text-ink">
                          {t('settings.keys.deepseekTitle')}
                        </span>
                        <span className="px-2 py-0.5 text-xs font-semibold rounded bg-brand-soft text-brand-deep">
                          {t('settings.keys.requiredBadge')}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 text-xs font-semibold rounded flex items-center gap-1.5',
                            keysStatus.deepseek.configured
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-red-500/15 text-red-600 dark:text-red-400'
                          )}
                        >
                          <StatusBreathingDot status={testStates.deepseek.status} configured={keysStatus.deepseek.configured} />
                          {keysStatus.deepseek.configured ? t('settings.keys.configured') : t('settings.keys.unconfigured')}
                        </span>
                      </div>
                      <p className="text-xs text-ink-500">
                        {t('settings.keys.deepseekDesc')}
                        <code className="font-mono ml-1 text-ink-700">
                          {keysStatus.deepseek.model || 'deepseek-flash'}
                        </code>
                      </p>
                    </div>
                    <a
                      href="https://platform.deepseek.com/api_keys"
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-brand hover:underline inline-flex items-center gap-1"
                    >
                      {t('settings.keys.deepseekLink')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {keysStatus.deepseek.configured && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-ink-500">
                          {t('settings.keys.activeKey')} (<code className="font-mono">DEEPSEEK_API_KEY</code>):
                        </span>
                        <code className="font-mono font-semibold text-ink">
                          {keysStatus.deepseek.preview}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyPreview(keysStatus.deepseek.preview, 'DeepSeek')}
                          className="p-1 text-ink-400 hover:text-ink transition rounded"
                          title={t('settings.keys.copyPreview')}
                        >
                          {copiedKey === keysStatus.deepseek.preview ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {testStates.deepseek.status === 'testing' && (
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
                            {t('settings.keys.checking')}
                          </span>
                        )}
                        {testStates.deepseek.status === 'ok' && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            {t('settings.keys.ok')}
                            {testStates.deepseek.latencyMs !== undefined && (
                              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                {testStates.deepseek.latencyMs}ms
                              </span>
                            )}
                          </span>
                        )}
                        {testStates.deepseek.status === 'error' && (
                          <span
                            title={testStates.deepseek.error}
                            className="px-2 py-0.5 rounded text-xs font-medium bg-red-500/15 text-red-600 dark:text-red-400"
                          >
                            {t('settings.keys.fail', { err: testStates.deepseek.error || '' })}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleTestProvider('deepseek')}
                          disabled={testStates.deepseek.status === 'testing'}
                          className="text-brand hover:underline font-medium disabled:opacity-50"
                        >
                          {t('settings.keys.test')}
                        </button>
                        {confirmDelete === 'deepseek' ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteKey('deepseek')}
                            onBlur={() => setConfirmDelete(null)}
                            className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold"
                          >
                            {t('settings.keys.confirmDelete')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete('deepseek')}
                            className="text-red-600 dark:text-red-400 hover:underline font-medium"
                          >
                            {t('common.delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <input
                        name="deepseek_api_key_input"
                        autoComplete="new-password"
                        type={showDeepseekKey ? 'text' : 'password'}
                        value={deepseekInput}
                        onChange={(e) => setDeepseekInput(e.target.value)}
                        placeholder={
                          keysStatus.deepseek.configured
                            ? t('settings.keys.deepseekPlaceholderReplace')
                            : t('settings.keys.deepseekPlaceholderNew')
                        }
                        className="w-full pl-3 pr-10 py-2 text-sm font-mono rounded-lg border border-hairline bg-paper-50 text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDeepseekKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink"
                        title={showDeepseekKey ? t('settings.keys.hideKey') : t('settings.keys.showKey')}
                      >
                        {showDeepseekKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveKey('deepseek')}
                      disabled={savingProvider === 'deepseek'}
                      className="px-4 py-2 text-sm font-semibold rounded-lg bg-brand text-white hover:bg-brand-deep transition shrink-0 disabled:opacity-50 neo:rounded-none"
                    >
                      {savingProvider === 'deepseek' ? t('settings.keys.saving') : t('settings.keys.saveDeepseek')}
                    </button>
                  </div>
                </div>

                {/* 2. 智谱 GLM-OCR API Key */}
                <div className="rounded-xl border border-hairline bg-paper-100/70 p-4 space-y-3 neo:rounded-none neo:border-black">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <ZhipuLogo size={20} className="shrink-0" />
                        <span className="text-sm font-bold text-ink">
                          {t('settings.keys.zhipuTitle')}
                        </span>
                        <span className="px-2 py-0.5 text-xs font-semibold rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                          {t('settings.keys.ocrBadge')}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 text-xs font-semibold rounded flex items-center gap-1.5',
                            keysStatus.zhipu.configured
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-red-500/15 text-red-600 dark:text-red-400'
                          )}
                        >
                          <StatusBreathingDot status={testStates.zhipu.status} configured={keysStatus.zhipu.configured} />
                          {keysStatus.zhipu.configured ? t('settings.keys.configured') : t('settings.keys.unconfigured')}
                        </span>
                      </div>
                      <p className="text-xs text-ink-500">
                        {t('settings.keys.zhipuDesc')}
                        <code className="font-mono ml-1 text-ink-700">
                          {keysStatus.zhipu.model || 'glm-ocr'}
                        </code>
                      </p>
                    </div>
                    <a
                      href="https://open.bigmodel.cn/usercenter/apikeys"
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-brand hover:underline inline-flex items-center gap-1"
                    >
                      {t('settings.keys.zhipuLink')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {keysStatus.zhipu.configured && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-ink-500">
                          {t('settings.keys.activeKey')} (<code className="font-mono">ZHIPU_API_KEY</code>):
                        </span>
                        <code className="font-mono font-semibold text-ink">
                          {keysStatus.zhipu.preview}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyPreview(keysStatus.zhipu.preview, 'Zhipu GLM-OCR')}
                          className="p-1 text-ink-400 hover:text-ink transition rounded"
                          title={t('settings.keys.copyPreview')}
                        >
                          {copiedKey === keysStatus.zhipu.preview ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {testStates.zhipu.status === 'testing' && (
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
                            {t('settings.keys.checking')}
                          </span>
                        )}
                        {testStates.zhipu.status === 'ok' && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            {t('settings.keys.ok')}
                            {testStates.zhipu.latencyMs !== undefined && (
                              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                {testStates.zhipu.latencyMs}ms
                              </span>
                            )}
                          </span>
                        )}
                        {testStates.zhipu.status === 'error' && (
                          <span
                            title={testStates.zhipu.error}
                            className="px-2 py-0.5 rounded text-xs font-medium bg-red-500/15 text-red-600 dark:text-red-400"
                          >
                            {t('settings.keys.fail', { err: testStates.zhipu.error || '' })}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleTestProvider('zhipu')}
                          disabled={testStates.zhipu.status === 'testing'}
                          className="text-brand hover:underline font-medium disabled:opacity-50"
                        >
                          {t('settings.keys.test')}
                        </button>
                        {confirmDelete === 'zhipu' ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteKey('zhipu')}
                            onBlur={() => setConfirmDelete(null)}
                            className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold"
                          >
                            {t('settings.keys.confirmDelete')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete('zhipu')}
                            className="text-red-600 dark:text-red-400 hover:underline font-medium"
                          >
                            {t('common.delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <input
                        name="zhipu_api_key_input"
                        autoComplete="new-password"
                        type={showZhipuKey ? 'text' : 'password'}
                        value={zhipuInput}
                        onChange={(e) => setZhipuInput(e.target.value)}
                        placeholder={
                          keysStatus.zhipu.configured
                            ? t('settings.keys.zhipuPlaceholderReplace')
                            : t('settings.keys.zhipuPlaceholderNew')
                        }
                        className="w-full pl-3 pr-10 py-2 text-sm font-mono rounded-lg border border-hairline bg-paper-50 text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
                      />
                      <button
                        type="button"
                        onClick={() => setShowZhipuKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink"
                        title={showZhipuKey ? t('settings.keys.hideKey') : t('settings.keys.showKey')}
                      >
                        {showZhipuKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveKey('zhipu')}
                      disabled={savingProvider === 'zhipu'}
                      className="px-4 py-2 text-sm font-semibold rounded-lg bg-brand text-white hover:bg-brand-deep transition shrink-0 disabled:opacity-50 neo:rounded-none"
                    >
                      {savingProvider === 'zhipu' ? t('settings.keys.saving') : t('settings.keys.saveZhipu')}
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          )}

          <Card
            icon={<ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
            title={t('settings.privacy.title')}
            desc={t('settings.privacy.desc')}
            badge={
              <span
                className={cn(
                  'px-2 py-0.5 text-xs font-semibold rounded-full',
                  privacyMode
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-paper-100 text-ink-500'
                )}
              >
                {privacyMode ? t('settings.privacy.on') : t('settings.privacy.off')}
              </span>
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-hairline bg-paper-100/70 neo:rounded-none neo:border-black">
              <div className="space-y-1 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-ink">
                    {t('settings.privacy.cardTitle')}
                  </span>
                  <span className="px-2 py-0.5 text-xs font-semibold rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    {t('settings.privacy.recommend')}
                  </span>
                </div>
                <p className="text-xs text-ink-500 leading-relaxed">
                  {t('settings.privacy.cardDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleTogglePrivacyMode}
                className={cn(
                  'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2',
                  privacyMode ? 'bg-brand' : 'bg-paper-300'
                )}
                role="switch"
                aria-checked={privacyMode}
              >
                <span
                  className={cn(
                    'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                    privacyMode ? 'translate-x-5' : 'translate-x-0'
                  )}
                />
              </button>
            </div>
          </Card>

          <Card icon={<Shield className="w-4 h-4" />} title={t('settings.account.title')} desc={t('settings.account.desc')}>
            <div className="flex items-center gap-4 mb-5">
              <Avatar
                src={user?.image}
                name={displayName || user?.username}
                email={email || user?.email}
                className="w-16 h-16"
                textClassName="text-2xl"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink truncate">
                  {displayName || user?.username || t('settings.account.unnamed')}
                </p>
                <p className="text-xs text-ink-500 mt-0.5">{t('settings.account.avatarHint')}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-ink-500 mb-1.5">{t('settings.account.displayName')}</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={!isAuthenticated}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-hairline bg-paper-50 text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-500 mb-1.5">{t('settings.account.email')}</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={!isAuthenticated}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-hairline bg-paper-50 text-ink focus:outline-none focus:ring-2 focus:ring-brand/30 neo:rounded-none neo:border-black"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div className="text-sm text-ink-500">
                {t('settings.account.role')}{' '}
                <span className="font-semibold text-ink">{liveRole || roleFromToken || (user as any)?.role || 'user'}</span>
              </div>
              <button
                type="button"
                onClick={handleSaveAccount}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-brand text-white hover:bg-brand-deep neo:rounded-none"
              >
                {saved ? t('settings.account.saved') : t('settings.account.saveChanges')}
              </button>
            </div>
          </Card>

          <Card
            icon={<Sparkles className="w-4 h-4" />}
            title={t('settings.skin.title')}
            desc={t('settings.skin.desc')}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {SKINS.map((s) => {
                const active = skin === s.id
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStoredSkin(s.id)}
                    aria-pressed={active}
                    className={cn(
                      'group rounded-xl border p-3 text-left transition-all neo:rounded-none neo:border-2 neo:border-black',
                      active
                        ? 'border-brand ring-2 ring-brand/25 neo:ring-0 neo:bg-brand-soft'
                        : 'border-hairline hover:border-paper-300 hover:shadow-elev-sm',
                    )}
                  >
                    <div className="h-20 overflow-hidden rounded-lg border border-hairline neo:rounded-none neo:border-black">
                      <SkinThumb skin={s} />
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-ink">{t(s.nameKey)}</span>
                      {active && (
                        <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep neo:rounded-none">
                          {t('settings.skin.current')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-500">{t(s.descKey)}</p>
                    {/* 色板：画布 / 卡片 / 文字 / 强调 */}
                    <div className="mt-2.5 flex items-center gap-1">
                      {s.swatches.map((c, i) => (
                        <span
                          key={i}
                          className="h-3 w-3 rounded-full border border-hairline"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </button>
                )
              })}
            </div>
          </Card>

          {canUseDarkMode && (
          <Card icon={<Palette className="w-4 h-4" />} title={t('settings.theme.title')} desc={t('settings.theme.desc')}>
            <div className="flex flex-wrap gap-2">
              {[
                { value: 'light' as Theme, label: t('settings.theme.light') },
                { value: 'dark' as Theme, label: t('settings.theme.dark') },
                { value: 'system' as Theme, label: t('settings.theme.system') },
              ].map((opt) => {
                const active = theme === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTheme(opt.value)}
                    className={cn(
                      'px-4 py-2 rounded-lg border text-sm font-medium transition-all neo:rounded-none',
                      active
                        ? 'bg-brand-soft border-brand text-brand-deep'
                        : 'bg-paper-100 border-hairline text-ink-700 hover:border-paper-300'
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </Card>
          )}

          <Card icon={<Languages className="w-4 h-4" />} title={t('settings.lang.title')} desc={t('settings.lang.desc')}>
            <LanguagePicker />
          </Card>

          <Card icon={<FolderOpen className="w-4 h-4" />} title={t('settings.pdf.title')} desc={t('settings.pdf.desc')}>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink-500 mb-1.5">{t('settings.pdf.behavior')}</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: 'alwaysAsk' as const, label: t('settings.pdf.alwaysAsk') },
                    { value: 'preferDefault' as const, label: t('settings.pdf.preferDefault') },
                  ].map((opt) => {
                    const active = pdfPrefs.behavior === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handlePDFBehaviorChange(opt.value)}
                        className={cn(
                          'px-4 py-2 rounded-lg border text-sm font-medium transition-all neo:rounded-none',
                          active
                            ? 'bg-brand-soft border-brand text-brand-deep'
                            : 'bg-paper-100 border-hairline text-ink-700 hover:border-paper-300'
                        )}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-hairline bg-paper-100/70 p-3 neo:rounded-none neo:border-black">
                <div className="text-sm text-ink-700">
                  {t('settings.pdf.status')}
                  <span className={cn(
                    'ml-1 font-semibold',
                    hasDefaultPdfDir ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink-500'
                  )}>
                    {hasDefaultPdfDir ? t('settings.pdf.set') : t('settings.pdf.unset')}
                  </span>
                </div>
                <div className="text-sm text-ink-700 mt-1">
                  {t('settings.pdf.currentPath')}
                  <span className={cn(
                    'ml-1 font-medium',
                    hasDefaultPdfDir ? 'text-ink' : 'text-ink-500'
                  )}>
                    {hasDefaultPdfDir
                      ? (defaultPdfDirLabel ? t('settings.pdf.dirOnly', { dir: defaultPdfDirLabel }) : t('settings.pdf.dirUnavailable'))
                      : t('settings.pdf.unset')}
                  </span>
                </div>
                <p className="text-xs text-ink-500 mt-1">
                  {t('settings.pdf.permHint')}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handlePickPDFDirectory}
                    disabled={savingPdfDir}
                    className="px-3 py-2 text-sm font-semibold rounded-lg bg-brand text-white hover:bg-brand-deep disabled:opacity-60 disabled:cursor-not-allowed neo:rounded-none"
                  >
                    {savingPdfDir ? t('settings.pdf.picking') : t('settings.pdf.pickDir')}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearPDFDirectory}
                    disabled={!hasDefaultPdfDir}
                    className="px-3 py-2 text-sm font-medium rounded-lg border border-hairline text-ink-700 bg-paper-50 hover:bg-paper-100 disabled:opacity-60 disabled:cursor-not-allowed neo:rounded-none neo:border-black"
                  >
                    {t('settings.pdf.clearDir')}
                  </button>
                </div>
              </div>
            </div>
          </Card>

          <Card icon={<Keyboard className="w-4 h-4" />} title={t('settings.shortcuts.title')} desc={t('settings.shortcuts.desc')}>
            <div className="space-y-2">
              {SHORTCUTS.map((item) => (
                <div key={item.key} className="flex items-center justify-between rounded-lg border border-hairline bg-paper-100/70 px-3 py-2 neo:rounded-none neo:border-black">
                  <span className="text-sm text-ink-700">{t(item.key)}</span>
                  <span className="inline-flex items-center gap-1">
                    {item.keys.map((k) => (
                      <kbd key={k} className="px-2 py-0.5 rounded border border-hairline bg-paper-50 text-xs font-semibold text-ink-700 neo:rounded-none neo:border-black">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </Card>

        </div>
      </div>
    </WorkspaceLayout>
  )
}
