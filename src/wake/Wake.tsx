import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import WakeScene from './WakeScene'
import { AIRFOIL_KEY, DESIGN_KEY, explore, keys, PAINT_KEY, SETUP_KEY, studies, thumb, tickStudies, timeline, view, type Study } from './timeline'
import StudyReadout, { SweepCheck, useFrameLoop } from './SweepReadout'
import FieldLegend from './FieldLegend'
import Lightbox, { type Shot } from './Lightbox'
import PaintFx from './PaintFx'
import CadWipe from './CadWipe'
import { useWheelDrag } from './wheelDrag'
import { bom, buildSteps, evolution, improvements, paintFinished, paintStep, partCount, project, specs } from '../content'
import './wake.css'


function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

const money = (n: number) => `$${n.toFixed(2)}`
const BOM_TOTAL = bom.reduce((t, b) => t + b.qty * b.unit, 0)
// section indices: intro; Analysis & Design (its title, then the stages);
// Manufacturing (the parts burst, then the build steps on the photo wheel, then the improvements); Paint; budget; finale
const STAGES = evolution.length
const FIRST_STAGE = DESIGN_KEY + 1
const BURST_KEY = FIRST_STAGE + STAGES
const BUILD_KEY = BURST_KEY + 1
const LESSONS_KEY = BUILD_KEY + buildSteps.length
const BUDGET_KEY = PAINT_KEY + 1
if (PAINT_KEY !== LESSONS_KEY + 1) console.warn('Wake: paint section and keyframe are out of step')

/** Height of the fixed header: content resting on screen stays clear of it. */
const hudHeight = () => document.querySelector<HTMLElement>('.wk-hud')?.offsetHeight ?? 0
const GAP = 16

/**
 * Scroll position that rests a stage on screen with its left column fully in view: centred in the
 * space under the header, or, if it is taller than that, with its top just under the header.
 */
function restTop(sec: HTMLElement) {
  const col = sec.querySelector<HTMLElement>('.wk-stage__col, .wk-card')
  const vh = window.innerHeight
  if (!col) return sec.offsetTop + sec.offsetHeight / 2 - vh / 2
  const hud = hudHeight()
  // where the column sits in the section before any sticking (it is centred in the section)
  const natural = sec.offsetTop + (sec.offsetHeight - col.offsetHeight) / 2
  const want = hud + Math.max(GAP, (vh - hud - col.offsetHeight) / 2)
  return Math.max(0, natural - want)
}

const verdictWord = { carried: 'Carried forward', revised: 'Redesign', final: 'Locked' } as const

export default function Wake() {
  const [k, setK] = useState(0)
  const [exploring, setExploring] = useState(false)
  const [explode, setExplode] = useState(0)
  // a figure popped out to the middle of the screen, with the rest of its section
  const [shown, setShown] = useState<{ shots: Shot[]; index: number } | null>(null)
  const lightboxOpen = useRef(false)
  lightboxOpen.current = shown !== null
  const popOut = (shots: Shot[], index: number) => (e: React.MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return // let a modified click open a tab
    e.preventDefault()
    setShown({ shots, index })
  }
  // what is switched on while exploring: the fiberglass, the gloss-black paint
  const [layers, setLayers] = useState({ glass: true, paint: false })
  const toggle = useCallback((key: 'glass' | 'paint') => {
    explore[key] = !explore[key]
    explore.fly = null
    setLayers({ glass: explore.glass, paint: explore.paint })
  }, [])
  const gl = useMemo(hasWebGL, [])
  const [streamlines, setStreamlines] = useState(view.streamlines)
  const toggleStreamlines = () => {
    view.streamlines = !view.streamlines
    setStreamlines(view.streamlines)
  }

  const enterExplore = useCallback(() => {
    // start from whatever the story is showing: exploded during the build, closed in the finale
    explore.explode = keys[k].explode
    explore.glass = keys[k].wrap > 0.5
    // painted if the story has already reached the paint
    explore.paint = k >= PAINT_KEY
    explore.fly = null
    explore.on = true
    setExplode(explore.explode)
    setLayers({ glass: explore.glass, paint: explore.paint })
    setExploring(true)
  }, [k])
  const exitExplore = useCallback(() => {
    explore.on = false
    setExploring(false)
  }, [])

  // explore mode: the page stops scrolling so the wheel can zoom the 3D view
  useEffect(() => {
    if (!exploring) return
    const root = document.documentElement
    root.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exitExplore()
      const key = ({ g: 'glass', p: 'paint' } as const)[e.key.toLowerCase()]
      if (key && !e.ctrlKey && !e.metaKey && !e.altKey) toggle(key)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      root.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [exploring, exitExplore, toggle])
  const secs = useRef<HTMLElement[]>([])
  const holdRef = useRef<HTMLDivElement>(null)
  // during the build, grabbing and turning the photo wheel scrolls the story with it
  useWheelDrag(secs, gl && !exploring)

  // the header's height, for the columns that stick just under it (wake.css: --wk-hud)
  useEffect(() => {
    const hud = document.querySelector<HTMLElement>('.wk-hud')
    if (!hud) return
    const set = () => document.documentElement.style.setProperty('--wk-hud', `${hud.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(hud)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    let tops: number[] = []
    let hs: number[] = []
    const measure = () => {
      tops = secs.current.map((el) => el.offsetTop)
      hs = secs.current.map((el) => el.offsetHeight)
      // the intro opens on the model alone: its first screen is an empty hold the text slides up
      // through, and the model only starts to move once the text has fully arrived
      const hold = holdRef.current?.offsetHeight ?? 0
      if (hs.length) {
        tops[0] += hold
        hs[0] = Math.max(1, hs[0] - hold)
      }
    }
    let last = -1
    const onScroll = () => {
      const c = window.scrollY + window.innerHeight / 2
      let i = 0
      while (i < tops.length - 1 && c >= tops[i + 1]) i++
      const f = Math.min(1, Math.max(0, (c - tops[i]) / hs[i]))
      // keyframe i is fully held at the middle of its section
      timeline.u = Math.min(keys.length - 1, Math.max(0, i + f - 0.5))
      if (i !== last) {
        last = i
        setK(i)
      }
    }
    const onResize = () => {
      measure()
      onScroll()
    }
    onResize()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // trade studies: animate them every frame
  const lastFrame = useRef(0)
  useFrameLoop(() => {
    const now = performance.now()
    const dt = lastFrame.current ? Math.min(0.1, (now - lastFrame.current) / 1000) : 0
    lastFrame.current = now
    tickStudies(timeline.u, dt)
  })

  // ...and while one is on screen, hold the page: the wheel, a swipe or the arrow
  // keys step through its options instead, until the last one locks in
  useEffect(() => {
    if (!gl) return
    let acc = 0
    let lastStep = 0
    let touchY = 0
    // scroll travel per option: a couple of wheel notches, so each design gets a moment on screen
    const THRESHOLD = 160
    const active = () => Object.values(studies).find((st) => Math.abs(timeline.u - st.key) < 0.3)
    const centre = (st: Study) => restTop(secs.current[st.key])
    /** Use a scroll input to step; returns false when the page should scroll as normal. */
    const step = (amount: number) => {
      const st = active()
      if (!st || explore.on || lightboxOpen.current || amount === 0) return false
      const dir = Math.sign(amount)
      const now = performance.now()
      // let the reader leave: forward once the choice has locked (after a beat), back from the first option
      if (dir > 0 && st.index === st.n - 1 && now - st.lockedAt > 700) return false
      if (dir < 0 && st.index === 0) return false
      const target = centre(st)
      if (Math.abs(window.scrollY - target) > 2) window.scrollTo({ top: target, behavior: 'smooth' })
      if (Math.sign(acc) !== dir) acc = 0
      acc += amount
      if (Math.abs(acc) >= THRESHOLD && now - lastStep > 380) {
        st.index = Math.min(st.n - 1, Math.max(0, st.index + dir))
        if (st.index === st.n - 1) st.lockedAt = now
        acc = 0
        lastStep = now
      }
      return true
    }
    const onWheel = (e: WheelEvent) => {
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1
      if (step(e.deltaY * unit)) e.preventDefault()
    }
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0].clientY
    }
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0].clientY
      if (step((touchY - y) * 1.4)) e.preventDefault()
      touchY = y
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const fwd = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
      const back = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
      if ((fwd || back) && step((fwd ? 1 : -1) * THRESHOLD)) e.preventDefault()
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKey)
    }
  }, [gl])

  // clicking an option in a study's strip jumps straight to it, scrolling back to the study if need be
  const pickTimer = useRef(0)
  const pick = useCallback((name: keyof typeof studies, i: number) => {
    const st = studies[name]
    const sec = secs.current[st.key]
    if (!sec) return
    const choose = () => {
      st.index = i
      if (i === st.n - 1) st.lockedAt = performance.now()
    }
    choose()
    const target = restTop(sec)
    window.scrollTo({ top: target, behavior: 'smooth' })
    // passing other sections on the way can reset the study; choose again once the page arrives
    const until = performance.now() + 1500
    cancelAnimationFrame(pickTimer.current)
    const settle = () => {
      choose()
      if (Math.abs(window.scrollY - target) > 2 && performance.now() < until) pickTimer.current = requestAnimationFrame(settle)
    }
    pickTimer.current = requestAnimationFrame(settle)
  }, [])

  const reg = (i: number) => (el: HTMLElement | null) => {
    if (el) secs.current[i] = el
  }

  const stageIdx = k >= FIRST_STAGE && k < BURST_KEY ? k - FIRST_STAGE : -1
  const buildIdx = k >= BUILD_KEY && k < LESSONS_KEY ? k - BUILD_KEY : -1
  const chapter = exploring
    ? 'Explore'
    : k === 0
      ? 'Intro'
      : k < BURST_KEY
        ? 'Analysis & Design'
        : k < PAINT_KEY
          ? 'Manufacturing'
          : k === PAINT_KEY
            ? 'Paint'
            : k === BUDGET_KEY
              ? 'Budget'
              : 'Finish'
  const canExplore = gl && k >= BURST_KEY

  return (
    <div className={`wk ${gl ? '' : 'wk--flat'} ${exploring ? 'wk--explore' : ''} ${k === PAINT_KEY ? 'wk--paint' : ''} ${k === BUDGET_KEY + 1 ? 'wk--finale' : ''}`}>
      {gl && (
        <div className="wk-canvas" aria-hidden={!exploring} role="img" aria-label={`3D model of the front wing, ${partCount} parts`}>
          <WakeScene exploring={exploring} />
        </div>
      )}
      <div className="wk-scrim" aria-hidden="true" />
      {gl && <SweepCheck />}
      {gl && <FieldLegend />}
      {gl && !exploring && <PaintFx />}

      <header className="wk-hud">
        <a href="#top" className="wk-hud__mark">
          <b>{project.team.replace(/\D/g, '')}</b> Front Wing
        </a>
        <span className="wk-hud__team">{project.members.join(' · ')}</span>
        {gl && (
          <button
            type="button"
            className="wk-hud__switch"
            aria-pressed={streamlines}
            title="Show or hide the illustrative flow streamlines"
            onClick={toggleStreamlines}
          >
            <span aria-hidden="true" className="wk-hud__switch-dot" />
            Streamlines {streamlines ? 'on' : 'off'}
          </button>
        )}
        <span className="wk-hud__chapter">
          {chapter}
          {!exploring && stageIdx >= 0 && <em> · {String(stageIdx + 1).padStart(2, '0')} of {STAGES}</em>}
          {!exploring && buildIdx >= 0 && <em> · {buildIdx + 1} of {buildSteps.length}</em>}
        </span>
        <div className="wk-hud__bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${k / (keys.length - 1)})` }} />
        </div>
      </header>

      {canExplore && !exploring && (
        <button type="button" className="wk-explore-cta" onClick={enterExplore}>
          Explore the model
        </button>
      )}
      {exploring && (
        <div className="wk-explore" role="group" aria-label="3D view controls">
          <div className="wk-explore__head">
            <span>View</span>
          </div>
          <div className="wk-explore__row wk-explore__layers">
            {(
              [
                ['glass', 'Fiberglass', 'G'],
                ['paint', 'Paint', 'P'],
              ] as const
            ).map(([key, label, kbd]) => (
              <button
                key={key}
                type="button"
                className="wk-toggle"
                aria-pressed={layers[key]}
                onClick={() => toggle(key)}
              >
                {label} <kbd>{kbd}</kbd>
              </button>
            ))}
          </div>
          <div className="wk-explore__row wk-explore__end">
            <label className="wk-explore__slider">
              <span>Explode</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explode}
                onChange={(e) => {
                  explore.explode = Number(e.target.value)
                  setExplode(explore.explode)
                }}
              />
            </label>
            <button type="button" className="wk-explore__back" onClick={exitExplore}>
              Back to the story <kbd>Esc</kbd>
            </button>
          </div>
          <p className="wk-explore__hint">
            <span className="wk-mouse-only">Drag to rotate · Scroll to zoom · Right-drag to pan</span>
            <span className="wk-touch-only">Drag to rotate · Pinch to zoom · Two fingers to pan</span>
          </p>
        </div>
      )}

      <main aria-hidden={exploring}>
        <section id="top" ref={reg(0)} className="wk-sec wk-intro">
          <div ref={holdRef} className="wk-intro__hold" aria-hidden="true" />
          <h1>{project.club}</h1>
          <p className="wk-intro__sub">{project.year} Mechanical Engineering Senior Design · {project.team}</p>
          <p className="wk-intro__lede">
            A three-element front wing for the club’s FSAE car, taken from airfoil selection through CFD and FEA to {partCount} printed and waterjet-cut parts. Scroll to rebuild it.
          </p>
          <dl className="wk-intro__specs">
            {specs.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd>{s.value} <small>{s.unit}</small></dd>
              </div>
            ))}
          </dl>
          <span className="wk-cue" aria-hidden="true">Scroll</span>
        </section>

        <section ref={reg(DESIGN_KEY)} className="wk-sec wk-part">
          <h2>Analysis &amp; Design</h2>
          <p>{STAGES} stages, from the first airfoil trade study through CFD and FEA to the CAD that was printed.</p>
        </section>

        {evolution.map((s, i) => (
          <section
            key={s.id}
            ref={reg(i + FIRST_STAGE)}
            className={`wk-sec wk-stage ${i + FIRST_STAGE === AIRFOIL_KEY || i + FIRST_STAGE === SETUP_KEY ? 'wk-stage--study' : ''}`}
          >
            <div className="wk-stage__col">
              <article className={`wk-card wk-card--${s.verdict}`}>
                <h2>{s.title}</h2>
                <p className="wk-card__meta">
                  <span className="wk-card__n">{s.n}</span>
                  <span className="wk-card__when">{s.when}</span>
                </p>
                <p>{s.finding}</p>
                {s.dims && (
                  <div className="wk-dims">
                    <p className="wk-dims__title">{s.dims.title}</p>
                    <dl>
                      {s.dims.rows.map(([label, value]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                    {s.dims.note && <p className="wk-dims__note">{s.dims.note}</p>}
                  </div>
                )}
                {i + FIRST_STAGE === AIRFOIL_KEY && <StudyReadout study="airfoil" onPick={(i) => pick('airfoil', i)} />}
                {i + FIRST_STAGE === SETUP_KEY && <StudyReadout study="setup" onPick={(i) => pick('setup', i)} />}
                <p className="wk-card__call">
                  <b>{verdictWord[s.verdict]}</b>
                  {s.decision.split('\n').map((line, li) => (
                    <Fragment key={li}>
                      {li > 0 && <br />}
                      {line}
                    </Fragment>
                  ))}
                </p>
                {/* study stages may hide the lead figure, so their list keeps it; elsewhere the lead
                    is always shown beside the card, so the list skips it rather than repeat it */}
                {(() => {
                  const study = i + FIRST_STAGE === AIRFOIL_KEY || i + FIRST_STAGE === SETUP_KEY
                  const skip = study ? 0 : 1
                  const rest = s.figures.slice(skip)
                  if (rest.length === 0) return null
                  return (
                  <details className="wk-card__figs">
                    <summary>
                      {study
                        ? rest.length === 1 ? 'Open the figure' : `All ${rest.length} figures`
                        : rest.length === 1 ? 'One more figure' : `${rest.length} more figures`}
                    </summary>
                    <div>
                      {rest.map((f, fi) => (
                        <figure key={f.src}>
                          <a href={f.src} onClick={popOut(s.figures, fi + skip)}>
                            <img src={f.src} alt={f.caption} loading="lazy" />
                          </a>
                          <figcaption>{f.caption}</figcaption>
                        </figure>
                      ))}
                    </div>
                  </details>
                  )
                })()}
              </article>
              {s.figures[0] && (
                <figure className="wk-lead">
                  <a href={s.figures[0].src} onClick={popOut(s.figures, 0)}>
                    <img src={s.figures[0].src} alt={s.figures[0].caption} loading="lazy" />
                  </a>
                  <figcaption>{s.figures[0].caption}</figcaption>
                </figure>
              )}
            </div>
          </section>
        ))}

        <section ref={reg(BURST_KEY)} className="wk-sec wk-part wk-burst">
          <h2>Manufacturing</h2>
          <p>
            <b>{partCount} parts:</b> 18 printed element sections, 5 M-center pieces, 16 waterjet aluminum ribs, 4 walls and 18 dowels. Here is how they were made.
          </p>
        </section>

        {buildSteps.map((b, i) => (
          <section key={b.id} ref={reg(BUILD_KEY + i)} className="wk-sec wk-build">
            <article className="wk-card wk-card--build">
              <h2>{b.title}</h2>
              <p className="wk-card__meta">
                <span className="wk-card__n">{b.n}</span>
                <span className="wk-card__when">{b.when}</span>
              </p>
              <p>{b.body}</p>
              {b.photos.length > 0 && (
              <div className="wk-card__strip">
                {b.photos.map((p, pi) => (
                  <a key={p.src} href={p.src} onClick={popOut(b.photos, pi)} title={p.caption}>
                    <img src={thumb(p.src)} alt={p.caption} loading="lazy" />
                  </a>
                ))}
              </div>
              )}
            </article>
          </section>
        ))}

        <section ref={reg(LESSONS_KEY)} className="wk-sec wk-build wk-lessons">
          <article className="wk-card wk-card--build">
            <h2>Manufacturing Improvements</h2>
            <p className="wk-card__meta">
              <span className="wk-card__when">What we would change next time</span>
            </p>
            <ul className="wk-lessons__list">
              {improvements.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </article>
        </section>

        <section ref={reg(PAINT_KEY)} className="wk-sec wk-paint">
          {/* pinned: the text holds still for the section's fixed run of scroll while the cans swirl */}
          <div className="wk-paint__pin">
          <div className="wk-part">
            <h2>{paintStep.title}</h2>
            <p>The last coat: the print colors go under gloss black.</p>
          </div>
          <article className="wk-card wk-card--paint">
            <p className="wk-card__meta">
              <span className="wk-card__n">{paintStep.n}</span>
              <span className="wk-card__when">{paintStep.when}</span>
            </p>
            <p>{paintStep.body}</p>
            <div className="wk-card__strip">
              {paintStep.photos.map((p, pi) => (
                <a key={p.src} href={p.src} onClick={popOut(paintStep.photos, pi)} title={p.caption}>
                  <img src={thumb(p.src)} alt={p.caption} loading="lazy" />
                </a>
              ))}
            </div>
            <p className="wk-card__sub">The finished wing</p>
            <div className="wk-finished">
              {paintFinished.map((p, pi) => (
                <a key={p.src} href={p.src} onClick={popOut(paintFinished, pi)} title={p.caption}>
                  <img src={thumb(p.src)} alt={p.caption} loading="lazy" />
                </a>
              ))}
            </div>
          </article>
          </div>
        </section>

        <section ref={reg(BUDGET_KEY)} className="wk-sec wk-budget">
          <CadWipe gl={gl} popOut={popOut} />
          <article className="wk-card wk-card--budget">
            <h2>What it cost</h2>
            <p className="wk-card__meta">
              <span className="wk-card__when">Bill of materials</span>
              <span className="wk-card__when">{bom.length} line items</span>
            </p>
            <p>Everything bought for the build, from the cloth and resin to the rod and plate stock: {money(BOM_TOTAL)} in all.</p>
            <div className="wk-bom" role="region" aria-label="Bill of materials" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Material</th>
                    <th scope="col" className="wk-bom__from">Supplier</th>
                    <th scope="col" className="num">Qty</th>
                    <th scope="col" className="num">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {bom.map((b) => (
                    <tr key={b.item}>
                      <th scope="row">{b.item}</th>
                      <td className="wk-bom__from">{b.supplier}</td>
                      <td className="num">{b.qty}</td>
                      <td className="num" title={`${b.qty} × ${money(b.unit)}`}>{money(b.qty * b.unit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className="wk-bom__from" />
                    <td />
                    <td className="num">{money(BOM_TOTAL)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </article>
        </section>

        <section ref={reg(BUDGET_KEY + 1)} className="wk-sec wk-finale">
          <div className="wk-finale__foot">
            <div className="wk-finale__text">
              <h2>Front Wing</h2>
              <p className="wk-finale__by">
                {project.year} {project.team} Senior Design · {project.club}
              </p>
              <p className="wk-finale__note">Every CFD image is the team’s own Ansys Fluent output.</p>
            </div>
            <a className="wk-finale__qr" href={project.url} title={`Scan to open ${project.url.replace(/^https?:\/\//, '')}`}>
              <img src="/qr-site.svg" alt={`QR code for ${project.url}`} width={33} height={33} />
            </a>
          </div>
        </section>
      </main>
      {shown && (
        <Lightbox shots={shown.shots} index={shown.index} onIndex={(index) => setShown({ ...shown, index })} onClose={() => setShown(null)} />
      )}
    </div>
  )
}
