import { useRef, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { nextProjectName, useProjectsStore } from '../state/useProjectsStore.js'
import BoardTreeItem from './BoardTreeItem.jsx'

const indent = (depth) => ({ paddingLeft: `${8 + depth * 16}px` })

/** The inline name field used both for a new project and for renaming one. */
function NameRow({ depth, label, value, onChange, onCommit, onCancel }) {
  return (
    <li style={indent(depth)} className="pr-2">
      <input
        autoFocus
        aria-label={label}
        placeholder="project0"
        maxLength={40}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onCommit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
        className="h-8 w-full rounded-lg bg-surface-hover px-2 text-sm text-text outline-none ring-1 ring-border transition-shadow focus:ring-2 focus:ring-accent"
      />
    </li>
  )
}

/**
 * The Projects row and its files. "+" adds a project (name it, or leave it
 * empty for project0, project1, ...); the pencil or a double-click renames
 * one. Each project is a single file, so there is no nesting under them.
 */
export default function BoardTree() {
  const projects = useProjectsStore((s) => s.projects)
  const activeProjectId = useProjectsStore((s) => s.activeProjectId)
  const addProject = useProjectsStore((s) => s.addProject)
  const renameProject = useProjectsStore((s) => s.renameProject)
  const selectProject = useProjectsStore((s) => s.selectProject)

  const [projectsOpen, setProjectsOpen] = useState(true)
  // { mode: 'add' } while naming a new project, or { mode: 'rename', id }.
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState('')

  // Enter, blur and the "+" button can all try to finish the same add;
  // this makes sure only the first one lands.
  const editingRef = useRef(null)
  const draftRef = useRef('')

  const begin = (next, value) => {
    if (editingRef.current) return
    editingRef.current = next
    draftRef.current = value
    setDraft(value)
    setEditing(next)
  }

  const startAdd = () => {
    setProjectsOpen(true)
    begin({ mode: 'add' }, nextProjectName(projects))
  }

  const startRename = (project) => {
    if (!project) return
    begin({ mode: 'rename', id: project.id }, project.label)
  }

  const commit = () => {
    const current = editingRef.current
    if (!current) return
    editingRef.current = null
    if (current.mode === 'add') addProject(draftRef.current)
    else renameProject(current.id, draftRef.current)
    setEditing(null)
  }

  const cancel = () => {
    editingRef.current = null
    setEditing(null)
  }

  const nameRow = (key) => (
    <NameRow
      key={key}
      depth={1}
      label={editing?.mode === 'add' ? 'Project name' : 'Rename project'}
      value={draft}
      onChange={(value) => {
        draftRef.current = value
        setDraft(value)
      }}
      onCommit={commit}
      onCancel={cancel}
    />
  )

  return (
    <ul className="space-y-0.5 px-0 py-0.5">
      <BoardTreeItem
        node={{ id: 'projects', label: 'Projects', kind: 'board' }}
        expandable
        open={projectsOpen}
        onToggle={setProjectsOpen}
        action={
          <button
            type="button"
            aria-label="New project"
            title="New project"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              if (editingRef.current) commit()
              else startAdd()
            }}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-text-muted transition-colors hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Plus size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        }
      >
        {projectsOpen && (
          <ul className="mt-0.5 space-y-0.5">
            {projects.map((project) =>
              editing?.mode === 'rename' && editing.id === project.id ? (
                nameRow(project.id)
              ) : (
                <BoardTreeItem
                  key={project.id}
                  node={{ ...project, active: project.id === activeProjectId }}
                  depth={1}
                  onActivate={() => selectProject(project.id)}
                  onDoubleClick={() => startRename(project)}
                  action={
                    <button
                      type="button"
                      aria-label={`Rename ${project.label}`}
                      title="Rename"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation()
                        startRename(project)
                      }}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-text-muted opacity-0 transition-opacity hover:bg-surface hover:text-text focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent group-hover:opacity-100"
                    >
                      <Pencil size={12} strokeWidth={2} aria-hidden="true" />
                    </button>
                  }
                />
              )
            )}
            {editing?.mode === 'add' && nameRow('add-project')}
          </ul>
        )}
      </BoardTreeItem>
    </ul>
  )
}
