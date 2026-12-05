/**
 * Beta 角标：标识当前为测试版。
 * 挂在 Logo / 弹窗标题旁，让用户知道产品仍在打磨，对不完美处多一分包容。
 */
export function BetaBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border border-hairline bg-paper-100 px-1.5 py-0.5 text-[10px] font-medium uppercase leading-none tracking-[0.06em] text-ink-500 neo:rounded-none neo:border-black neo:bg-amber-300 neo:font-bold neo:text-black ${className}`}
      title="当前为测试版，部分功能仍在打磨"
    >
      Beta
    </span>
  )
}
