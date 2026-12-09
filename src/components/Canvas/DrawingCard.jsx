import { strokePath } from '../../lib/strokePath'

export default function DrawingCard({ card }) {
  const { points, color, size, vw, vh } = card.content
  return (
    <svg
      className="pointer-events-none h-full w-full overflow-visible"
      viewBox={`0 0 ${vw} ${vh}`}
      preserveAspectRatio="none" // resizing the card stretches the drawing with it
    >
      <path
        d={strokePath(points)}
        fill="none"
        stroke={color}
        strokeWidth={size}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
