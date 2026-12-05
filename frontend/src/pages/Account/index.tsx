import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, LogOut, ArrowLeft, ShieldCheck, Activity } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { fetchUserEntitlement, type UserEntitlement } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { useLocale } from '@/contexts/LocaleContext'

const PLAN_COLOR: Record<string, string> = {
  free: 'bg-paper-100 text-ink-700',
  starter: 'bg-brand-soft text-brand-deep',
  pro: 'bg-purple-50 text-purple-600 dark:bg-purple-950/40 dark:text-purple-300',
}

export default function AccountPage() {
  const { user, isAuthenticated, logout, loading } = useAuth()
  const { t } = useLocale()
  const navigate = useNavigate()
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null)

  const planLabel: Record<string, string> = {
    free: t('account.planFree'),
    starter: 'Starter',
    pro: 'Pro',
  }

  useEffect(() => {
    if (!isAuthenticated) return
    let active = true
    fetchUserEntitlement()
      .then((ent) => {
        if (active) setEntitlement(ent)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isAuthenticated])

  if (loading) {
    return (
      <div className="h-screen ed-canvas flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-hairline border-t-brand rounded-full animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="h-screen ed-canvas text-ink flex flex-col items-center justify-center gap-4">
        <p className="text-ink-500">{t('account.loginFirst')}</p>
        <Link to="/" className="text-brand hover:underline text-sm">{t('nav.backHome')}</Link>
      </div>
    )
  }

  const plan = entitlement?.plan ?? user?.plan ?? 'free'
  const dailyUsage = entitlement?.daily_usage_count ?? 0

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  return (
    <div className="min-h-screen ed-canvas text-ink">
      <div className="max-w-lg mx-auto px-4 py-10">
        <Link
          to="/my-resumes"
          className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('account.backToList')}
        </Link>

        <h1 className="font-serif text-2xl font-bold text-ink mb-8">{t('account.title')}</h1>

        {/* 个人信息卡 */}
        <div className="ed-card p-6 mb-4">
          <h2 className="text-xs font-semibold text-ink-400 uppercase tracking-wider mb-4">{t('account.profile')}</h2>
          <div className="flex items-center gap-4">
            <Avatar
              src={user?.image}
              name={user?.username}
              email={user?.email}
              className="w-14 h-14 bg-brand-soft text-brand border-transparent"
              textClassName="text-xl"
            />
            <div>
              <p className="font-semibold text-ink flex items-center gap-2">
                {user?.username || t('account.unnamed')}
                {user?.role === 'admin' ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">{t('account.admin')}</span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-paper-100 text-ink-500">{t('account.member')}</span>
                )}
              </p>
              <p className="text-sm text-ink-500 flex items-center gap-1 mt-0.5">
                <Mail className="w-3.5 h-3.5" />
                {user?.email || t('account.noEmail')}
              </p>
            </div>
          </div>
        </div>

        {/* 账户使用概览卡 */}
        <div className="ed-card p-6 mb-4">
          <h2 className="text-xs font-semibold text-ink-400 uppercase tracking-wider mb-4">{t('account.overview')}</h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-ink-400" />
                <span className="text-sm text-ink-700">{t('account.plan')}</span>
              </div>
              <span className={`text-xs font-bold px-3 py-1 rounded-full ${PLAN_COLOR[plan] || PLAN_COLOR.free}`}>
                {planLabel[plan] || plan}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-ink-400" />
                <span className="text-sm text-ink-700">{t('account.dailyUsage')}</span>
              </div>
              <span className="text-sm font-semibold text-ink">{dailyUsage}</span>
            </div>
          </div>
        </div>

        {/* 退出 */}
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl border border-red-200 dark:border-red-900/50 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-semibold transition-colors neo:rounded-none neo:border-2 neo:border-black"
        >
          <LogOut className="w-4 h-4" />
          {t('nav.logout')}
        </button>
      </div>
    </div>
  )
}
