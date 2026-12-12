import { useState } from 'react'
import type { Figure } from '../content'
import type { Shot } from './Lightbox'
import { thumb } from './timeline'

type Pop = (shots: Shot[], index: number) => (e: React.MouseEvent) => void

/**
 * A stage's figures: the selected one large, with every figure of the stage as
 * a thumbnail strip above it (as on the photo wheel), so it is plain there is
 * more than one. A thumbnail swaps the large figure; the large one opens the
 * lightbox at it.
 */
export function LeadFigures({ figures, popOut, className = '' }: { figures: Figure[]; popOut: Pop; className?: string }) {
  const [i, setI] = useState(0)
  const f = figures[i]
  if (!f) return null
  return (
    <figure className={`wk-lead ${className}`}>
      {figures.length > 1 && (
        <div className="wk-figs" role="group" aria-label={`${figures.length} figures`}>
          {figures.map((g, gi) => (
            <button key={g.src} type="button" aria-pressed={gi === i} title={g.caption} onClick={() => setI(gi)}>
              <img src={thumb(g.src)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <a href={f.src} onClick={popOut(figures, i)}>
        <img src={f.src} alt={f.caption} loading="lazy" />
      </a>
      <figcaption>
        {figures.length > 1 && <b className="wk-figs__count">{i + 1} / {figures.length}</b>}
        {f.caption}
      </figcaption>
    </figure>
  )
}

/** The same strip on its own, in a card: each thumbnail opens the lightbox. */
export function FigureStrip({ figures, popOut, className = '' }: { figures: Figure[]; popOut: Pop; className?: string }) {
  if (figures.length === 0) return null
  return (
    <div className={`wk-figs-card ${className}`}>
      <p className="wk-card__sub">{figures.length === 1 ? 'The figure' : `${figures.length} figures`}</p>
      <div className="wk-figs">
        {figures.map((g, gi) => (
          <a key={g.src} href={g.src} onClick={popOut(figures, gi)} title={g.caption}>
            <img src={thumb(g.src)} alt={g.caption} loading="lazy" />
          </a>
        ))}
      </div>
    </div>
  )
}
