import { useEffect } from 'react'
import Canvas from '../components/Canvas/canvas.jsx'
import TopBar from './TopBar.jsx'
import Sidebar from './Sidebar.jsx'
import BottomToolbar from './BottomToolbar.jsx'
import ZoomControl from '../components/ZoomControl.jsx'
import SettingsModal from '../components/SettingsModal.jsx'
import ExportButton from '../components/ExportButton.jsx'
import EdgeStylePanel from '../components/Canvas/EdgeStylePanel.jsx'
import { useCanvasStore } from '../state/useCanvasStore'
import useProjectsStore from '../state/useProjectsStore.js'

/**
 * Full-viewport board view. The canvas fills the screen behind
 * everything; top bar, sidebar, toolbar, zoom control and export all
 * float over it. Viewport state (zoom/pan) lives in useCanvasStore.
 */
export default function AppShell() {
  const zoom = useCanvasStore((s) => s.viewport.zoom)
  const zoomAtPoint = useCanvasStore((s) => s.zoomAtPoint)
  const activeProjectId = useProjectsStore((s) => s.activeProjectId)

  // each project has its own board: opening a project saves the current
  // board and loads that project's cards, edges and viewport
  useEffect(() => {
    if (activeProjectId) useCanvasStore.getState().switchTo(activeProjectId)
  }, [activeProjectId])

  // buttons have no mouse position, so zoom around the screen center.
  // `next` can be a number or a function like (z) => z + 0.1
  const handleZoomChange = (next) => {
    const current = useCanvasStore.getState().viewport.zoom
    const newZoom = typeof next === 'function' ? next(current) : next
    if (!Number.isFinite(newZoom)) return
    zoomAtPoint(window.innerWidth / 2, window.innerHeight / 2, newZoom)
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-canvas text-text">
      <Canvas />

      <TopBar />
      <Sidebar />

      <BottomToolbar />
      <EdgeStylePanel />
      <div className="absolute bottom-3 left-3 z-20 sm:bottom-4 sm:left-4">
        <ZoomControl zoom={zoom} onZoomChange={handleZoomChange} />
      </div>
      <div className="absolute bottom-3 right-3 z-20 sm:bottom-4 sm:right-4">
        <ExportButton />
      </div>
      <SettingsModal />
    </div>
  )
}