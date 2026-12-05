import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Sparkles, Wrench } from 'lucide-react'
import { LATEST_CHANGELOG } from '@/data/changelog'
import { useLocale } from '@/contexts/LocaleContext'

const SEEN_KEY = 'seen_changelog_version'

/**
 * 更新日志弹窗：每次有新版本（与 localStorage 记录不一致）时，
 * 在非工作台编辑器页面首次访问弹一次，点「知道了」后记下版本不再弹。
 */
export function ChangelogModal() {
  const location = useLocation()
  const { t } = useLocale()
  const inWorkspace = location.pathname.startsWith('/workspace')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (inWorkspace) return
    try {
      const seen = localStorage.getItem(SEEN_KEY)
      if (seen !== LATEST_CHANGELOG.version) setOpen(true)
    } catch {
      /* localStorage 不可用时静默跳过 */
    }
  }, [inWorkspace])

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, LATEST_CHANGELOG.version)
    } catch {
      /* ignore */
    }
    setOpen(false)
  }

  if (inWorkspace) return null

  const { version, date, added, fixed } = LATEST_CHANGELOG

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          onClick={dismiss}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-hairline bg-paper-50 text-ink shadow-elev-lg neo:rounded-none neo:border-2 neo:border-black neo:bg-white neo:shadow-[8px_8px_0px_0px_#000000]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative px-6 pt-6 pb-4">
              <button
                type="button"
                onClick={dismiss}
                aria-label={t('common.close')}
                className="absolute right-4 top-4 rounded-lg p-1 text-ink-400 transition-colors hover:bg-paper-100 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-white neo:rounded-none neo:border neo:border-black">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-serif text-lg font-bold text-ink">{t('changelog.whatsNew')}</h2>
                  <p className="text-xs font-medium text-ink-400">
                    v{version} · {date}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4 px-6 pb-2">
              {added && added.length > 0 && (
                <section>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
                    <Sparkles className="h-3.5 w-3.5" />
                    {t('changelog.added')}
                  </h3>
                  <ul className="space-y-1.5">
                    {added.map((item, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-ink-700">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-brand" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {fixed && fixed.length > 0 && (
                <section>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    <Wrench className="h-3.5 w-3.5" />
                    {t('changelog.fixed')}
                  </h3>
                  <ul className="space-y-1.5">
                    {fixed.map((item, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-ink-700">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-emerald-500" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <div className="px-6 py-4">
              <button
                type="button"
                onClick={dismiss}
                className="w-full rounded-xl bg-brand py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-deep active:scale-[0.99] neo:rounded-none neo:border neo:border-black"
              >
                {t('changelog.gotIt')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
