import { useId } from 'react'
import { BetaBadge } from '@/components/BetaBadge'
import { useLocale } from '@/contexts/LocaleContext'

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showText?: boolean
  showBeta?: boolean
  className?: string
}

/**
 * CocoCV 品牌徽标：无外框的独立流体双 C 丝带标识（参考 Clico / ToneBird 的轻盈无框设计），
 * 在浅色与深色画布上均有清晰识别度。
 */
export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const gradId = useId()
  const sizeClass =
    size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-9 w-9' : 'h-7 w-7'

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={`shrink-0 transition-transform duration-200 group-hover:scale-[1.06] ${sizeClass}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6372FF" />
          <stop offset="55%" stopColor="#4454E8" />
          <stop offset="100%" stopColor="#2E3FD8" />
        </linearGradient>
      </defs>
      {/* 外环流体 C 弧 */}
      <path
        d="M23.8 9.2A10.8 10.8 0 1 0 23.8 22.8"
        stroke={`url(#${gradId})`}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* 内嵌小 C 弧（呼应 Coco 双音节与精致排版节奏） */}
      <path
        d="M19.8 12.6a5.4 5.4 0 1 0 0 6.8"
        stroke={`url(#${gradId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.72"
      />
      {/* 右侧轻盈焦点圆点 */}
      <circle cx="24.2" cy="16" r="2.3" fill="#4454E8" />
    </svg>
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

  const textClass =
    size === 'sm'
      ? 'text-[14px]'
      : size === 'lg'
        ? 'text-[20px]'
        : 'text-[16px]'

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <BrandMark size={size} />
      {showText && (
        <span
          className={`truncate font-sans font-semibold tracking-[-0.03em] text-ink neo:font-mono neo:uppercase neo:tracking-wide ${textClass}`}
        >
          {brandText}
        </span>
      )}
      {showBeta && <BetaBadge />}
    </span>
  )
}
