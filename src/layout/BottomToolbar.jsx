import { useCallback, useEffect, useRef, useState } from 'react'
import useUiStore from '../state/useUiStore.js'
import { useCanvasStore } from '../state/useCanvasStore.js'
import useProjectsStore from '../state/useProjectsStore.js'
import { TOOLS, isTextInputTarget } from '../data/tools.js'
import { buildImageCard } from '../lib/cardDefaults.js'
import { screenToCanvas } from '../lib/coords.js'
import { exportBoardPdf } from '../lib/exportBoard.js'
import { readImageFile } from '../lib/imageFile.js'
import ToolButton from '../components/ToolButton.jsx'
import Divider from '../components/Divider.jsx'

const PEN_COLORS = ['#d946ef', '#ef4444', '#f59e0b', '#22c55e', '#14b8a6', '#9ca3af']
const PEN_SIZES = [2, 4, 8]

/**
 * Floating, centered pill toolbar with the board tools laid out
 * horizontally: Select, Note, Link, To-do, Code, Line, Add image,
 * Export, Draw | Delete. Icon tools (not text tabs) with even spacing
 * and dividers between groups.
 *
 * Most buttons are tools (they stay active until you pick another). Three are
 * one-shot actions: Add image (opens the file picker), Export (saves a PDF) and
 * Delete (removes what is selected). Keyboard shortcuts (V/N/L/T/C/A/I/U/D/X)
 * work when no text input is focused.
 */
export default function BottomToolbar() {
  const activeTool = useUiStore((s) => s.activeTool)
  const setActiveTool = useUiStore((s) => s.setActiveTool)
  const drawColor = useUiStore((s) => s.drawColor)
  const drawSize = useUiStore((s) => s.drawSize)
  const setDrawColor = useUiStore((s) => s.setDrawColor)
  const setDrawSize = useUiStore((s) => s.setDrawSize)

  // Delete only does something when a card or an arrow is selected
  const hasSelection = useCanvasStore((s) => s.selectedIds.length > 0 || !!s.selectedEdgeId)

  const fileInputRef = useRef(null)
  const flashTimerRef = useRef(null)
  const [busy, setBusy] = useState(false) // true while a PDF export runs
  const [message, setMessage] = useState('') // short error shown above the toolbar

  // show a message for a few seconds
  const flash = useCallback((text) => {
    setMessage(text)
    window.clearTimeout(flashTimerRef.current)
    flashTimerRef.current = window.setTimeout(() => setMessage(''), 4000)
  }, [])

  useEffect(() => () => window.clearTimeout(flashTimerRef.current), [])

  // ----- image picker -----
  const handleFiles = async (event) => {
    const files = [...(event.target.files ?? [])]
    event.target.value = '' // so picking the same file again still fires onChange
    if (files.length === 0) return

    // drop the pictures near the middle of what you are looking at
    const canvasEl = document.querySelector('.canvas')
    const rect = canvasEl?.getBoundingClientRect()
    const { viewport, addCard } = useCanvasStore.getState()
    const center = screenToCanvas((rect?.width ?? 800) / 2, (rect?.height ?? 600) / 2, viewport)

    const failed = []
    let placed = 0
    for (const file of files) {
      try {
        const image = await readImageFile(file)
        const offset = placed * 28 // several files cascade instead of stacking exactly
        addCard(buildImageCard(image, center.x + offset, center.y + offset, file.name))
        placed += 1
      } catch (err) {
        failed.push(err?.message || `Could not add "${file.name}".`)
      }
    }
    if (failed.length > 0) flash(failed[0])
  }

  // ----- export -----
  const projects = useProjectsStore((s) => s.projects)
  const activeProjectId = useProjectsStore((s) => s.activeProjectId)

  const runExport = useCallback(async () => {
    if (busy) return
    const project = projects.find((p) => p.id === activeProjectId)
    setBusy(true)
    try {
      await exportBoardPdf(project?.label)
    } catch (err) {
      flash(err?.message || 'Could not export the board.')
    } finally {
      setBusy(false)
    }
  }, [busy, projects, activeProjectId, flash])

  // ----- one entry point for tools and actions (buttons and keyboard shortcuts) -----
  const run = useCallback(
    (tool) => {
      switch (tool.action) {
        case 'add-image':
          fileInputRef.current?.click()
          return
        case 'export':
          runExport()
          return
        case 'delete':
          useCanvasStore.getState().deleteSelected()
          return
        default:
          setActiveTool(tool.id)
      }
    },
    [runExport, setActiveTool],
  )

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (isTextInputTarget(e.target)) return
      const tool = TOOLS.find((t) => t.key && t.key.toLowerCase() === e.key.toLowerCase())
      if (tool) run(tool)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [run])

  return (
    <>
      {/* hidden file picker behind the "Add image" button */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFiles}
      />

      {/* pen options, only while the Draw tool is active; error messages share the spot */}
      {(activeTool === 'draw' || message) && (
        <div className="absolute bottom-28 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2 sm:bottom-16">
          {message && (
            <p
              role="alert"
              className="max-w-72 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text shadow-pop"
            >
              {message}
            </p>
          )}
          {activeTool === 'draw' && (
            <div
              role="group"
              aria-label="Pen options"
              className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 shadow-panel"
            >
              {PEN_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Pen color ${color}`}
                  aria-pressed={drawColor === color}
                  onClick={() => setDrawColor(color)}
                  className={`h-5 w-5 rounded-full border border-border transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    drawColor === color ? 'scale-110 ring-2 ring-accent' : ''
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
              <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
              {PEN_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-label={`Pen size ${size}`}
                  aria-pressed={drawSize === size}
                  onClick={() => setDrawSize(size)}
                  className={`flex h-6 w-6 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    drawSize === size ? 'bg-accent-soft' : 'hover:bg-surface-hover'
                  }`}
                >
                  <span
                    className="rounded-full bg-text"
                    style={{ width: size + 2, height: size + 2 }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="absolute bottom-16 left-1/2 z-30 w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 overflow-x-auto overscroll-contain no-scrollbar sm:bottom-4 sm:w-auto sm:max-w-none">
        <div
          role="toolbar"
          aria-label="Board tools"
          aria-orientation="horizontal"
          className="mx-auto flex w-max items-center gap-1 rounded-full border border-border bg-surface px-1.5 py-1.5 shadow-panel"
        >
          {TOOLS.map((tool, i) =>
            tool.divider ? (
              <Divider key={`${tool.id}-${i}`} />
            ) : (
              <ToolButton
                key={tool.id}
                tool={tool}
                // actions are never "on"; only real tools show as active
                active={!tool.action && activeTool === tool.id}
                disabled={
                  (tool.action === 'delete' && !hasSelection) ||
                  (tool.action === 'export' && busy)
                }
                onClick={() => run(tool)}
              />
            ),
          )}
        </div>
      </div>
    </>
  )
}
