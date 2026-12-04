/**
 * Workspace 编辑器的视觉基线。
 *
 * 基础类 = Editorial 高级质感（暖纸白 / 墨黑 / 发丝边 / 圆角 / 柔和投影），
 * 全部走 paper / ink / hairline / brand 这组 CSS 变量，四套皮肤自动跟随。
 * NEO 粗野风的结构差异（1px 黑描边、2px 硬阴影、直角、等宽大写）由 neo: 变体覆盖。
 *
 * 2px 实线仅用于主要操作，2px 虚线仅用于「新增」入口，避免页面到处都是粗框。
 */
export const EDITOR_PANEL_CLASS =
  'space-y-4 p-4 rounded-xl bg-paper-50 neo:rounded-none neo:bg-[#F7F7F2] dark:bg-neutral-900/30'

export const EDITOR_ITEM_CLASS =
  'overflow-hidden rounded-xl border border-hairline bg-paper-50 shadow-elev-xs ' +
  'transition-[border-color,box-shadow,opacity] duration-200 hover:border-paper-300 hover:shadow-elev-sm ' +
  'neo:rounded-none neo:border-black neo:bg-white neo:shadow-[2px_2px_0px_0px_#000000] neo:hover:shadow-[2px_2px_0px_0px_#000000] ' +
  'dark:border-white dark:bg-[#1C1C1C] dark:shadow-[2px_2px_0px_0px_#ffffff]'

export const EDITOR_ITEM_HEADER_CLASS =
  'flex min-h-16 cursor-pointer select-none items-center justify-between gap-3 px-4 py-3'

export const EDITOR_ITEM_BODY_CLASS =
  'space-y-5 border-t border-hairline px-4 py-4 neo:border-black dark:border-white'

export const EDITOR_LABEL_CLASS =
  'block min-h-5 text-sm font-medium text-ink-500 ' +
  'neo:font-mono neo:text-xs neo:font-bold neo:text-[#444850] dark:text-neutral-300'

export const EDITOR_CONTROL_CLASS =
  'w-full min-h-11 rounded-xl border border-hairline bg-paper-50 px-3 py-2 text-ink ' +
  'transition-[border-color,box-shadow] duration-150 placeholder:text-ink-400 ' +
  'focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20 ' +
  'neo:rounded-none neo:border-black neo:bg-white neo:text-slate-700 neo:focus-visible:ring-blue-700 ' +
  'dark:border-white dark:bg-[#1C1C1C] dark:text-neutral-200'

export const EDITOR_COMPOSITE_CONTROL_CLASS =
  'overflow-hidden rounded-xl border border-hairline bg-paper-50 ' +
  'transition-[border-color,box-shadow] duration-150 ' +
  'focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 ' +
  'neo:rounded-none neo:border-black neo:bg-white neo:focus-within:ring-blue-700 ' +
  'dark:border-white dark:bg-[#1C1C1C]'

export const EDITOR_INSET_CLASS =
  'rounded-xl border border-hairline bg-paper-100 p-3 ' +
  'neo:rounded-none neo:border-black neo:bg-[#ECEDE9] dark:border-white dark:bg-neutral-900/50'

export const EDITOR_ADD_BUTTON_CLASS =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-paper-300 px-4 py-3 text-ink-500 ' +
  'transition-colors duration-200 hover:border-ink-300 hover:bg-paper-100 hover:text-ink ' +
  'neo:rounded-none neo:border-2 neo:border-black neo:text-slate-600 neo:hover:border-primary neo:hover:bg-primary/5 ' +
  'dark:border-white dark:text-neutral-400'

export const EDITOR_DRAG_HINT_CLASS =
  'flex items-center gap-1.5 px-1 text-xs text-ink-500 neo:text-slate-500 dark:text-neutral-400'
