import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { BetaBadge } from '@/components/BetaBadge'
import { LanguageToggle } from '@/components/LanguageSwitch'
import { useLocale } from '@/contexts/LocaleContext'

type LegalLayoutProps = {
  title: string
  lastUpdated: string
  children: ReactNode
}

/** 法务页共享外壳：顶部返回首页、标题与更新日期、底部互链，统一跟随全站皮肤与语言。 */
export function LegalLayout({ title, lastUpdated, children }: LegalLayoutProps) {
  const { t } = useLocale()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <div className="min-h-screen ed-canvas text-ink">
      <header className="border-b border-hairline px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-500 hover:text-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('nav.backHome')}
          </Link>
          <div className="flex items-center gap-3">
            <LanguageToggle />
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-ink rounded-lg flex items-center justify-center shrink-0 neo:rounded-none">
                <span className="text-paper font-black text-[10px] italic">CV</span>
              </div>
              <span className="text-sm font-bold text-ink">{t('nav.brand')}</span>
              <BetaBadge className="translate-y-[-5px]" />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        <h1 className="font-serif text-3xl font-bold text-ink mb-2">{title}</h1>
        <p className="text-sm text-ink-400 mb-10">{t('legal.lastUpdated', { date: lastUpdated })}</p>
        <div className="space-y-8">{children}</div>
      </main>

      <footer className="border-t border-hairline px-6 py-8">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-500">
          <Link to="/terms" className="hover:text-ink transition-colors">
            {t('footer.terms')}
          </Link>
          <Link to="/privacy" className="hover:text-ink transition-colors">
            {t('footer.privacy')}
          </Link>
        </div>
      </footer>
    </div>
  )
}

/** 法务页内的一节：小标题 + 正文。 */
export function LegalSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-bold text-ink mb-3">{heading}</h2>
      <div className="space-y-3 text-[15px] leading-relaxed text-ink-700">
        {children}
      </div>
    </section>
  )
}

/** 法务页正文常用的无序列表。 */
export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc pl-5 space-y-1.5 marker:text-ink-400">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}

export const SUPPORT_EMAIL = 'support@cococv.cn'
