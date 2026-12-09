import { clampZoom } from './coords'
import { resolveEdgeStyle } from './edgeStyle'

const STORAGE_KEY = 'baonote-board'
const PROJECTS_KEY = 'baonote-projects'
const SAVE_DELAY = 500 // ms of quiet before we write

export const DEFAULT_VIEWPORT = { zoom: 1, offsetX: 0, offsetY: 0 }

// A localStorage wrapper (in zustand's object form) that waits until changes stop
// before writing, and writes immediately if the tab is hidden or closed.
// It keeps the latest state as an object and only turns it into text when it
// really writes, so dragging or panning does not re-serialize the whole board
// (with its images) on every mouse move.
function createDebouncedStorage(delay) {
  let timer = null
  let pending = null // { name, value } waiting to be written

  const flush = () => {
    if (!pending) return
    clearTimeout(timer)
    timer = null
    try {
      localStorage.setItem(pending.name, JSON.stringify(pending.value))
    } catch (err) {
      // storage full or blocked (private mode): the app keeps working, it just won't save
      console.warn('Baonote: could not save the board', err)
    }
    pending = null
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
  }

  return {
    getItem: (name) => {
      try {
        const raw = localStorage.getItem(name)
        return raw ? JSON.parse(raw) : null
      } catch {
        return null
      }
    },
    setItem: (name, value) => {
      pending = { name, value }
      clearTimeout(timer)
      timer = setTimeout(flush, delay)
    },
    removeItem: (name) => {
      try {
        localStorage.removeItem(name)
      } catch {
        /* nothing to do */
      }
    },
  }
}

const isNum = (n) => Number.isFinite(n) // false for NaN, null, undefined, strings

// keeps only the parts of one saved board that have the right shape
function cleanBoard(persisted) {
  const out = {}

  if (persisted && Array.isArray(persisted.cards)) {
    out.cards = persisted.cards.filter(
      (c) =>
        c &&
        typeof c.id === 'string' &&
        typeof c.type === 'string' &&
        isNum(c.x) &&
        isNum(c.y) &&
        isNum(c.w) &&
        isNum(c.h) &&
        isNum(c.z) &&
        c.content &&
        typeof c.content === 'object'
    )
  }

  // arrows: both ends must be real cards that survived the filter above.
  // Old saves have no `style`; resolveEdgeStyle fills in defaults and drops bad values.
  if (persisted && Array.isArray(persisted.edges)) {
    const cardIds = new Set((out.cards || []).map((c) => c.id))
    out.edges = persisted.edges
      .filter(
        (e) =>
          e &&
          typeof e.id === 'string' &&
          typeof e.fromId === 'string' &&
          typeof e.toId === 'string' &&
          e.fromId !== e.toId &&
          cardIds.has(e.fromId) &&
          cardIds.has(e.toId)
      )
      .map((e) => ({ ...e, style: resolveEdgeStyle(e) }))
  }

  const v = persisted && persisted.viewport
  if (v && isNum(v.zoom) && isNum(v.offsetX) && isNum(v.offsetY)) {
    out.viewport = { zoom: clampZoom(v.zoom), offsetX: v.offsetX, offsetY: v.offsetY }
  }

  return out
}

// one board, always with cards/edges/viewport filled in
export function sanitizeBoard(persisted) {
  const clean = cleanBoard(persisted)
  return {
    cards: clean.cards ?? [],
    edges: clean.edges ?? [],
    viewport: clean.viewport ?? { ...DEFAULT_VIEWPORT },
  }
}

// the project the user had open, read straight from the projects store
function savedProjectId() {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY)
    const state = raw ? JSON.parse(raw)?.state : null
    return typeof state?.activeProjectId === 'string' ? state.activeProjectId : null
  } catch {
    return null
  }
}

// passed to Zustand's persist() in useCanvasStore.js
export const persistOptions = {
  name: STORAGE_KEY,
  version: 2, // v2: one board per project, under `boards`
  storage: createDebouncedStorage(SAVE_DELAY),
  // Save the boards and which one is open (not history, selection, clipboard).
  // The board that is open lives in the top-level cards/edges/viewport, and is only
  // copied into `boards` when you switch projects, so it must be added here or
  // every edit since the last switch is lost on reload.
  partialize: (state) => ({
    boards: state.projectId
      ? {
          ...state.boards,
          [state.projectId]: { cards: state.cards, edges: state.edges, viewport: state.viewport },
        }
      : state.boards,
    projectId: state.projectId,
  }),
  // v1 kept a single board; hand it to whichever project was open
  migrate: (persisted, version) => {
    if (version >= 2) return persisted
    const projectId = savedProjectId()
    return { boards: projectId ? { [projectId]: cleanBoard(persisted) } : {}, projectId }
  },
  // merge what we loaded into the store's defaults, after cleaning it
  merge: (persisted, current) => {
    const boards = {}
    for (const [id, board] of Object.entries(persisted?.boards ?? {})) {
      boards[id] = sanitizeBoard(board)
    }
    const projectId = typeof persisted?.projectId === 'string' ? persisted.projectId : null
    const open = projectId ? boards[projectId] : null
    return {
      ...current,
      boards,
      projectId,
      ...(open ? { cards: open.cards, edges: open.edges, viewport: open.viewport } : {}),
    }
  },
}
