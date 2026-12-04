/**
 * 语言（locale）集中管理，模式照抄 lib/theme.ts 与 lib/skin.ts：
 * - 单一数据源：localStorage 的 app-language（沿用 Settings 页已有的键）
 * - 未显式选择过时，按操作系统语言自动判定
 * - setLocale 写入并广播 app-locale-change，跨组件实例同步
 *
 * 不引入 i18next / react-intl：本项目只需要中英两语 + 少量插值，
 * 一个查表函数足够，少一层依赖与包体积。
 */
export type Locale = 'zh' | 'en'

export const LOCALE_KEY = 'app-language'
export const LOCALE_EVENT = 'app-locale-change'

export const LOCALES: { id: Locale; label: string; nativeLabel: string }[] = [
  { id: 'zh', label: 'Chinese', nativeLabel: '中文' },
  { id: 'en', label: 'English', nativeLabel: 'English' },
]

function isLocale(v: unknown): v is Locale {
  return v === 'zh' || v === 'en'
}

/** 用户是否显式选过语言。null 表示从未选过，应当跟随系统。 */
export function getStoredLocale(): Locale | null {
  try {
    const v = localStorage.getItem(LOCALE_KEY)
    if (isLocale(v)) return v
  } catch {}
  return null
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

/** 当前生效的语言：显式选择优先，否则跟随系统。 */
export function getLocale(): Locale {
  return getStoredLocale() ?? detectSystemLocale()
}

/** 当前语言是否来自系统自动判定（用于在设置里提示「跟随系统」）。 */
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

/** 清除显式选择，回到「跟随系统」。 */
export function clearLocale(): void {
  try {
    localStorage.removeItem(LOCALE_KEY)
  } catch {}
  const next = detectSystemLocale()
  applyLocaleAttr(next)
  window.dispatchEvent(new CustomEvent(LOCALE_EVENT, { detail: next }))
}

/** 同步 <html lang>，让浏览器与读屏软件知道当前语言。 */
export function applyLocaleAttr(locale: Locale): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en')
}
