import { ChevronRight } from 'lucide-react'
import useProjectsStore from '../state/useProjectsStore.js'

/**
 * Breadcrumb trail. Parent segments are muted, the current board is
 * bold in text color; all segments are link-style with hover states.
 * The current segment follows the active project, so renames show up here.
 */
export default function Breadcrumb() {
  const projects = useProjectsStore((s) => s.projects)
  const activeProjectId = useProjectsStore((s) => s.activeProjectId)
  const active = projects.find((p) => p.id === activeProjectId)

  const segments = [
    { id: 'home', label: 'Home' },
    { id: active?.id ?? 'project', label: active?.label ?? 'Untitled', current: true },
  ]
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
      {segments.map((seg, i) => (
        <span key={seg.id} className="flex min-w-0 items-center gap-1.5">
          {i > 0 && <ChevronRight size={12} strokeWidth={2} className="shrink-0 text-text-muted" aria-hidden="true" />}
          <button
            type="button"
            aria-current={seg.current ? 'page' : undefined}
            className={`max-w-[92px] truncate text-sm leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:max-w-none ${
              seg.current
                ? 'font-semibold text-text underline-offset-4 hover:underline'
                : 'text-text-muted hover:text-text'
            }`}
          >
            {seg.label}
          </button>
        </span>
      ))}
    </nav>
  )
}
