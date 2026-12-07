import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { initialProjects } from '../data/boardTree.js'

const STORAGE_KEY = 'baonote-projects'
const MAX_NAME = 40

/** The name a new project gets when none is typed: project0, project1, ... */
export function nextProjectName(projects) {
  const taken = new Set(projects.map((p) => p.label.toLowerCase()))
  let n = 0
  while (taken.has(`project${n}`)) n++
  return `project${n}`
}

/**
 * Turns whatever was typed into a usable project name: trimmed, single-spaced,
 * capped at MAX_NAME, falling back to project0/project1... when empty and
 * getting a " 2", " 3" suffix when the name is already taken by another
 * project (pass the project being renamed as `exceptId`).
 */
export function resolveName(raw, projects, exceptId = null) {
  const typed = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim()
  const base = typed || nextProjectName(projects)

  const taken = new Set(
    projects.filter((p) => p.id !== exceptId).map((p) => p.label.toLowerCase())
  )
  if (!taken.has(base.toLowerCase())) return base
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base} ${n}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  return base
}

const newId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? `prj-${crypto.randomUUID()}`
    : `prj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const isNode = (node) =>
  Boolean(node) && typeof node.id === 'string' && typeof node.label === 'string'

// keeps only saved rows that still have the right shape; a project is one file
const sanitizeProjects = (list) =>
  (Array.isArray(list) ? list : []).filter(isNode).map((p) => ({
    id: p.id,
    label: p.label,
    kind: 'file',
  }))

/**
 * The user's projects, persisted to localStorage. Each project is a single
 * file row under Projects; the hidden `baonote-board` canvas stays shared
 * until boards are loaded per project.
 */
export const useProjectsStore = create(
  persist(
    (set) => ({
      projects: initialProjects,
      activeProjectId: initialProjects[0]?.id ?? null,

      /** Adds a project under Projects, selects it, and returns its id. */
      addProject: (name) => {
        let id = null
        set((s) => {
          const project = {
            id: newId(),
            label: resolveName(name, s.projects),
            kind: 'file',
          }
          id = project.id
          return {
            projects: [...s.projects, project],
            activeProjectId: project.id,
          }
        })
        return id
      },

      /** Renames one project; blank keeps a default, duplicates get a suffix. */
      renameProject: (id, name) => {
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === id ? { ...p, label: resolveName(name, s.projects, id) } : p
          ),
        }))
      },

      selectProject: (id) => set({ activeProjectId: id }),
    }),
    {
      name: STORAGE_KEY,
      version: 2,
      // v1 kept sub-rows under each project; a project is one file now
      migrate: (persisted) => ({
        ...persisted,
        projects: sanitizeProjects(persisted?.projects),
      }),
      partialize: (s) => ({
        projects: s.projects,
        activeProjectId: s.activeProjectId,
      }),
      merge: (persisted, current) => {
        const projects = sanitizeProjects(persisted?.projects)
        if (projects.length === 0) return current
        const savedId = persisted?.activeProjectId
        return {
          ...current,
          projects,
          activeProjectId:
            typeof savedId === 'string' && projects.some((p) => p.id === savedId)
              ? savedId
              : projects[0].id,
        }
      },
    }
  )
)

export default useProjectsStore
