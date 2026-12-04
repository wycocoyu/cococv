/**
 * 语言切换器。
 * 两种形态：nav 用的紧凑按钮（点一下就在中英之间切），设置页用的分段控件。
 */
import { LOCALES, isFollowingSystem, type Locale } from '@/lib/i18n'
import { useLocale } from '@/contexts/LocaleContext'

/** 紧凑按钮：顶栏用。点击在中英之间切换。 */
export function LanguageToggle({ className = '' }: { className?: string }) {
  const { locale, setLocale } = useLocale()
  const next: Locale = locale === 'zh' ? 'en' : 'zh'
  const currentLabel = locale === 'zh' ? '中文' : 'EN'

  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      title={locale === 'zh' ? 'Switch to English' : '切换到中文'}
      aria-label={locale === 'zh' ? 'Switch to English' : '切换到中文'}
      className={`flex h-8 items-center justify-center rounded-md px-2 text-xs font-medium text-ink-500 transition-colors hover:bg-paper-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      {currentLabel}
    </button>
  )
}

/** 分段控件：设置页用。带「跟随系统」状态与手动选择。 */
export function LanguagePicker() {
  const { locale, setLocale, t } = useLocale()
  const following = isFollowingSystem()
  const systemLabel = LOCALES.find((l) => l.id === locale)?.nativeLabel ?? locale

  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg border border-hairline bg-paper-100 p-0.5">
        {LOCALES.map((opt) => {
          const active = locale === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLocale(opt.id)}
              aria-pressed={active}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-paper-50 text-ink shadow-elev-xs'
                  : 'text-ink-500 hover:text-ink'
              }`}
            >
              {opt.nativeLabel}
            </button>
          )
        })}
      </div>

      <p className="text-xs text-ink-500">
        {following
          ? t('settings.lang.followSystem', { lang: systemLabel })
          : t('settings.lang.manual')}
      </p>
    </div>
  )
}
