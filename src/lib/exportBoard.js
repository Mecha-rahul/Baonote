import { useCanvasStore } from '../state/useCanvasStore.js'

const PADDING = 48 // empty canvas units around the board in the export
const MAX_IMAGE_SIDE = 16000 // px; bigger boards are refused instead of exporting blanks
const MAX_PDF_SIDE = 14400 // pt, the PDF format's limit

/** The area of the board that has something on it, plus a little padding. */
function boardBounds(cards) {
  const minX = Math.min(...cards.map((c) => c.x)) - PADDING
  const minY = Math.min(...cards.map((c) => c.y)) - PADDING
  const maxX = Math.max(...cards.map((c) => c.x + c.w)) + PADDING
  const maxY = Math.max(...cards.map((c) => c.y + c.h)) + PADDING
  return { minX, minY, width: maxX - minX, height: maxY - minY }
}

const canvasColor = () => {
  const triplet = getComputedStyle(document.documentElement)
    .getPropertyValue('--rgb-canvas')
    .trim()
  return triplet ? `rgb(${triplet})` : '#ffffff'
}

const safeFileName = (name) =>
  (name || 'board')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'board'

/**
 * Renders the whole board (every card and arrow, whatever is off screen) to
 * an image and saves it as a PDF. The live viewport and selection are put
 * back afterwards, so exporting never moves what the user is looking at.
 */
export async function exportBoardPdf(projectName) {
  const store = useCanvasStore.getState()
  const { cards, selectedIds, viewport } = store

  if (cards.length === 0) throw new Error('The board is empty, add a card first.')

  const canvas = document.querySelector('.canvas')
  if (!canvas) throw new Error('The board is not on screen right now.')

  const bounds = boardBounds(cards)
  if (bounds.width > MAX_IMAGE_SIDE || bounds.height > MAX_IMAGE_SIDE) {
    throw new Error('This board is too large to export in one file.')
  }

  // 1:1, with the board's top-left corner at the canvas origin
  store.setViewport({ zoom: 1, offsetX: -bounds.minX, offsetY: -bounds.minY })
  store.clearSelection()

  try {
    // let React paint the new viewport before we read the DOM
    await new Promise((resolve) => requestAnimationFrame(() => resolve()))

    // loaded on demand: the PDF writer is big and only needed for an export
    const [{ toPng }, { jsPDF }] = await Promise.all([
      import('html-to-image'),
      import('jspdf'),
    ])

    const pixelRatio = Math.max(1, Math.min(2, 8192 / Math.max(bounds.width, bounds.height)))
    const image = await toPng(canvas, {
      width: bounds.width,
      height: bounds.height,
      pixelRatio,
      cacheBust: true,
      backgroundColor: canvasColor(),
      // dots and pan offsets are screen decoration, the export is plain paper
      style: { backgroundImage: 'none', backgroundSize: 'auto' },
    })

    // keep text the size it is on screen: ~1px = 0.75pt, downscaled only if huge
    const ptPerPx = Math.min(0.75, MAX_PDF_SIDE / Math.max(bounds.width, bounds.height))
    const pageW = Math.round(bounds.width * ptPerPx)
    const pageH = Math.round(bounds.height * ptPerPx)

    const doc = new jsPDF({
      unit: 'pt',
      format: [pageW, pageH],
      orientation: pageW >= pageH ? 'landscape' : 'portrait',
      compress: true,
    })
    doc.addImage(image, 'PNG', 0, 0, pageW, pageH)
    doc.save(`${safeFileName(projectName)}.pdf`)
  } finally {
    store.setViewport(viewport)
    useCanvasStore.getState().setSelection(selectedIds)
  }
}
