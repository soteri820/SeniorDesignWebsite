import { useEffect, useRef } from 'react'
import { AIRFOILS } from './profiles'
import { AIRFOIL_KEY, airfoilAt, FLAP_SET, SWEEP_ANGLES, SWEEP_KEY, sweepAt, timeline, type StepState } from './timeline'

/*
 * Scroll-driven trade studies, read out in the page: the airfoil candidates
 * (stage 01) and the flap angle sweep (stage 02). Both follow the scroll
 * position every frame and write straight to the DOM (no React renders).
 */

export function useFrameLoop(fn: () => void) {
  const f = useRef(fn)
  useEffect(() => {
    f.current = fn
  })
  useEffect(() => {
    let id = 0
    const loop = () => {
      f.current()
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [])
}

interface Study {
  label: string
  aria: string
  at: (u: number) => StepState
  /** option labels; the last one is the choice it locks on */
  options: string[]
  /** shown under the value for the current option */
  detail?: (i: number) => string
  /** the final option is not part of the strip (the flap's set angle) */
  hideLast?: boolean
  done: string
}

const studies: Record<'airfoil' | 'sweep', Study> = {
  airfoil: {
    label: 'Profile',
    aria: 'Airfoils compared in the 2D trade study',
    at: airfoilAt,
    options: AIRFOILS.map((a) => a.name),
    detail: (i) => `|CL/CD| ${AIRFOILS[i].ld.toFixed(1)}`,
    done: 'Chosen',
  },
  sweep: {
    label: 'Flap angle',
    aria: 'Angles studied in the 2D sweep',
    at: sweepAt,
    options: [...SWEEP_ANGLES, FLAP_SET].map((a) => `${a}°`),
    hideLast: true,
    done: 'Set',
  },
}

/** Readout inside a trade-study card: the option on screen, then a check when it locks. */
export default function StudyReadout({ study }: { study: keyof typeof studies }) {
  const s = studies[study]
  const root = useRef<HTMLDivElement>(null)
  const value = useRef<HTMLSpanElement>(null)
  const detail = useRef<HTMLSpanElement>(null)
  const last = useRef('')
  useFrameLoop(() => {
    const st = s.at(timeline.u)
    const key = `${st.index}${st.locked}`
    if (key === last.current || !root.current || !value.current) return
    last.current = key
    root.current.dataset.locked = String(st.locked)
    value.current.textContent = s.options[st.index]
    if (detail.current && s.detail) detail.current.textContent = s.detail(st.index)
    root.current.querySelectorAll<HTMLElement>('[data-i]').forEach((el) => {
      const i = Number(el.dataset.i)
      el.dataset.on = String(!st.locked && i === st.index)
      el.dataset.done = String(st.locked || i < st.index)
    })
  })
  const strip = s.hideLast ? s.options.slice(0, -1) : s.options
  return (
    <div ref={root} className={`wk-sweep wk-sweep--${study}`} data-locked="false" aria-live="polite">
      <div className="wk-sweep__head">
        <span className="wk-sweep__label">{s.label}</span>
        <span ref={value} className="wk-sweep__value">
          {s.options[0]}
        </span>
        {s.detail && (
          <span ref={detail} className="wk-sweep__detail">
            {s.detail(0)}
          </span>
        )}
        <span className="wk-sweep__set" aria-hidden="true">
          ✓ {s.done}
        </span>
      </div>
      <ol className="wk-sweep__steps" aria-label={s.aria}>
        {strip.map((o, i) => (
          <li key={o} data-i={i}>
            {o}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** A green check that flashes over the model when a study locks in. */
export function SweepCheck() {
  const el = useRef<HTMLDivElement>(null)
  const was = useRef<Record<number, boolean>>({})
  const timer = useRef(0)
  useFrameLoop(() => {
    for (const [key, at] of [
      [AIRFOIL_KEY, airfoilAt],
      [SWEEP_KEY, sweepAt],
    ] as const) {
      const locked = at(timeline.u).locked
      // only flash while that stage is on screen, not when jumping past it
      if (locked && !was.current[key] && timeline.u < key + 0.6 && el.current) {
        const node = el.current
        node.classList.remove('is-on')
        void node.offsetWidth // restart the animation
        node.classList.add('is-on')
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => node.classList.remove('is-on'), 1200)
      }
      was.current[key] = locked
    }
  })
  return (
    <div ref={el} className="wk-check" aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <circle cx="24" cy="24" r="22" />
        <path d="M14 24.5l7 7 13-14" />
      </svg>
    </div>
  )
}
