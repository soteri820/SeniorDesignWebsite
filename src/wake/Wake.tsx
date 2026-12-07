import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import WakeScene from './WakeScene'
import { AIRFOIL_KEY, explore, keys, SWEEP_KEY, timeline } from './timeline'
import StudyReadout, { SweepCheck } from './SweepReadout'
import FieldLegend from './FieldLegend'
import { buildSteps, evolution, partCount, project, specs, videos } from '../content'
import './wake.css'


function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

const verdictWord = { carried: 'Carried forward', revised: 'Redesign', final: 'Locked' } as const

export default function Wake() {
  const [k, setK] = useState(0)
  const [exploring, setExploring] = useState(false)
  const [explode, setExplode] = useState(0)
  // what is switched on while exploring: the model, the photo wheel, the fiberglass
  const [layers, setLayers] = useState({ model: true, photos: true, glass: true })
  const toggle = useCallback((key: 'model' | 'photos' | 'glass') => {
    explore[key] = !explore[key]
    explore.fly = null
    setLayers({ model: explore.model, photos: explore.photos, glass: explore.glass })
  }, [])
  const gl = useMemo(hasWebGL, [])

  const enterExplore = useCallback(() => {
    // start from whatever the story is showing: exploded during the build, closed in the finale
    explore.explode = keys[k].explode
    explore.model = true
    explore.photos = keys[k].ring >= 0
    explore.glass = keys[k].wrap > 0.5
    explore.fly = null
    explore.on = true
    setExplode(explore.explode)
    setLayers({ model: explore.model, photos: explore.photos, glass: explore.glass })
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
      const key = ({ m: 'model', p: 'photos', g: 'glass' } as const)[e.key.toLowerCase()]
      if (key && !e.ctrlKey && !e.metaKey && !e.altKey) toggle(key)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      root.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [exploring, exitExplore, toggle])
  const secs = useRef<HTMLElement[]>([])

  useEffect(() => {
    let tops: number[] = []
    let hs: number[] = []
    const measure = () => {
      tops = secs.current.map((el) => el.offsetTop)
      hs = secs.current.map((el) => el.offsetHeight)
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
    measure()
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', () => {
      measure()
      onScroll()
    })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const reg = (i: number) => (el: HTMLElement | null) => {
    if (el) secs.current[i] = el
  }

  const stageIdx = k >= 1 && k <= 12 ? k - 1 : -1
  const buildIdx = k >= 14 && k < 14 + buildSteps.length ? k - 14 : -1
  const chapter = exploring ? 'Explore' : k === 0 ? 'Intro' : stageIdx >= 0 ? 'Design' : k >= 13 && k < 22 ? 'Build' : 'Finish'
  const inBuild = k >= 13 && k < 14 + buildSteps.length
  const canExplore = gl && k >= 13

  return (
    <div className={`wk ${gl ? '' : 'wk--flat'} ${exploring ? 'wk--explore' : ''}`}>
      {gl && (
        <div className="wk-canvas" aria-hidden={!exploring}>
          <WakeScene exploring={exploring} />
        </div>
      )}
      <div className="wk-scrim" aria-hidden="true" />
      {gl && <SweepCheck />}
      {gl && <FieldLegend />}

      <header className="wk-hud">
        <a href="#top" className="wk-hud__mark">
          <b>{project.team.replace(/\D/g, '')}</b> Front Wing
        </a>
        <span className="wk-hud__chapter">
          {chapter}
          {!exploring && stageIdx >= 0 && <em> · {String(stageIdx + 1).padStart(2, '0')} of 12</em>}
          {!exploring && buildIdx >= 0 && <em> · {buildIdx + 1} of {buildSteps.length}</em>}
        </span>
        <div className="wk-hud__bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${k / (keys.length - 1)})` }} />
        </div>
      </header>

      {canExplore && !exploring && (
        <button type="button" className="wk-explore-cta" onClick={enterExplore}>
          {inBuild ? 'Explore the photo wheel' : 'Explore the model'}
        </button>
      )}
      {exploring && (
        <div className="wk-explore" role="group" aria-label="3D view controls">
          <p className="wk-explore__hint">
            Drag to rotate · Scroll to zoom · Right-drag to pan · Double-click a photo to fly to it
          </p>
          <div className="wk-explore__row wk-explore__layers">
            {(
              [
                ['model', 'Model', 'M'],
                ['photos', 'Photo wheel', 'P'],
                ['glass', 'Fiberglass', 'G'],
              ] as const
            ).map(([key, label, kbd]) => (
              <button
                key={key}
                type="button"
                className="wk-toggle"
                aria-pressed={layers[key]}
                disabled={key === 'glass' && !layers.model}
                onClick={() => toggle(key)}
              >
                {label} <kbd>{kbd}</kbd>
              </button>
            ))}
          </div>
          <div className="wk-explore__row">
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
            <button type="button" onClick={exitExplore}>
              Back to the story <kbd>Esc</kbd>
            </button>
          </div>
        </div>
      )}

      <main aria-hidden={exploring}>
        <section id="top" ref={reg(0)} className="wk-sec wk-intro">
          <p className="wk-intro__club">The front wing</p>
          <h1>
            <span className="wk-intro__kicker">{project.year} ME Senior Design · {project.team}</span>
            {project.club}
          </h1>
          <p className="wk-intro__lede">
            Nine months of a three-element front wing: from a 2D airfoil table to {partCount} parts bonded on threaded rod. Scroll to rebuild it.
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

        {evolution.map((s, i) => (
          <section key={s.id} ref={reg(i + 1)} className={`wk-sec wk-stage ${i + 1 === SWEEP_KEY || i + 1 === AIRFOIL_KEY ? 'wk-stage--sweep' : ''}`}>
            <div className="wk-stage__col">
              <article className={`wk-card wk-card--${s.verdict}`}>
                <div className="wk-card__top">
                  <span className="wk-card__n">{s.n}</span>
                  <span className="wk-card__when">{s.when}</span>
                </div>
                <h2>{s.title}</h2>
                <p>{s.finding}</p>
                {i + 1 === AIRFOIL_KEY && <StudyReadout study="airfoil" />}
                {i + 1 === SWEEP_KEY && <StudyReadout study="sweep" />}
                <p className="wk-card__call">
                  <b>{verdictWord[s.verdict]}</b>
                  {s.decision}
                </p>
                {s.figures.length > 0 && (
                  <details className="wk-card__figs">
                    <summary>
                      {s.figures.length === 1 ? 'Open the figure' : `All ${s.figures.length} figures`}
                    </summary>
                    <div>
                      {s.figures.map((f) => (
                        <figure key={f.src}>
                          <a href={f.src} target="_blank" rel="noreferrer">
                            <img src={f.src} alt={f.caption} loading="lazy" />
                          </a>
                          <figcaption>{f.caption}</figcaption>
                        </figure>
                      ))}
                    </div>
                  </details>
                )}
              </article>
              {s.figures[0] && (
                <figure className="wk-lead">
                  <a href={s.figures[0].src} target="_blank" rel="noreferrer">
                    <img src={s.figures[0].src} alt={s.figures[0].caption} loading="lazy" />
                  </a>
                  <figcaption>{s.figures[0].caption}</figcaption>
                </figure>
              )}
            </div>
          </section>
        ))}

        <section ref={reg(13)} className="wk-sec wk-burst">
          <h2>{partCount} parts</h2>
          <p>18 printed element sections, 5 M-centre pieces, 16 waterjet aluminium ribs, 4 walls and 18 dowels. Here is how they were made.</p>
        </section>

        {buildSteps.map((b, i) => (
          <section key={b.id} ref={reg(14 + i)} className="wk-sec wk-build">
            <article className="wk-card wk-card--build">
              <div className="wk-card__top">
                <span className="wk-card__n">{b.n}</span>
                <span className="wk-card__when">{b.when}</span>
              </div>
              <h2>{b.title}</h2>
              <p>{b.body}</p>
              <div className="wk-card__strip">
                {b.photos.map((p) => (
                  <a key={p.src} href={p.src} target="_blank" rel="noreferrer" title={p.caption}>
                    <img src={p.src} alt={p.caption} loading="lazy" />
                  </a>
                ))}
              </div>
            </article>
          </section>
        ))}

        <section ref={reg(14 + buildSteps.length)} className="wk-sec wk-finale">
          <h2>Front Wing</h2>
          <p className="wk-finale__by">
            {project.year} {project.team} Senior Design · {project.club}
          </p>
          <div className="wk-finale__videos">
            <figure>
              <video src={videos.iso} controls muted loop playsInline preload="metadata" />
              <figcaption>The Oct 31 assembly in SolidWorks, isometric</figcaption>
            </figure>
            <figure>
              <video src={videos.front} controls muted loop playsInline preload="metadata" />
              <figcaption>Front</figcaption>
            </figure>
          </div>
          <p className="wk-finale__note">Every CFD image is the team’s own Ansys Fluent output.</p>
        </section>
      </main>
    </div>
  )
}
