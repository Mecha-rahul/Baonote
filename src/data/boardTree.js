import { FileText, Folder } from 'lucide-react'

/**
 * Seed projects. The live list lives in useProjectsStore (the user can add
 * their own under Projects); these are the rows a fresh install starts with.
 * Each project is a single file, so a row has no children.
 */
export const initialProjects = [{ id: 'prj1', label: 'prj1', kind: 'file' }]

export const nodeIcons = {
  board: Folder,
  file: FileText,
}
