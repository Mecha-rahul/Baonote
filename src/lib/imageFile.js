const MAX_FILE_BYTES = 15 * 1024 * 1024 // refuse huge files before we even try
const MAX_SIDE = 1400 // px; bigger pictures are shrunk so the board still fits in localStorage
const QUALITY = 0.85

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`))
    reader.readAsDataURL(file)
  })

const loadImage = (src, name) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`"${name}" is not a picture the browser can open.`))
    img.src = src
  })

/**
 * Turns a picture file from the file picker into { src, width, height }.
 * `src` is a data URL, so the image is saved with the board and survives a refresh.
 * Large pictures are shrunk. SVG and GIF are kept as they are (no resizing).
 * Throws an Error with a message that is fine to show to the user.
 */
export async function readImageFile(file) {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not an image.`)
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" is too big (max 15 MB).`)
  }

  const original = await readAsDataUrl(file)
  const img = await loadImage(original, file.name)
  const width = img.naturalWidth || 300
  const height = img.naturalHeight || 300

  const keepAsIs = file.type === 'image/svg+xml' || file.type === 'image/gif'
  if (keepAsIs || Math.max(width, height) <= MAX_SIDE) {
    // small enough already: only re-encode when the file is big, to save space
    if (keepAsIs || file.size < 400 * 1024) return { src: original, width, height }
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d').drawImage(img, 0, 0, w, h)
  // webp keeps transparency and is small; browsers without it fall back to png
  return { src: canvas.toDataURL('image/webp', QUALITY), width: w, height: h }
}
