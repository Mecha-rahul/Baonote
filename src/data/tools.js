import {
  MousePointer2,
  StickyNote,
  Link2,
  ListTodo,
  Code,
  ArrowUpRight,
  ImagePlus,
  Upload,
  Pencil,
  Trash2,
} from 'lucide-react'

/**
 * Bottom toolbar tools (horizontal, in display order). `key` = shortcut.
 *
 * Two kinds of entries:
 *  - tools (no `action`): clicking makes them the active tool
 *  - actions (`action` set): clicking runs something once and the active tool
 *    stays as it was. Handled in layout/BottomToolbar.jsx.
 */
export const TOOLS = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { id: 'note', label: 'Note', key: 'N', icon: StickyNote },
  { id: 'link', label: 'Link', key: 'L', icon: Link2 },
  { id: 'todo', label: 'To-do', key: 'T', icon: ListTodo },
  { id: 'code', label: 'Code', key: 'C', icon: Code },
  { id: 'line', label: 'Line', key: 'A', icon: ArrowUpRight },
  { id: 'add-image', label: 'Add image', key: 'I', icon: ImagePlus, action: 'add-image' },
  { id: 'export', label: 'Export as PDF', key: 'U', icon: Upload, action: 'export' },
  { id: 'draw', label: 'Draw', key: 'D', icon: Pencil },
  { id: 'divider', divider: true },
  { id: 'trash', label: 'Delete selected', key: 'X', icon: Trash2, action: 'delete' },
]

export function isTextInputTarget(target) {
  if (!target || typeof target.tagName !== 'string') return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}
