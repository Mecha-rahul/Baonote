import { useEffect, useRef, useState } from 'react'
import { useCanvasStore } from '../../state/useCanvasStore'
import useUiStore from '../../state/useUiStore'
import { screenToCanvas } from '../../lib/coords'
import { rectFromPoints, rectsOverlap } from '../../lib/geometry'
import { buildCard, buildDrawingCard, isCardTool } from '../../lib/cardDefaults'
import useCanvasShortcuts from '../../hooks/useCanvasShortcuts'
import CardShell from './CardShell'
import SelectionBox from './SelectionBox'
import EdgesLayer from './EdgesLayer'
import { strokePath } from '../../lib/strokePath'

const DOT_GAP = 24 // px between dots at 100% zoom
const MARQUEE_THRESHOLD = 3 // px of movement before a click becomes a drag-select
const MIN_STROKE_STEP = 1.5 // screen px the pen must move before another point is recorded

export default function Canvas() {
  const containerRef = useRef(null)
  const panRef = useRef(null) // { lastX, lastY } while panning, else null
  const marqueeRef = useRef(null) // { startX, startY, baseIds, active } while drag-selecting
  const touchPointsRef = useRef(new Map()) // pointerId -> { x, y } for each finger on empty canvas
  const pinchRef = useRef(null) // { dist, midX, midY } while two fingers are down
  const lastCreatedRef = useRef(0) // time a card was last created (to ignore its double-click)
  const strokeRef = useRef(null) // [{ x, y }, ...] in canvas units while a pen stroke is being drawn
  const [marqueeRect, setMarqueeRect] = useState(null) // the visible box, in screen pixels
  const [liveStroke, setLiveStroke] = useState(null) // the stroke being drawn, shown until you lift the pen

  const viewport = useCanvasStore((s) => s.viewport)
  const cards = useCanvasStore((s) => s.cards)
  const panBy = useCanvasStore((s) => s.panBy)
  const spacePressed = useCanvasStore((s) => s.spacePressed)

  const activeTool = useUiStore((s) => s.activeTool)
  const setActiveTool = useUiStore((s) => s.setActiveTool)

  useCanvasShortcuts()

  // wheel: Ctrl/Cmd = zoom toward cursor, otherwise pan.
  // Listens on window so the browser's page-zoom is blocked everywhere,
  // but only moves the canvas when the mouse is over it.
  useEffect(() => {
    const onWheel = (e) => {
      const zoomGesture = e.ctrlKey || e.metaKey
      if (zoomGesture) e.preventDefault()

      const el = containerRef.current
      if (!el || !el.contains(e.target)) return

      // plain scrolling over a todo list / code box that can scroll: let it scroll itself
      if (!zoomGesture) {
        const scrollable = e.target.closest?.('[data-scrollable]')
        if (
          scrollable &&
          (scrollable.scrollHeight > scrollable.clientHeight ||
            scrollable.scrollWidth > scrollable.clientWidth)
        ) {
          return
        }
      }

      e.preventDefault()

      const { zoomAtPoint, panBy, viewport } = useCanvasStore.getState()
      if (zoomGesture) {
        const rect = el.getBoundingClientRect()
        const factor = Math.exp(-e.deltaY * 0.01)
        zoomAtPoint(e.clientX - rect.left, e.clientY - rect.top, viewport.zoom * factor)
      } else {
        panBy(-e.deltaX, -e.deltaY)
      }
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [])

  // mouse position relative to the canvas container
  const localPoint = (e) => {
    const rect = containerRef.current.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  } 

  // creates a card of any type, centered on a screen point
  const createCardAt = (type, screenPoint, startEditing) => {
    const { viewport, addCard, setEditingId } = useCanvasStore.getState()
    const p = screenToCanvas(screenPoint.x, screenPoint.y, viewport)
    const card = buildCard(type, p.x, p.y)
    addCard(card)
    lastCreatedRef.current = Date.now()
    if (startEditing) setEditingId(card.id)
  }

  const releaseCapture = (e) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  // distance between the two fingers and the point halfway between them (client px)
  const pinchMetrics = () => {
    const [a, b] = [...touchPointsRef.current.values()]
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    }
  }

  const handlePointerDown = (e) => {
    const store = useCanvasStore.getState()

    // touch: remember each finger; a second finger turns the gesture into a pinch (zoom + pan)
    if (e.pointerType === 'touch') {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      e.currentTarget.setPointerCapture(e.pointerId)
      if (touchPointsRef.current.size >= 2) {
        panRef.current = null
        marqueeRef.current = null
        strokeRef.current = null // a second finger means zoom, not drawing
        setLiveStroke(null)
        setMarqueeRect(null)
        if (touchPointsRef.current.size === 2) pinchRef.current = pinchMetrics()
        return
      }
    }

    // pan: middle mouse, or Space held
    if (e.button === 1 || store.spacePressed) {
      e.preventDefault() // stops the browser's middle-click autoscroll
      panRef.current = { lastX: e.clientX, lastY: e.clientY }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return

    const point = localPoint(e)

    // Draw tool: start a pen stroke at this point
    if (activeTool === 'draw') {
      const p = screenToCanvas(point.x, point.y, store.viewport)
      strokeRef.current = [p]
      setLiveStroke([p])
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    // a card tool (note, todo, code, link): place that card, then go back to Select.
    // a new link card opens its form straight away so you can paste the address.
    if (isCardTool(activeTool)) {
      createCardAt(activeTool, point, activeTool === 'link')
      setActiveTool('select')
      return
    }

    // otherwise: empty canvas. Clear the selection (unless Shift) and start a drag-select box
    if (!e.shiftKey) store.clearSelection()

    // a finger on empty canvas pans (there is no mouse to drag a selection box with)
    if (e.pointerType === 'touch') {
      panRef.current = { lastX: e.clientX, lastY: e.clientY }
      return
    }

    marqueeRef.current = {
      startX: point.x,
      startY: point.y,
      baseIds: e.shiftKey ? store.selectedIds : [],
      active: false,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e) => {
    // two fingers: zoom by how the distance changed, and follow the midpoint so the
    // content under your fingers stays under your fingers
    if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinchRef.current && touchPointsRef.current.size === 2) {
        const prev = pinchRef.current
        const next = pinchMetrics()
        if (prev.dist > 0 && next.dist > 0) {
          const rect = containerRef.current.getBoundingClientRect()
          const { panBy, zoomAtPoint, viewport } = useCanvasStore.getState()
          panBy(next.midX - prev.midX, next.midY - prev.midY)
          zoomAtPoint(
            next.midX - rect.left,
            next.midY - rect.top,
            viewport.zoom * (next.dist / prev.dist)
          )
        }
        pinchRef.current = next
        return
      }
    }

    // pen stroke: add a point (skip tiny movements so the line stays light)
    if (strokeRef.current) {
      const { viewport } = useCanvasStore.getState()
      const local = localPoint(e)
      const p = screenToCanvas(local.x, local.y, viewport)
      const last = strokeRef.current[strokeRef.current.length - 1]
      if (Math.hypot(p.x - last.x, p.y - last.y) * viewport.zoom >= MIN_STROKE_STEP) {
        strokeRef.current = [...strokeRef.current, p]
        setLiveStroke(strokeRef.current)
      }
      return
    }

    if (panRef.current) {
      panBy(e.clientX - panRef.current.lastX, e.clientY - panRef.current.lastY)
      panRef.current = { lastX: e.clientX, lastY: e.clientY }
      return
    }

    const m = marqueeRef.current
    if (!m) return

    const point = localPoint(e)
    if (!m.active) {
      if (Math.hypot(point.x - m.startX, point.y - m.startY) < MARQUEE_THRESHOLD) return
      m.active = true
    }

    // the visible box (screen pixels)
    setMarqueeRect(rectFromPoints(m.startX, m.startY, point.x, point.y))

    // the same box on the board (canvas units), to test against cards
    const { viewport, cards, setSelection } = useCanvasStore.getState()
    const a = screenToCanvas(m.startX, m.startY, viewport)
    const b = screenToCanvas(point.x, point.y, viewport)
    const box = rectFromPoints(a.x, a.y, b.x, b.y)
    const hit = cards.filter((c) => rectsOverlap(box, c)).map((c) => c.id)
    setSelection([...new Set([...m.baseIds, ...hit])])
  }

  const handlePointerUp = (e) => {
    if (e.pointerType === 'touch') {
      touchPointsRef.current.delete(e.pointerId)
      if (touchPointsRef.current.size < 2) pinchRef.current = null
      // lifting one finger of a pinch must not make the other finger start panning with a jump
      if (touchPointsRef.current.size > 0) {
        panRef.current = null
        marqueeRef.current = null
      }
    }

    // pen lifted: turn the stroke into a drawing card (one undo step), keep drawing
    if (strokeRef.current) {
      const points = strokeRef.current
      strokeRef.current = null
      setLiveStroke(null)
      releaseCapture(e)
      if (e.type !== 'pointercancel') {
        const { drawColor, drawSize } = useUiStore.getState()
        const { addCard, clearSelection } = useCanvasStore.getState()
        addCard(buildDrawingCard(points, drawColor, drawSize))
        clearSelection() // don't leave the new drawing selected, so the next stroke starts clean
      }
      return
    }

    if (!panRef.current && !marqueeRef.current) return
    panRef.current = null
    marqueeRef.current = null
    setMarqueeRect(null)
    releaseCapture(e)
  }

  // double-click on empty canvas: new note, ready to type
  const handleDoubleClick = (e) => {
    if (e.target !== e.currentTarget) return // the double-click landed on a card
    if (activeTool === 'draw') return // quick double strokes must not create notes
    if (Date.now() - lastCreatedRef.current < 500) return // a tool just made a card
    createCardAt('note', localPoint(e), true)
  }

  const gap = DOT_GAP * viewport.zoom

  return (
    <div
      ref={containerRef}
      className={`canvas absolute inset-0 touch-none overflow-hidden ${
        spacePressed ? 'space-pan' : ''
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle, rgb(var(--rgb-grid-dot) / var(--grid-dot-alpha)) 1px, transparent 1px)',
        backgroundSize: `${gap}px ${gap}px`,
        backgroundPosition: `${viewport.offsetX}px ${viewport.offsetY}px`,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          transform: `translate(${viewport.offsetX}px, ${viewport.offsetY}px) scale(${viewport.zoom})`,
        }}
      >
        {/* arrows sit under the cards but move and zoom with them */}
        <EdgesLayer />
        {cards.map((card) => (
          <CardShell key={card.id} card={card} />
        ))}
        {liveStroke && <LiveStroke points={liveStroke} />}
      </div>

      {marqueeRect && <SelectionBox rect={marqueeRect} />}
    </div>
  )
}

// the pen stroke while it is being drawn (points are in canvas units)
function LiveStroke({ points }) {
  const color = useUiStore((s) => s.drawColor)
  const size = useUiStore((s) => s.drawSize)
  return (
    <svg
      className="pointer-events-none absolute left-0 top-0 overflow-visible"
      width="1"
      height="1"
      style={{ zIndex: 1_000_000 }}
    >
      <path
        d={strokePath(points.map((p) => [p.x, p.y]))}
        fill="none"
        stroke={color}
        strokeWidth={size}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
