import { useEffect, useRef, useState } from 'react'

/*
 * A figure popped out to the middle of the screen. When the section it came
 * from has more than one, arrows either side (and the arrow keys) flip through
 * them; Escape, the close button or a click on the backdrop puts it away.
 */

export interface Shot {
  src: string
  caption: string
}

interface Props {
  shots: Shot[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}

/** One stroke weight for every icon in the viewer. */
function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
const CLOSE = 'M6 6l12 12M18 6L6 18'
const PREV = 'M15 5l-7 7 7 7'
const NEXT = 'M9 5l7 7-7 7'

export default function Lightbox({ shots, index, onIndex, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  // focus goes back to the figure that opened the viewer (read once, before the dialog takes focus)
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  const openerRef = useRef(opener)
  const many = shots.length > 1
  const go = (d: number) => onIndex((index + d + shots.length) % shots.length)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const opener = openerRef.current
    if (!el.open) el.showModal()
    const root = document.documentElement
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = ''
      opener?.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!many) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        go(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        go(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const shot = shots[index]
  return (
    <dialog
      ref={dialog}
      className="wk-lightbox"
      aria-label="Figure viewer"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <button type="button" className="wk-lightbox__close" onClick={onClose} aria-label="Close">
        <Icon d={CLOSE} />
      </button>
      {many && (
        <button type="button" className="wk-lightbox__nav wk-lightbox__nav--prev" onClick={() => go(-1)} aria-label="Previous figure">
          <Icon d={PREV} />
        </button>
      )}
      <figure className="wk-lightbox__fig">
        <img src={shot.src} alt={shot.caption} />
        <figcaption>
          {shot.caption}
          {many && (
            <span className="wk-lightbox__count">
              {index + 1} / {shots.length}
            </span>
          )}
        </figcaption>
      </figure>
      {many && (
        <button type="button" className="wk-lightbox__nav wk-lightbox__nav--next" onClick={() => go(1)} aria-label="Next figure">
          <Icon d={NEXT} />
        </button>
      )}
    </dialog>
  )
}
