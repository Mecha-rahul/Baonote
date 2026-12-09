export default function ImageCard({ card }) {
  const { src, name } = card.content
  return (
    <img
      src={src}
      alt={name || 'Image'}
      draggable={false} // so dragging the card moves the card, not a browser "ghost" image
      className="pointer-events-none h-full w-full select-none rounded-lg object-contain"
    />
  )
}
