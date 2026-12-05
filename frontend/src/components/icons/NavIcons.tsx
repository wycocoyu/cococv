import { cn } from '@/lib/utils'

interface NavIconProps {
  className?: string
  active?: boolean
}

/** 编辑简历：斜执钢笔 + 书写基线（双色轻填充） */
export function EditResumeIcon({ className, active = false }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <path
        d="M13.35 3.35a1.85 1.85 0 0 1 2.62 2.62l-8.1 8.1-3.57.95.95-3.57 8.1-8.1Z"
        fill="currentColor"
        fillOpacity={active ? 0.18 : 0.07}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.75 4.95l2.62 2.62"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M11.2 16.5h5.4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** AI 助手：现代双星芒图标（替代呆板机器人） */
export function AiSparkIcon({ className, active = false }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <path
        d="M9 3.2c.68 3.65 2.15 5.12 5.8 5.8-3.65.68-5.12 2.15-5.8 5.8-.68-3.65-2.15-5.12-5.8-5.8 3.65-.68 5.12-2.15 5.8-5.8Z"
        fill="currentColor"
        fillOpacity={active ? 0.2 : 0.08}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15.4 2.2c.25 1.25.8 1.8 2.05 2.05-1.25.25-1.8.8-2.05 2.05-.25-1.25-.8-1.8-2.05-2.05 1.25-.25 1.8-.8 2.05-2.05Z"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.16}
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 我的简历：叠层简历卡片（体现简历合集而非普通单页文件） */
export function MyResumesIcon({ className, active = false }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <path
        d="M6.7 4.4V3.6A1.6 1.6 0 0 1 8.3 2h6.2a1.6 1.6 0 0 1 1.6 1.6v9.8a1.6 1.6 0 0 1-1.6 1.6h-.9"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={active ? 0.72 : 0.65}
      />
      <rect
        x="3.6"
        y="4.6"
        width="10"
        height="13.2"
        rx="2"
        fill="currentColor"
        fillOpacity={active ? 0.17 : 0.07}
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M6.2 8.4h3.2M6.2 11.4h4.8M6.2 14.2h3.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** 模板广场：不对称 Bento 版式网格（体现排版模板而非呆板四宫格） */
export function TemplatesIcon({ className, active = false }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect
        x="2.8"
        y="3"
        width="6.4"
        height="14"
        rx="1.8"
        fill="currentColor"
        fillOpacity={active ? 0.2 : 0.08}
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <rect
        x="11.2"
        y="3"
        width="6"
        height="6.2"
        rx="1.6"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <rect
        x="11.2"
        y="11.2"
        width="6"
        height="5.8"
        rx="1.6"
        fill="currentColor"
        fillOpacity={active ? 0.15 : 0.06}
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

/** 后台管理：带勾选盾牌（与主导航双色风格统一） */
export function AdminShieldIcon({ className, active = false }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <path
        d="M10 2.5 16.2 5v4.5c0 3.7-2.6 6.5-6.2 8-3.6-1.5-6.2-4.3-6.2-8V5L10 2.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.18 : 0.07}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.5 10.1 9.3 11.9 12.8 8.3"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
