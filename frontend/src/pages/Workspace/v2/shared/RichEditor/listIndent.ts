/**
 * 列表缩进共享逻辑
 * 键盘 Tab 快捷键与工具栏「增加缩进」按钮必须走同一条路径，
 * 避免列表被换行/粘贴拆成两段后，首项按 Tab 无响应（issue #124）。
 */
import type { Editor } from '@tiptap/core'
import ListItem from '@tiptap/extension-list-item'
import { toast } from '@/lib/toast'

/** 简历列表最多允许两级（实心圆点 → 空心圆点），再深排版会失控 */
export const MAX_LIST_NESTING_LEVEL = 2

export const MAX_LIST_INDENT_MESSAGE = '最多支持两级缩进，当前已到最深层级'

/** 沿选区向上统计 listItem 层数：一级条目为 1，二级子项为 2 */
export const getListItemNestingLevel = (editor: Editor): number => {
  const { $from } = editor.state.selection
  let level = 0
  for (let depth = 0; depth <= $from.depth; depth++) {
    if ($from.node(depth).type.name === 'listItem') level += 1
  }
  return level
}

export type ListIndentResult = 'sunk' | 'max-depth' | 'not-in-list' | 'noop'

/** 找到选区所在的最近一层 listItem 深度，找不到返回 -1 */
const findListItemDepth = (editor: Editor): number => {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'listItem') return depth
  }
  return -1
}

/**
 * 与紧邻的前置同类型列表合并。
 * 列表被换行/粘贴拆成两个相邻 <ul> 时，直接撤销拆段，
 * 让首项重新拥有前置兄弟，从而可以正常 sink 成上一项的子项，
 * 避免凭空多出一个带空符号的占位父级行。
 */
const joinWithPreviousList = (editor: Editor): boolean =>
  editor
    .chain()
    .focus()
    .command(({ state, tr }) => {
      const itemDepth = findListItemDepth(editor)
      if (itemDepth < 2) return false
      const listDepth = itemDepth - 1
      const { $from } = state.selection
      const indexInParent = $from.index(listDepth - 1)
      if (indexInParent <= 0) return false
      const listNode = $from.node(listDepth)
      const previousNode = $from.node(listDepth - 1).child(indexInParent - 1)
      if (previousNode.type !== listNode.type) return false
      tr.join($from.before(listDepth))
      return true
    })
    .sinkListItem('listItem')
    .run()

/**
 * 兜底：在目标项之前插入一个空白父级 listItem，再把目标 sink 进去。
 * 仅在文档第一个列表的首项（没有任何可合并的前置列表）时使用，
 * 视觉上的空符号行是结构上不可避免的最小代价。
 */
const insertParentAndSink = (editor: Editor): boolean =>
  editor
    .chain()
    .focus()
    .command(({ state, tr }) => {
      const itemDepth = findListItemDepth(editor)
      if (itemDepth < 1) return false
      const listItemType = state.schema.nodes.listItem
      const paragraphType = state.schema.nodes.paragraph
      if (!listItemType || !paragraphType) return false
      const { $from } = state.selection
      tr.insert(
        $from.before(itemDepth),
        listItemType.create(null, paragraphType.create()),
      )
      return true
    })
    .sinkListItem('listItem')
    .run()

/**
 * 统一缩进入口：Tab 快捷键与工具栏按钮共用。
 * 依次为：正常 sink → 合并前置拆段列表再 sink → 插入空白父级再 sink。
 */
export const indentListItem = (editor: Editor): ListIndentResult => {
  if (!editor.isActive('listItem')) return 'not-in-list'
  if (getListItemNestingLevel(editor) >= MAX_LIST_NESTING_LEVEL) return 'max-depth'
  if (editor.chain().focus().sinkListItem('listItem').run()) return 'sunk'
  if (joinWithPreviousList(editor)) return 'sunk'
  if (insertParentAndSink(editor)) return 'sunk'
  return 'noop'
}

/** 当前缩进按钮是否应禁用（处于列表内且已达最大层级） */
export const isListIndentDisabled = (editor: Editor): boolean =>
  editor.isActive('listItem') && getListItemNestingLevel(editor) >= MAX_LIST_NESTING_LEVEL

/**
 * 限制嵌套层级的 listItem：
 * Tab/Shift-Tab 与工具栏按钮共享 indentListItem，行为保持一致。
 */
export const LimitedListItem = ListItem.extend({
  addKeyboardShortcuts() {
    const parentShortcuts = this.parent?.() ?? {}
    return {
      ...parentShortcuts,
      Tab: () => {
        if (!this.editor.isActive('listItem')) return false
        const result = indentListItem(this.editor)
        if (result === 'max-depth') toast(MAX_LIST_INDENT_MESSAGE)
        return true
      },
      'Shift-Tab': () => this.editor.commands.liftListItem(this.name),
    }
  },
})
