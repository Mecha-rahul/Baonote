import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import IconBtn from './IconBtn.jsx'
import { useCanvasStore } from '../state/useCanvasStore.js'
import useProjectsStore from '../state/useProjectsStore.js'
import { exportBoardPdf } from '../lib/exportBoard.js'

/**
 * Quiet export icon button (no big accent square) floating bottom-right,
 * in the same surface style as the other controls. Saves the whole board
 * (every card and arrow) as a PDF named after the active project.
 */
export default function ExportButton() {
  const cardCount = useCanvasStore((s) => s.cards.length)
  const projects = useProjectsStore((s) => s.projects)
  const activeProjectId = useProjectsStore((s) => s.activeProjectId)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const project = projects.find((p) => p.id === activeProjectId)

  const handleExport = async () => {
    if (busy || cardCount === 0) return
    setBusy(true)
    setError('')
    try {
      await exportBoardPdf(project?.label)
    } catch (err) {
      setError(err?.message || 'Could not export the board.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {error && (
        <p
          role="alert"
          className="max-w-56 rounded-lg border border-border bg-surface px-2 py-1 text-xs text-text shadow-pop"
        >
          {error}
        </p>
      )}
      <IconBtn
        label="Export"
        hint="PDF"
        icon={
          busy
            ? () => <Loader2 size={18} strokeWidth={1.75} aria-hidden="true" className="animate-spin" />
            : Download
        }
        onClick={handleExport}
        disabled={busy || cardCount === 0}
        variant="solid"
      />
    </div>
  )
}
