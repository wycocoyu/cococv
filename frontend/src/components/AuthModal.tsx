import React, { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Loader2, LogIn } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useLocale } from '@/contexts/LocaleContext'
import { buildAuthWebUrl, isAuthWebEnabled, useRuntimeFeatures } from '@/lib/runtimeEnv'

/**
 * 认证 Modal —— 统一认证入口。
 *
 * BetterAuth 启用时（VITE_AUTH_WEB_URL 已配置）：
 *   Modal 弹出后自动重定向到 Next.js 认证页 (/account)，
 *   所有登录/注册（Google + 账号密码）都在那里完成。
 *
 * BetterAuth 未启用时（独立部署）：
 *   不渲染任何内容（openModal 也不会被调用）。
 */
export const AuthModal: React.FC = () => {
  const { isModalOpen, closeModal } = useAuth()
  const { t } = useLocale()
  const { authEnabled } = useRuntimeFeatures()
  const authWebEnabled = authEnabled && isAuthWebEnabled()

  useEffect(() => {
    if (isModalOpen && authWebEnabled) {
      const url = buildAuthWebUrl(
        '/account',
        `${window.location.origin}${window.location.pathname}${window.location.search}`,
      )
      if (url) {
        closeModal()
        window.location.assign(url)
      }
    }
  }, [isModalOpen, authWebEnabled, closeModal])

  if (!authWebEnabled) return null

  return (
    <AnimatePresence>
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/45 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative w-full max-w-[400px] ed-card overflow-hidden p-10 text-center neo:shadow-[8px_8px_0px_0px_#000000]"
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-brand" />
            <button
              onClick={closeModal}
              aria-label={t('common.close')}
              className="absolute top-6 right-6 p-2 text-ink-400 hover:text-ink hover:bg-paper-100 rounded-full transition-all"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex flex-col items-center gap-4 py-8">
              <Loader2 className="w-8 h-8 text-brand animate-spin" />
              <p className="text-ink-700 font-medium">{t('login.modalLoading')}</p>
              <LogIn className="w-5 h-5 text-ink-300" />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
