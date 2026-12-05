import { useEffect } from 'react'
import { buildAuthWebUrl, isAuthWebEnabled } from '@/lib/runtimeEnv'
import { useLocale } from '@/contexts/LocaleContext'

// 2026-07-17 身份统一：旧 JWT 用户名/密码表单已随 JWT 下架删除。
// 登录唯一入口 = Next.js(BetterAuth)；未配置 VITE_AUTH_WEB_URL 时无登录方式（部署必配）。
export default function LoginPage() {
  const { t } = useLocale()
  const authWebUrl = isAuthWebEnabled()
    ? buildAuthWebUrl('/account', `${window.location.origin}/workspace`)
    : ''

  useEffect(() => {
    if (authWebUrl) {
      window.location.assign(authWebUrl)
    }
  }, [authWebUrl])

  if (authWebUrl) {
    return (
      <div className="min-h-screen flex items-center justify-center ed-canvas text-ink px-4">
        <div className="w-full max-w-md ed-card p-6 text-center">
          <h1 className="font-serif text-xl font-bold text-ink">{t('login.redirectingTitle')}</h1>
          <p className="mt-3 text-sm text-ink-500">{t('login.redirectingDesc')}</p>
          <a
            href={authWebUrl}
            className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-deep neo:rounded-none"
          >
            {t('login.continue')}
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center ed-canvas text-ink px-4">
      <div className="w-full max-w-md ed-card p-6 text-center">
        <h1 className="font-serif text-xl font-bold text-ink">{t('login.unavailableTitle')}</h1>
        <p className="mt-3 text-sm text-ink-500">
          {t('login.unavailableDesc')}
        </p>
      </div>
    </div>
  )
}
