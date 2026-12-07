import { useEffect, useMemo, useRef, useState } from 'react'
import WakeScene from './WakeScene'
import { keys, timeline } from './timeline'
import { buildSteps, evolution, project, specs, videos } from '../content'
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
  const gl = useMemo(hasWebGL, [])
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
  const chapter = k === 0 ? 'Intro' : stageIdx >= 0 ? 'Design' : k >= 13 && k < 22 ? 'Build' : 'Finish'

  return (
    <div className={`wk ${gl ? '' : 'wk--flat'}`}>
      {gl && (
        <div className="wk-canvas" aria-hidden="true">
          <WakeScene />
        </div>
      )}
      <div className="wk-scrim" aria-hidden="true" />

      <header className="wk-hud">
        <a href="#top" className="wk-hud__mark">
          <b>{project.team.replace(/\D/g, '')}</b> Front Wing
        </a>
        <span className="wk-hud__chapter">
          {chapter}
          {stageIdx >= 0 && <em> · {String(stageIdx + 1).padStart(2, '0')} of 12</em>}
          {buildIdx >= 0 && <em> · {buildIdx + 1} of {buildSteps.length}</em>}
        </span>
        <div className="wk-hud__bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${k / (keys.length - 1)})` }} />
        </div>
      </header>

      <main>
        <section id="top" ref={reg(0)} className="wk-sec wk-intro">
          <p className="wk-intro__club">{project.club} · {project.year} {project.course}</p>
          <h1>
            Ride the
            <br />
            wake
          </h1>
          <p className="wk-intro__lede">
            Nine months of a three-element front wing, told in one flight: from a 2D airfoil table to 54 parts bonded on threaded rod. Scroll to rebuild it.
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
          <section key={s.id} ref={reg(i + 1)} className="wk-sec wk-stage">
            <article className={`wk-card wk-card--${s.verdict}`}>
              <div className="wk-card__top">
                <span className="wk-card__n">{s.n}</span>
                <span className="wk-card__when">{s.when}</span>
              </div>
              <h2>{s.title}</h2>
              <p>{s.finding}</p>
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
          </section>
        ))}

        <section ref={reg(13)} className="wk-sec wk-burst">
          <h2>54 parts</h2>
          <p>18 printed element sections, 6 M-centre pieces, 10 waterjet aluminium ribs, 4 walls and 16 dowels. Here is how they were made.</p>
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
