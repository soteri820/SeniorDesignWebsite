import { useEffect, useRef } from 'react'
import { AIRFOILS } from './profiles'
import { AIRFOIL_KEY, airfoilAt, SETUP_KEY, setupAt, timeline, type StepState } from './timeline'
import { SETUPS } from './setups'

/*
 * The trade studies, read out in the page: the airfoil candidates (stage 01)
 * and the two-element setups (stage 02). Both follow the study state every
 * frame and write straight to the DOM (no React renders).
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
  at: () => StepState
  /** option labels; the last one is the choice it locks on */
  options: string[]
  /** shown beside the value for the current option */
  detail?: (i: number) => string
  /** a headline figure shown at the same size as the value, with a small label */
  metricLabel?: string
  metric?: (i: number) => string
  /** a line under the strip describing the current option */
  params?: (i: number) => string
  done: string
}

const studies: Record<'airfoil' | 'setup', Study> = {
  airfoil: {
    label: 'Profile',
    aria: 'Airfoils compared in the 2D trade study',
    at: airfoilAt,
    options: AIRFOILS.map((a) => a.name),
    metricLabel: '|CL/CD|',
    metric: (i) => AIRFOILS[i].ld.toFixed(1),
    done: 'Chosen',
  },
  setup: {
    label: 'Setup',
    aria: 'Two-element setups from the weekly notes',
    at: setupAt,
    options: SETUPS.map((s) => String(s.n)),
    detail: (i) => `${SETUPS[i].df} N down · ${SETUPS[i].drag} N drag`,
    params: (i) => {
      const s = SETUPS[i]
      return `Main ${s.mainChord} mm at ${s.mainAoa}°, flap 200 mm at ${s.secAoa}°. Flap ${s.dist} mm behind the main leading edge, ${s.gap} mm above its trailing edge.`
    },
    done: 'Carried forward',
  },
}

/** Readout inside a trade-study card: the option on screen, then a check when it locks. */
export default function StudyReadout({ study, onPick }: { study: keyof typeof studies; onPick?: (i: number) => void }) {
  const s = studies[study]
  const root = useRef<HTMLDivElement>(null)
  const value = useRef<HTMLSpanElement>(null)
  const detail = useRef<HTMLSpanElement>(null)
  const metric = useRef<HTMLSpanElement>(null)
  const params = useRef<HTMLParagraphElement>(null)
  const last = useRef('')
  useFrameLoop(() => {
    const st = s.at()
    const key = `${st.index}${st.locked}`
    if (key === last.current || !root.current || !value.current) return
    last.current = key
    root.current.dataset.locked = String(st.locked)
    value.current.textContent = s.options[st.index]
    if (detail.current && s.detail) detail.current.textContent = s.detail(st.index)
    if (metric.current && s.metric) metric.current.textContent = s.metric(st.index)
    if (params.current && s.params) params.current.textContent = s.params(st.index)
    root.current.querySelectorAll<HTMLElement>('[data-i]').forEach((el) => {
      const i = Number(el.dataset.i)
      el.dataset.on = String(!st.locked && i === st.index)
      el.dataset.done = String(st.locked || i < st.index)
    })
  })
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
        {s.metric && (
          <span className="wk-sweep__metric">
            <span className="wk-sweep__label">{s.metricLabel}</span>
            <span ref={metric} className="wk-sweep__value">
              {s.metric(0)}
            </span>
          </span>
        )}
      </div>
      <ol className="wk-sweep__steps" aria-label={s.aria}>
        {s.options.map((o, i) => (
          <li key={o} data-i={i}>
            <button type="button" onClick={() => onPick?.(i)} title={`Show ${s.label.toLowerCase()} ${o}`}>
              {o}
            </button>
          </li>
        ))}
      </ol>
      {s.params && (
        <p ref={params} className="wk-sweep__params">
          {s.params(0)}
        </p>
      )}
      {/* the hint and the lock badge share one slot, so locking never changes the card's height */}
      <div className="wk-sweep__foot" aria-hidden="true">
        <p className="wk-sweep__hint">Scroll or click a name to step through · the page waits</p>
        <span className="wk-sweep__set">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {s.done}
        </span>
      </div>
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
      [SETUP_KEY, setupAt],
    ] as const) {
      const locked = at().locked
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
