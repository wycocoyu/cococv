/**
 * 全站皮肤集中管理（模式照抄 lib/theme.ts）：
 * - 单一数据源：localStorage 的 workspace-skin
 * - data-skin 属性挂 <html>，CSS 变量按皮肤整组覆盖（见 tailwind.css）
 * - setStoredSkin 写入并广播 workspace-skin-change，跨组件实例同步
 *
 * 颜色走 CSS 变量（--ed-*），因此新增皮肤只需在 tailwind.css 加一组变量块，
 * 不需要再写一套 tailwind 变体类。只有「结构」差异（边框粗细 / 硬阴影 / 圆角）
 * 才需要变体类，目前仅 NEO 用 neo: 变体。
 */
import type { DictKey } from '@/i18n/dict'

export type WorkspaceSkin = 'paper' | 'neo' | 'draft' | 'ink' | 'aurora'

export const SKIN_KEY = 'workspace-skin'
export const SKIN_EVENT = 'workspace-skin-change'

export interface SkinMeta {
  id: WorkspaceSkin
  /** 展示名（中文兜底） */
  name: string
  /** 展示名字典键 */
  nameKey: DictKey
  /** 一句话说明风格取向（中文兜底） */
  desc: string
  /** 说明字典键 */
  descKey: DictKey
  /** 预览色板：[画布, 卡片, 文字, 强调] */
  swatches: [string, string, string, string]
  /** 预览里的一行示例标题色 */
  inkOnCanvas: string
}

/**
 * 皮肤清单。顺序即设置页展示顺序，paper 为默认。
 * 命名与视觉参考：
 * - paper  纸白：Anthropic / Kimi 的暖纸白 + 暖墨黑，衬线标题，最克制
 * - neo    粗野：黑粗边 + 硬投影 + 直角，原有皮肤
 * - draft  草稿：NewJeans Right Now 方格纸 + 粗笔刷 + 单一亮蓝
 * - ink    墨夜：claude.ai 应用的暖调深色
 * - aurora 极光：MiniMax 式的紫色渐变强调 + 毛玻璃
 */
export const SKINS: SkinMeta[] = [
  {
    id: 'paper',
    name: '纸白',
    nameKey: 'skin.paper.name',
    desc: '暖纸白配墨黑，衬线标题，最克制耐看',
    descKey: 'skin.paper.desc',
    swatches: ['#FAF9F5', '#FFFFFF', '#141413', '#4285F4'],
    inkOnCanvas: '#141413',
  },
  {
    id: 'neo',
    name: '粗野',
    nameKey: 'skin.neo.name',
    desc: '黑粗边、硬投影、直角，个性强烈',
    descKey: 'skin.neo.desc',
    swatches: ['#F6F3EC', '#FFFFFF', '#0A0A0A', '#4285F4'],
    inkOnCanvas: '#0A0A0A',
  },
  {
    id: 'draft',
    name: '草稿',
    nameKey: 'skin.draft.name',
    desc: '方格纸配粗笔刷，只用白与一个蓝',
    descKey: 'skin.draft.desc',
    swatches: ['#FFFFFF', '#F4F7FB', '#0A0A0B', '#3D9BE9'],
    inkOnCanvas: '#0A0A0B',
  },
  {
    id: 'ink',
    name: '墨夜',
    nameKey: 'skin.ink.name',
    desc: '暖调深色，长时间阅读不刺眼',
    descKey: 'skin.ink.desc',
    swatches: ['#191919', '#262626', '#FAF9F5', '#78A0FF'],
    inkOnCanvas: '#FAF9F5',
  },
  {
    id: 'aurora',
    name: '极光',
    nameKey: 'skin.aurora.name',
    desc: '紫色渐变强调，毛玻璃质感',
    descKey: 'skin.aurora.desc',
    swatches: ['#FCFBFD', '#FFFFFF', '#18181B', '#7C5CFF'],
    inkOnCanvas: '#18181B',
  },
]

/** 旧版本只有 neo / fresh 两个值，fresh 是当前默认皮肤，迁移到 paper */
const LEGACY_SKIN_MAP: Record<string, WorkspaceSkin> = {
  fresh: 'paper',
}

function isWorkspaceSkin(v: string): v is WorkspaceSkin {
  return v === 'paper' || v === 'neo' || v === 'draft' || v === 'ink' || v === 'aurora'
}

/** 返回 null 表示用户从未选过皮肤（用于决定是否弹首次选择框） */
export function getStoredSkin(): WorkspaceSkin | null {
  try {
    const v = localStorage.getItem(SKIN_KEY)
    if (!v) return null
    if (isWorkspaceSkin(v)) return v
    const migrated = LEGACY_SKIN_MAP[v]
    if (migrated) {
      // 顺手把迁移结果写回，避免每次读取都重新映射
      localStorage.setItem(SKIN_KEY, migrated)
      return migrated
    }
  } catch {}
  return null
}

export function getSkinOrDefault(): WorkspaceSkin {
  return getStoredSkin() ?? 'paper'
}

export function getSkinMeta(skin: WorkspaceSkin): SkinMeta {
  return SKINS.find((s) => s.id === skin) ?? SKINS[0]
}

/** 皮肤属性挂 <html>（与深色模式的 .dark 同级），Landing/Workspace 全站统一生效 */
export function applySkinAttr(skin: WorkspaceSkin): void {
  document.documentElement.setAttribute('data-skin', skin)
}

export function setStoredSkin(skin: WorkspaceSkin): void {
  try {
    localStorage.setItem(SKIN_KEY, skin)
  } catch {}
  applySkinAttr(skin)
  window.dispatchEvent(new CustomEvent(SKIN_EVENT, { detail: skin }))
}
