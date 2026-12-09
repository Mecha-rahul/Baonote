import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Github, Eraser, CircleHelp, ExternalLink } from 'lucide-react'
import useUiStore from '../state/useUiStore.js'
import { useCanvasStore } from '../state/useCanvasStore.js'

const GITHUB_URL = 'https://github.com/Mecha-rahul/Baonote'

// every control in the app, grouped. `keys` are shown as small key caps.
const HELP = [
  {
    title: 'Tools',
    rows: [
      { keys: ['V'], text: 'Select and move cards' },
      { keys: ['N'], text: 'Note, then click the board to place it' },
      { keys: ['L'], text: 'Link card' },
      { keys: ['T'], text: 'To-do list' },
      { keys: ['C'], text: 'Code box' },
      { keys: ['A'], text: 'Line: drag from one card to another to draw an arrow' },
      { keys: ['I'], text: 'Add image from your device' },
      { keys: ['D'], text: 'Draw with the pen (pick color and size above the toolbar)' },
      { keys: ['X'], text: 'Delete the selected cards or arrow' },
    ],
  },
  {
    title: 'Moving around',
    rows: [
      { keys: ['Scroll'], text: 'Pan the board' },
      { keys: ['Ctrl', 'Scroll'], text: 'Zoom toward the cursor (Cmd on Mac)' },
      { keys: ['Space', 'Drag'], text: 'Pan (middle mouse button works too)' },
      { keys: ['Touch'], text: 'One finger pans, two fingers pinch to zoom' },
    ],
  },
  {
    title: 'Selecting and editing',
    rows: [
      { keys: ['Drag'], text: 'Draw a box on empty space to select several cards' },
      { keys: ['Shift', 'Click'], text: 'Add or remove a card from the selection' },
      { keys: ['Double-click'], text: 'Empty space makes a note; a card opens for editing' },
      { keys: ['Ctrl', 'A'], text: 'Select everything' },
      { keys: ['Delete'], text: 'Delete the selection (Backspace works too)' },
      { keys: ['Esc'], text: 'Cancel an arrow, clear the selection, back to Select' },
    ],
  },
  {
    title: 'Copy, undo and order',
    rows: [
      { keys: ['Ctrl', 'C'], text: 'Copy' },
      { keys: ['Ctrl', 'V'], text: 'Paste' },
      { keys: ['Ctrl', 'D'], text: 'Duplicate' },
      { keys: ['Ctrl', 'Z'], text: 'Undo' },
      { keys: ['Ctrl', 'Shift', 'Z'], text: 'Redo (Ctrl+Y works too)' },
      { keys: ['Ctrl', ']'], text: 'Bring to front' },
      { keys: ['Ctrl', '['], text: 'Send to back' },
    ],
  },
]

function Key({ children }) {
  return (
    <kbd className="rounded border border-border bg-surface-hover px-1.5 py-0.5 font-mono text-[11px] text-text">
      {children}
    </kbd>
  )
}

function Section({ icon: Icon, title, children }) {
  return (
    <section className="border-t border-border px-5 py-4 first:border-t-0">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-medium text-text">
        <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  )
}

/**
 * The Settings window (opened from the three-dot menu in the top bar):
 * a link to the Baonote GitHub repo, a "clean your canvas" button, and a Help
 * section listing every control. Closes with Escape, the X, or a click outside.
 */
export default function SettingsModal() {
  const open = useUiStore((s) => s.settingsOpen)
  const setOpen = useUiStore((s) => s.setSettingsOpen)
  const cardCount = useCanvasStore((s) => s.cards.length)
  const edgeCount = useCanvasStore((s) => s.edges.length)
  const clearBoard = useCanvasStore((s) => s.clearBoard)

  const [confirming, setConfirming] = useState(false) // true after the first click on "Clean canvas"
  const closeRef = useRef(null)

  const close = () => {
    setConfirming(false)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return undefined
    closeRef.current?.focus()
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setConfirming(false)
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, setOpen])

  if (!open) return null

  const empty = cardCount === 0 && edgeCount === 0

  // portal to <body> so the window sits above every floating control
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close() // click on the dark backdrop
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border bg-surface text-text shadow-pop"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="text-base font-medium">Settings</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>

        <div className="overflow-y-auto">
          <Section icon={Github} title="Baonote on GitHub">
            <p className="mb-3 text-sm text-text-muted">
              Source code, issues and updates for Baonote.
            </p>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-text transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Open on GitHub
              <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </Section>

          <Section icon={Eraser} title="Clean your canvas">
            <p className="mb-3 text-sm text-text-muted">
              Removes every card, drawing and arrow from the board you have open. Other
              boards are not touched. Ctrl+Z brings it back.
            </p>
            {confirming ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearBoard()
                    close()
                  }}
                  className="rounded-lg border border-red-500/60 bg-red-500/10 px-3 py-1.5 text-sm text-red-400 transition-colors hover:bg-red-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  Yes, clean {cardCount} {cardCount === 1 ? 'card' : 'cards'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-sm text-text-muted transition-colors hover:bg-surface-hover hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={empty}
                onClick={() => setConfirming(true)}
                className="rounded-lg border border-border px-3 py-1.5 text-sm text-text transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-40"
              >
                {empty ? 'Canvas is already clean' : 'Clean canvas'}
              </button>
            )}
          </Section>

          <Section icon={CircleHelp} title="Help: all controls">
            <div className="space-y-4">
              {HELP.map((group) => (
                <div key={group.title}>
                  <h4 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">
                    {group.title}
                  </h4>
                  <ul className="space-y-1.5">
                    {group.rows.map((row) => (
                      <li key={row.text} className="flex items-start gap-3 text-sm">
                        <span className="flex w-36 shrink-0 flex-wrap items-center gap-1">
                          {row.keys.map((k) => (
                            <Key key={k}>{k}</Key>
                          ))}
                        </span>
                        <span className="text-text-muted">{row.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </div>,
    document.body,
  )
}
