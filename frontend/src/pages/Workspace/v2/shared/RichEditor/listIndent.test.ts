// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import BulletList from '@tiptap/extension-bullet-list'
import OrderedList from '@tiptap/extension-ordered-list'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LimitedListItem,
  MAX_LIST_INDENT_MESSAGE,
  getListItemNestingLevel,
  indentListItem,
  isListIndentDisabled,
} from './listIndent'

vi.mock('@/lib/toast', () => {
  const toast = vi.fn()
  return { toast }
})

import { toast } from '@/lib/toast'

const toastMock = vi.mocked(toast)

/**
 * 复刻 RichEditor 的扩展组合，保证测试语义与线上编辑器一致
 */
const createEditor = (content: string) =>
  new Editor({
    extensions: [
      StarterKit.configure({
        bulletList: false,
        orderedList: false,
        listItem: false,
        underline: false,
      }),
      BulletList.configure({
        HTMLAttributes: {
          class: 'custom-list',
        },
      }),
      OrderedList.configure({
        HTMLAttributes: {
          class: 'custom-list-ordered',
        },
      }),
      LimitedListItem,
    ],
    content,
  })

/** 把光标移动到目标文本末尾，返回移动是否成功 */
const placeCursorIn = (editor: Editor, text: string): boolean => {
  let found = false
  editor.state.doc.descendants((node, pos) => {
    if (found || !node.isText || !node.text) return true
    const index = node.text.indexOf(text)
    if (index >= 0) {
      editor.commands.setTextSelection(pos + index + text.length)
      found = true
      return false
    }
    return true
  })
  return found
}

const nestedListHTML = (parent: string, child: string) =>
  `<ul class="custom-list"><li><p>${parent}</p><ul class="custom-list"><li><p>${child}</p></li></ul></li></ul>`

/** child 嵌套在 parent 的 listItem 中（不管后续是否还有兄弟项） */
const nestedItemHTML = (parent: string, child: string) =>
  `<li><p>${parent}</p><ul class="custom-list"><li><p>${child}</p></li></ul></li>`

/** 顶层 <ul> 个数：合并成功后应为 1（以相邻闭合-开口边界计数） */
const topLevelListCount = (html: string) => {
  if (!html.startsWith('<ul class="custom-list">')) return 0
  return 1 + html.slice(1).split('</ul><ul class="custom-list">').length - 1
}

describe('indentListItem', () => {
  let editor: Editor

  beforeEach(() => {
    toastMock.mockClear()
  })

  afterEach(() => {
    editor?.destroy()
  })

  it('常规场景：非首项 sink 为前一项的子项', () => {
    editor = createEditor('<ul><li><p>一级A</p></li><li><p>一级B</p></li></ul>')
    expect(placeCursorIn(editor, '一级B')).toBe(true)

    expect(indentListItem(editor)).toBe('sunk')
    expect(editor.getHTML()).toContain(nestedListHTML('一级A', '一级B'))
  })

  it('issue #124 核心场景：列表被拆成两段相邻 <ul>，首项可缩进且不产生空符号行', () => {
    editor = createEditor(
      '<ul><li><p>技能A</p></li></ul><ul><li><p>技能B</p></li><li><p>技能C</p></li></ul>',
    )
    expect(placeCursorIn(editor, '技能B')).toBe(true)

    expect(indentListItem(editor)).toBe('sunk')

    const html = editor.getHTML()
    // 两段 <ul> 合并成一段顶层列表，技能B 挂到 技能A 下面
    expect(topLevelListCount(html)).toBe(1)
    expect(html).toContain(nestedItemHTML('技能A', '技能B'))
    expect(html).toContain('<li><p>技能C</p></li>')
    // 不允许出现空的占位 listItem（空符号行）
    expect(html).not.toContain('<li><p></p>')
  })

  it('相邻两段 <ul> 均不存在的场景：文档首项兜底插入空白父级', () => {
    editor = createEditor('<ul><li><p>唯一项</p></li><li><p>第二项</p></li></ul>')
    expect(placeCursorIn(editor, '唯一项')).toBe(true)

    expect(indentListItem(editor)).toBe('sunk')
    // 首项没有可挂靠的前置项，只能挂到新建的空白父级下
    expect(editor.getHTML()).toContain(nestedItemHTML('', '唯一项'))
  })

  it('拆段列表存在多个项目时，只合并而不引入空行，且后续项目保留', () => {
    editor = createEditor(
      '<ul><li><p>A1</p></li><li><p>A2</p></li></ul><ul><li><p>B1</p></li></ul>',
    )
    expect(placeCursorIn(editor, 'B1')).toBe(true)

    expect(indentListItem(editor)).toBe('sunk')
    const html = editor.getHTML()
    // 两段 <ul> 合并成一段顶层列表，B1 挂到 A2 下面
    expect(topLevelListCount(html)).toBe(1)
    expect(html).toContain(nestedItemHTML('A2', 'B1'))
    expect(html).not.toContain('<li><p></p>')
  })

  it('已达最大层级（二级）时返回 max-depth 且不改动文档', () => {
    editor = createEditor(
      '<ul><li><p>一级A</p><ul><li><p>二级B</p></li></ul></li></ul>',
    )
    expect(placeCursorIn(editor, '二级B')).toBe(true)
    expect(getListItemNestingLevel(editor)).toBe(2)
    const before = editor.getHTML()

    expect(indentListItem(editor)).toBe('max-depth')
    expect(editor.getHTML()).toBe(before)
  })

  it('不在列表中时返回 not-in-list，不做任何改动', () => {
    editor = createEditor('<p>普通段落</p>')
    expect(placeCursorIn(editor, '普通段落')).toBe(true)
    const before = editor.getHTML()

    expect(indentListItem(editor)).toBe('not-in-list')
    expect(editor.getHTML()).toBe(before)
  })

  it('一级项层级统计为 1，isListIndentDisabled 仅在二级列表内为 true', () => {
    editor = createEditor(
      '<ul><li><p>一级A</p><ul><li><p>二级B</p></li></ul></li></ul>',
    )

    expect(placeCursorIn(editor, '一级A')).toBe(true)
    expect(getListItemNestingLevel(editor)).toBe(1)
    expect(isListIndentDisabled(editor)).toBe(false)

    expect(placeCursorIn(editor, '二级B')).toBe(true)
    expect(isListIndentDisabled(editor)).toBe(true)
  })

  it('光标不在列表中时缩进按钮保持可用（可先转为无序列表）', () => {
    editor = createEditor('<p>普通段落</p>')
    expect(placeCursorIn(editor, '普通段落')).toBe(true)
    expect(isListIndentDisabled(editor)).toBe(false)
  })

  it('缩进后可用 lift 还原层级（Shift-Tab 路径未受影响）', () => {
    editor = createEditor('<ul><li><p>一级A</p></li><li><p>一级B</p></li></ul>')
    expect(placeCursorIn(editor, '一级B')).toBe(true)
    expect(indentListItem(editor)).toBe('sunk')

    editor.commands.liftListItem('listItem')
    expect(editor.getHTML()).toContain('<ul class="custom-list"><li><p>一级A</p></li><li><p>一级B</p></li></ul>')
  })
})

describe('LimitedListItem Tab 快捷键', () => {
  let editor: Editor

  beforeEach(() => {
    toastMock.mockClear()
  })

  afterEach(() => {
    editor?.destroy()
  })

  const pressKey = (editor: Editor, key: string, shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
    editor.view.dom.dispatchEvent(event)
    return event
  }

  it('Tab 与工具栏走同一逻辑：拆段列表首项 Tab 缩进成功', () => {
    editor = createEditor(
      '<ul><li><p>技能A</p></li></ul><ul><li><p>技能B</p></li></ul>',
    )
    expect(placeCursorIn(editor, '技能B')).toBe(true)

    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    )

    expect(editor.getHTML()).toContain(nestedItemHTML('技能A', '技能B'))
    expect(editor.getHTML()).not.toContain('<li><p></p>')
  })

  it('二级子项按 Tab 消耗按键、不继续缩进，并提示已达最大层级', () => {
    editor = createEditor(
      '<ul><li><p>一级A</p><ul><li><p>二级B</p></li></ul></li></ul>',
    )
    expect(placeCursorIn(editor, '二级B')).toBe(true)
    const before = editor.getHTML()

    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    )

    expect(editor.getHTML()).toBe(before)
    expect(toastMock).toHaveBeenCalledWith(MAX_LIST_INDENT_MESSAGE)
  })
})
