/**
 * 语言上下文。LocaleInit 挂 <html>，LocaleProvider 只负责把 locale 广播给订阅者。
 * t() 做三件事：查当前语言字典 → 回退中文 → 回退键名（保证永不渲染空白）。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  LOCALE_EVENT,
  applyLocaleAttr,
  detectIpLocale,
  getCachedIpLocale,
  getLocale,
  getStoredLocale,
  setLocale as persistLocale,
  type Locale,
} from '@/lib/i18n'
import { getDirectApiBaseUrl } from '@/lib/runtimeEnv'
import { DICTS, type DictKey } from '@/i18n/dict'

interface LocaleContextValue {
  locale: Locale
  setLocale: (next: Locale) => void
  t: (key: DictKey, vars?: Record<string, string | number>) => string
}

const LocaleContext = createContext<LocaleContextValue | null>(null)

/** 把 {name} 占位替换成实际值。 */
function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  )
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => getLocale())

  useEffect(() => {
    applyLocaleAttr(locale)
  }, [locale])

  // 其它组件实例改语言时同步过来
  useEffect(() => {
    const sync = () => setLocaleState(getLocale())
    window.addEventListener(LOCALE_EVENT, sync)
    return () => window.removeEventListener(LOCALE_EVENT, sync)
  }, [])

  // 未手动选择语言时，按访问者 IP 自动判定中英文（中国大陆/港澳台 zh，海外 en）
  // 必须使用 getDirectApiBaseUrl() 走同源 Nginx 直连，避免绕行 BetterAuth 代理丢失访客真实 IP
  useEffect(() => {
    if (getStoredLocale() !== null || getCachedIpLocale() !== null) return
    void detectIpLocale(getDirectApiBaseUrl())
  }, [])

  const setLocale = useCallback((next: Locale) => {
    persistLocale(next)
    setLocaleState(next)
  }, [])

  const t = useCallback(
    (key: DictKey, vars?: Record<string, string | number>) => {
      const dict = DICTS[locale]
      const template = dict[key] ?? DICTS.zh[key] ?? key
      return interpolate(template, vars)
    },
    [locale],
  )

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t])

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

/** 读取当前语言与翻译函数。 */
export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext)
  if (!ctx) {
    // 兜底：Provider 缺失时仍能渲染，避免整页白屏
    const fallbackLocale = getLocale()
    return {
      locale: fallbackLocale,
      setLocale: persistLocale,
      t: (key, vars) => interpolate(DICTS[fallbackLocale][key] ?? DICTS.zh[key] ?? key, vars),
    }
  }
  return ctx
}

/** 只要翻译函数时用这个，省一次解构。 */
export function useT(): LocaleContextValue['t'] {
  return useLocale().t
}
