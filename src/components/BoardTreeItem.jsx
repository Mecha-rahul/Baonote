import { ChevronRight, StickyNote } from 'lucide-react'
import { nodeIcons } from '../data/boardTree.js'

/**
 * One row of the board tree: icon + label + chevron for expandable
 * boards, with hover, active (accent-soft + accent), and keyboard focus
 * states. Nesting is passed in as `children`, indented by the caller.
 *
 * Optional: `expandable`/`open`/`onToggle` drive the chevron, `onActivate`
 * reports row clicks (for selecting a project), `onDoubleClick` starts an
 * inline rename, and `action` renders a small button at the right edge
 * (kept outside the row button so controls never nest).
 */
export default function BoardTreeItem({
  node,
  depth = 0,
  expandable = false,
  open = false,
  onToggle,
  onActivate,
  onDoubleClick,
  action,
  children,
}) {
  const Icon = nodeIcons[node.kind] || StickyNote
  const isActive = Boolean(node.active)

  return (
    <li>
      <div className="group relative">
        <button
          type="button"
          title={node.label}
          aria-current={isActive ? 'true' : undefined}
          aria-expanded={expandable ? open : undefined}
          onClick={() => {
            onActivate?.(node)
            if (expandable) onToggle?.(!open)
          }}
          onDoubleClick={onDoubleClick}
          style={{ paddingLeft: `${8 + depth * 16}px` }}
          className={`flex h-8 w-full items-center gap-2 rounded-lg text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
            action ? 'pr-8' : 'pr-2'
          } ${
            isActive
              ? 'bg-accent-soft font-medium text-accent hover:bg-accent-soft'
              : 'text-text-muted hover:bg-surface-hover hover:text-text'
          }`}
        >
          <Icon
            size={14}
            strokeWidth={1.75}
            aria-hidden="true"
            className={`shrink-0 ${isActive ? 'text-accent' : 'text-text-muted'}`}
          />
          <span className="min-w-0 flex-1 truncate">{node.label}</span>
          {expandable && (
            <ChevronRight
              size={12}
              strokeWidth={2}
              aria-hidden="true"
              className={`shrink-0 text-text-muted transition-transform duration-150 ${
                open ? 'rotate-90' : ''
              } ${action ? 'mr-[18px]' : ''}`}
            />
          )}
        </button>
        {action && (
          <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
            {action}
          </span>
        )}
      </div>
      {children}
    </li>
  )
}
