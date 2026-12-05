/**
 * 皮肤选择框：列出全部皮肤，点选即持久化并关闭。
 * 两处触发：①首次进入编辑页（从未选过皮肤，v2/index.tsx）；②顶栏「界面皮肤」按钮。
 * 首次进入不传 onClose（强制选择）；顶栏按钮传 onClose（可点遮罩取消）。
 *
 * 完整管理入口在「设置 → 界面皮肤」，这里只是快捷切换。
 */
import { createPortal } from 'react-dom'
import { useLocale } from '@/contexts/LocaleContext'
import {
  getSkinOrDefault,
  setStoredSkin,
  SKINS,
  type SkinMeta,
  type WorkspaceSkin,
} from '@/lib/skin'
import { cn } from '@/lib/utils'

interface SkinPickerModalProps {
  open: boolean
  onPicked: (skin: WorkspaceSkin) => void
  /** 传入则允许点遮罩关闭（不改皮肤）；首次进入不传，强制选择 */
  onClose?: () => void
}

/**
 * 皮肤缩略示意：用该皮肤真实的 swatches 画一张迷你界面，
 * 而不是写死两套预览——这样新增皮肤无需改这个组件。
 */
function SkinThumb({ skin }: { skin: SkinMeta }) {
  const [canvas, card, ink, accent] = skin.swatches
  const isNeo = skin.id === 'neo'
  const radius = isNeo ? '0px' : '6px'
  const border = isNeo ? `2px solid ${ink}` : `1px solid ${ink}22`
  const shadow = isNeo ? `2px 2px 0 0 ${ink}` : 'none'

  return (
    <div
      className="flex h-full flex-col gap-2 p-3"
      style={{ backgroundColor: canvas }}
    >
      <div className="h-2.5 w-16" style={{ backgroundColor: accent, borderRadius: radius }} />
      <div
        className="h-4 w-full"
        style={{ backgroundColor: card, border, borderRadius: radius, boxShadow: shadow }}
      />
      <div
        className="h-4 w-3/4"
        style={{ backgroundColor: card, border, borderRadius: radius, boxShadow: shadow }}
      />
      <div
        className="mt-auto h-2 w-20"
        style={{ backgroundColor: ink, opacity: 0.85, borderRadius: radius }}
      />
    </div>
  )
}

function SkinCard({
  skin,
  active,
  onClick,
}: {
  skin: SkinMeta
  active: boolean
  onClick: () => void
}) {
  const { t } = useLocale()
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group min-w-0 flex-1 rounded-xl border bg-paper-50 p-3 text-left transition-all hover:shadow-elev-sm neo:rounded-none neo:border-2 neo:border-black neo:bg-white neo:shadow-[3px_3px_0px_0px_#000000]',
        active
          ? 'border-brand ring-2 ring-brand/25 neo:ring-0 neo:bg-brand-soft'
          : 'border-hairline hover:border-paper-300',
      )}
    >
      <div className="h-20 overflow-hidden rounded-lg border border-hairline neo:rounded-none neo:border-black">
        <SkinThumb skin={skin} />
      </div>
      <div className="mt-2.5 flex items-center gap-1.5">
        <span className="text-sm font-semibold text-ink">{t(skin.nameKey)}</span>
        {active && (
          <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep neo:rounded-none">
            {t('settings.skin.current')}
          </span>
        )}
      </div>
      <div className="mt-0.5 text-xs leading-relaxed text-ink-500">{t(skin.descKey)}</div>
    </button>
  )
}

export function SkinPickerModal({ open, onPicked, onClose }: SkinPickerModalProps) {
  const { t } = useLocale()
  if (!open) return null

  const current = getSkinOrDefault()

  const pick = (skin: WorkspaceSkin) => {
    setStoredSkin(skin)
    onPicked(skin)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={onClose ? () => onClose() : undefined}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-hairline bg-paper-50 p-6 shadow-elev-lg neo:rounded-none neo:border-2 neo:border-black neo:bg-white neo:shadow-[8px_8px_0px_0px_#000000]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-serif text-lg font-bold text-ink">{t('settings.skin.title')}</h2>
        <p className="mt-1 text-sm text-ink-500">
          {t('skin.modalDesc')}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {SKINS.map((skin) => (
            <SkinCard
              key={skin.id}
              skin={skin}
              active={current === skin.id}
              onClick={() => pick(skin.id)}
            />
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default SkinPickerModal
