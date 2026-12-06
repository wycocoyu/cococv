/**
 * 语言（locale）集中管理，模式照抄 lib/theme.ts 与 lib/skin.ts：
 * - 单一数据源：localStorage 的 app-language（用户显式选择优先）
 * - 未显式选择过时，优先按服务端 /api/locale 基于访问 IP 自动判定（缓存至当前会话 sessionStorage），
 *   本地内网或离线时兜底按操作系统语言自动判定
 * - setLocale 写入并广播 app-locale-change，跨组件实例同步
 *
 * 不引入 i18next / react-intl：本项目只需要中英两语 + 少量插值，
 * 一个查表函数足够，少一层依赖与包体积。
 */
export type Locale = 'zh' | 'en'

export const LOCALE_KEY = 'app-language'
export const IP_LOCALE_CACHE_KEY = 'cococv_ip_locale'
export const LOCALE_EVENT = 'app-locale-change'

export const LOCALES: { id: Locale; label: string; nativeLabel: string }[] = [
  { id: 'zh', label: 'Chinese', nativeLabel: '中文' },
  { id: 'en', label: 'English', nativeLabel: 'English' },
]

function isLocale(v: unknown): v is Locale {
  return v === 'zh' || v === 'en'
}

/** 用户是否显式选过语言。null 表示从未选过，应当跟随 IP / 系统自动判定。 */
export function getStoredLocale(): Locale | null {
  try {
    const v = localStorage.getItem(LOCALE_KEY)
    if (isLocale(v)) return v
  } catch {}
  return null
}

/** 读取当前会话已缓存的 IP 判定语言（同标签页刷新零闪烁）。 */
export function getCachedIpLocale(): Locale | null {
  try {
    const v = sessionStorage.getItem(IP_LOCALE_CACHE_KEY)
    if (isLocale(v)) return v
  } catch {}
  return null
}

/** 缓存并应用 IP 自动判定结果（仅当用户未手动选过语言时生效）。 */
export function setCachedIpLocale(locale: Locale): void {
  try {
    sessionStorage.setItem(IP_LOCALE_CACHE_KEY, locale)
  } catch {}
  if (getStoredLocale() !== null) return
  applyLocaleAttr(locale)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCALE_EVENT, { detail: locale }))
  }
}

let _inflightIpLocale: Promise<Locale | null> | null = null

/**
 * 调用后端 GET /api/locale 根据访问者 IP 判断中英文（中国大陆/港澳台 zh，海外 en）。
 * 仅在用户未手动选择语言且当前会话未缓存时发请求；离线或本地回环时静默回退系统语言。
 */
export function detectIpLocale(apiBase = ''): Promise<Locale | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return Promise.resolve(null)
  }
  if (getStoredLocale() !== null) {
    return Promise.resolve(null)
  }
  const cached = getCachedIpLocale()
  if (cached !== null) {
    return Promise.resolve(cached)
  }
  if (_inflightIpLocale) {
    return _inflightIpLocale
  }

  const base = apiBase.trim().replace(/\/$/, '')
  const url = base ? `${base}/api/locale` : '/api/locale'

  _inflightIpLocale = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null
    try {
      const resp = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      })
      if (!resp.ok) return null
      const data = await resp.json()
      const detected = data?.locale
      if (isLocale(detected) && getStoredLocale() === null) {
        setCachedIpLocale(detected)
        return detected
      }
      return null
    } catch {
      return null
    } finally {
      if (timer) clearTimeout(timer)
      _inflightIpLocale = null
    }
  })()

  return _inflightIpLocale
}

/**
 * 按操作系统语言判定。
 * 优先读 navigator.languages（用户按偏好排序的完整列表），
 * 取第一个能识别的语言；否则退回 navigator.language。
 * 识别不到时默认中文——本产品面向中文求职者。
 */
export function detectSystemLocale(): Locale {
  if (typeof navigator === 'undefined') return 'zh'
  const candidates: string[] = []
  if (Array.isArray(navigator.languages)) candidates.push(...navigator.languages)
  if (navigator.language) candidates.push(navigator.language)
  for (const raw of candidates) {
    const tag = String(raw || '').toLowerCase()
    if (!tag) continue
    if (tag.startsWith('zh')) return 'zh'
    if (tag.startsWith('en')) return 'en'
  }
  return 'zh'
}

/** 当前生效的语言：显式选择 > 当前会话 IP 自动识别 > 操作系统语言。 */
export function getLocale(): Locale {
  return getStoredLocale() ?? getCachedIpLocale() ?? detectSystemLocale()
}

/** 当前语言是否来自自动判定（未手动选择）。 */
export function isFollowingSystem(): boolean {
  return getStoredLocale() === null
}

export function setLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_KEY, locale)
  } catch {}
  applyLocaleAttr(locale)
  window.dispatchEvent(new CustomEvent(LOCALE_EVENT, { detail: locale }))
}

/** 清除显式选择，回到自动识别（优先 IP 缓存，否则系统语言）。 */
export function clearLocale(): void {
  try {
    localStorage.removeItem(LOCALE_KEY)
  } catch {}
  const next = getCachedIpLocale() ?? detectSystemLocale()
  applyLocaleAttr(next)
  window.dispatchEvent(new CustomEvent(LOCALE_EVENT, { detail: next }))
}

/** 同步 <html lang>，让浏览器与读屏软件知道当前语言。 */
export function applyLocaleAttr(locale: Locale): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en')
}
