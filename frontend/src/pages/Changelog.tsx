import { Sparkles, Wrench } from 'lucide-react'
import { useState } from 'react'
import { LegalLayout } from './Legal/LegalLayout'
import { CHANGELOG, LATEST_CHANGELOG } from '@/data/changelog'
import { useLocale } from '@/contexts/LocaleContext'

/** 默认展开的最近版本条数，更早的折叠到「查看全部历史」后 */
const RECENT_COUNT = 12

/** 更新日志页：复用法务页外壳，倒序展示版本历史，默认只展开最近若干条。 */
export default function Changelog() {
  const { t } = useLocale()
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? CHANGELOG : CHANGELOG.slice(0, RECENT_COUNT)
  const hiddenCount = CHANGELOG.length - visible.length

  return (
    <LegalLayout title={t('changelog.title')} lastUpdated={LATEST_CHANGELOG.date}>
      <div className="space-y-10">
        {visible.map(({ version, date, added, fixed }) => (
          <section key={version}>
            <div className="mb-4 flex items-baseline gap-3">
              <h2 className="font-serif text-lg font-bold text-ink">v{version}</h2>
              <span className="text-sm text-ink-400">{date}</span>
            </div>

            {added && added.length > 0 && (
              <div className="mb-4">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('changelog.added')}
                </h3>
                <ul className="space-y-1.5">
                  {added.map((item, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-[15px] leading-relaxed text-ink-700"
                    >
                      <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-brand" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {fixed && fixed.length > 0 && (
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  <Wrench className="h-3.5 w-3.5" />
                  {t('changelog.fixed')}
                </h3>
                <ul className="space-y-1.5">
                  {fixed.map((item, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-[15px] leading-relaxed text-ink-700"
                    >
                      <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-emerald-500" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
      {hiddenCount > 0 && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="rounded-lg border border-hairline bg-paper-50 px-4 py-2 text-sm font-medium text-ink-500 transition-colors hover:border-paper-300 hover:text-ink neo:rounded-none neo:border-black"
          >
            {t('changelog.viewAll', { n: hiddenCount })}
          </button>
        </div>
      )}
    </LegalLayout>
  )
}
