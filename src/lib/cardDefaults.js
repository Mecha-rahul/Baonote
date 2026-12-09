// default size and starting content for each card type
export const CARD_DEFAULTS = {
  note: { w: 220, h: 140, content: () => ({ text: '' }) },
  todo: { w: 240, h: 200, content: () => ({ title: '', items: [] }) },
  code: { w: 360, h: 200, content: () => ({ language: 'javascript', code: '' }) },
  link: { w: 260, h: 110, content: () => ({ url: '', title: '' }) },
}

// Types that are NOT created by clicking on the canvas with a tool:
// images come from the file picker, drawings from the Draw tool.
// They are built by buildImageCard / buildDrawingCard below.

// true if a toolbar tool id creates a card (note, todo, code, link)
export const isCardTool = (toolId) => toolId in CARD_DEFAULTS

// builds a new card centered on a point of the board (canvas units)
export function buildCard(type, centerX, centerY) {
  const d = CARD_DEFAULTS[type]
  return {
    id: crypto.randomUUID(),
    type,
    x: centerX - d.w / 2,
    y: centerY - d.h / 2,
    w: d.w,
    h: d.h,
    content: d.content(),
  }
}

// an image card centered on a point. `image` = { src, width, height } (see lib/imageFile.js)
const IMAGE_MAX_SIDE = 360
export function buildImageCard(image, centerX, centerY, name = '') {
  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(image.width, image.height))
  const w = Math.max(40, Math.round(image.width * scale))
  const h = Math.max(40, Math.round(image.height * scale))
  return {
    id: crypto.randomUUID(),
    type: 'image',
    x: centerX - w / 2,
    y: centerY - h / 2,
    w,
    h,
    content: { src: image.src, name },
  }
}

// a drawing card from a finished pen stroke.
// `points` are canvas coordinates [{x, y}, ...]. They are stored relative to the
// card's top-left, with `vw`/`vh` = the size they were drawn at, so the card can
// be moved and resized later (the SVG scales the stroke with it).
export function buildDrawingCard(points, color, size) {
  const pad = size / 2 + 2
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const minX = Math.min(...xs) - pad
  const minY = Math.min(...ys) - pad
  const w = Math.max(...xs) + pad - minX
  const h = Math.max(...ys) + pad - minY
  return {
    id: crypto.randomUUID(),
    type: 'drawing',
    x: minX,
    y: minY,
    w,
    h,
    content: {
      points: points.map((p) => [round(p.x - minX), round(p.y - minY)]),
      color,
      size,
      vw: w,
      vh: h,
    },
  }
}

const round = (n) => Math.round(n * 10) / 10
