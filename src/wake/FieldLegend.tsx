import { useRef } from 'react'
import { useFrameLoop } from './SweepReadout'
import { explore, num, sample, timeline } from './timeline'

/*
 * Key for the colors on the model. The fields drawn in 3D are illustrative
 * (textbook shapes, not the team's solver output), and the legend says so; the
 * numbers it quotes are the ranges from the team's own result plots.
 */
const MODES = {
  cfd: {
    title: 'Pressure on the wing, speed in the trails',
    lo: 'Low / slow',
    hi: 'High / fast',
    note: 'Colors sketch the idea only. The team’s CFD ran −216 to +137 Pa on the surfaces and 0 to 33.8 m/s in the flow.',
  },
  fea: {
    title: 'Bending stress',
    lo: 'Low',
    hi: 'High',
    note: 'Colors sketch the idea only. The team’s FEA peaked at 30 MPa von Mises, with 7 mm maximum deflection.',
  },
}

export default function FieldLegend() {
  const root = useRef<HTMLDivElement>(null)
  const mode = useRef('')
  useFrameLoop(() => {
    const el = root.current
    if (!el) return
    const s = sample(timeline.u)
    const cfd = num(s, (k) => k.cfd)
    const fea = num(s, (k) => k.fea)
    const show = explore.on ? 0 : Math.max(cfd, fea)
    el.style.opacity = String(Math.min(1, Math.max(0, (show - 0.3) / 0.5)))
    const m = fea > cfd ? 'fea' : 'cfd'
    if (m !== mode.current) {
      mode.current = m
      const d = MODES[m]
      el.querySelector('.wk-legend__title')!.textContent = d.title
      el.querySelector('.wk-legend__lo')!.textContent = d.lo
      el.querySelector('.wk-legend__hi')!.textContent = d.hi
      el.querySelector('.wk-legend__note')!.textContent = d.note
    }
  })
  return (
    <div ref={root} className="wk-legend" style={{ opacity: 0 }}>
      <span className="wk-legend__title" />
      <span className="wk-legend__bar" aria-hidden="true" />
      <span className="wk-legend__ends">
        <span className="wk-legend__lo" />
        <span className="wk-legend__hi" />
      </span>
      <span className="wk-legend__flag">Illustrative · not solver output</span>
      <span className="wk-legend__note" />
    </div>
  )
}
