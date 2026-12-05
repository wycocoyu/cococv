import { BetaBadge } from '@/components/BetaBadge'
import { useLocale } from '@/contexts/LocaleContext'

interface BrandLogoProps {
  size?: 'sm' | 'md'
  showText?: boolean
  showBeta?: boolean
  className?: string
}

/**
 * CocoCV 品牌标识：圆角墨底承载折角简历纸几何徽标 + 钴蓝折角点缀，
 * 颜色随 --ed-* 皮肤变量自适应，保留 neo 皮肤的直角硬阴影结构。
 */
export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const boxClass = size === 'sm' ? 'h-6 w-6 rounded-[7px]' : 'h-8 w-8 rounded-[9px]'
  const svgClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]'

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-ink text-paper shadow-[0_1px_2px_rgba(0,0,0,0.14)] ring-1 ring-ink/10 transition-transform duration-200 group-hover:scale-[1.04] neo:rounded-none neo:border neo:border-black neo:bg-[#4285F4] neo:text-white neo:shadow-[2px_2px_0px_0px_#000000] ${boxClass}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className={svgClass}>
        {/* 折角简历纸主体 */}
        <path
          d="M6.5 3.5h7.2L18.5 8.3V19a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5Z"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        {/* 右上折角（品牌蓝点缀） */}
        <path
          d="M13.5 3.5V7.3a1.2 1.2 0 0 0 1.2 1.2h3.8"
          stroke="rgb(var(--ed-brand))"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* 排版三条精细横线 */}
        <path
          d="M8.5 11.5h4.2M8.5 14.5h6.5M8.5 17.3h4.8"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  )
}

export function BrandLogo({
  size = 'md',
  showText = true,
  showBeta = false,
  className = '',
}: BrandLogoProps) {
  const { t } = useLocale()
  const brandText = t('nav.brand')
  const isDefaultBrand = brandText === 'CocoCV'

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <BrandMark size={size} />
      {showText && (
        <span
          className={`truncate font-sans tracking-[-0.03em] text-ink neo:font-mono neo:uppercase neo:tracking-wide ${
            size === 'sm' ? 'text-[14px]' : 'text-[16px]'
          }`}
        >
          {isDefaultBrand ? (
            <>
              <span className="font-semibold">Coco</span>
              <span className="font-bold text-brand">CV</span>
            </>
          ) : (
            <span className="font-semibold">{brandText}</span>
          )}
        </span>
      )}
      {showBeta && <BetaBadge />}
    </span>
  )
}
