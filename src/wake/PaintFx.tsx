import { useEffect, useRef } from 'react'
import { num, paint, sample, timeline } from './timeline'

/*
 * The paint chapter's spray, in the page over the 3D view. The scroll drives
 * it: how far the reader is through the paint section sets `paint.swirl`, which
 * carries the two cans (SprayCans, in 3D) in, round the wing and out, and
 * `paint.coat`, which takes the wing from its print colours to gloss black.
 * Each can sprays a cloud from its nozzle while it is round the wing; the cloud
 * thins and drifts off on its own time, so the wing shows through black.
 * Scrolling back up scrubs it all back.
 */

// the stretch of the paint section (0 at its top, 1 at its bottom, read at the middle of the screen)
// that the cans take to swirl round: inside the part where the wing is held, white and centred
const SWIRL = { from: 0.3, to: 0.76 }
// how much of the swirl it takes to coat the wing
const COAT = { from: 0.18, to: 0.8 }

interface Puff {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  grow: number
  age: number
  life: number
  a: number
  dot: boolean // a fine droplet rather than mist
  grey: boolean // a lighter wisp, so the cloud has some body
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** soft round sprite the cloud is drawn with */
function blob(color: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, color)
  grad.addColorStop(0.45, color.replace(/[\d.]+\)$/, '0.55)'))
  grad.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'))
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return c
}

export default function PaintFx() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = canvas.current!
    const g = cv.getContext('2d')!
    const mist = blob('rgba(14, 15, 17, 0.9)')
    const wisp = blob('rgba(70, 74, 80, 0.8)')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const root = document.querySelector<HTMLElement>('.wk')
    let section: HTMLElement | null = null
    let puffs: Puff[] = []
    const owed = [0, 0]
    let lastSwirl = 0
    let last = 0
    let raf = 0
    let w = 0
    let h = 0
    let dpr = 1

    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1)
      w = window.innerWidth
      h = window.innerHeight
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    size()
    window.addEventListener('resize', size)

    const emit = (i: number, count: number) => {
      const n = paint.nozzles[i]
      for (let k = 0; k < count; k++) {
        const dot = Math.random() < 0.35
        const spread = (Math.random() - 0.5) * (dot ? 0.5 : 0.42)
        const c = Math.cos(spread)
        const s = Math.sin(spread)
        const dx = n.dx * c - n.dy * s
        const dy = n.dx * s + n.dy * c
        // with the drag below a puff travels about speed / 2.6: the mist carries to the middle of
        // the wing and spreads round it, the droplets fly a little past
        const speed = n.reach * (dot ? 2.6 + Math.random() * 0.9 : 2.0 + Math.random() * 1.0)
        puffs.push({
          x: n.x,
          y: n.y,
          vx: dx * speed,
          vy: dy * speed,
          r: dot ? 0.8 + Math.random() * 1.6 : 5 + Math.random() * 7,
          grow: dot ? 0 : Math.min(w, h) * (0.16 + Math.random() * 0.14),
          age: 0,
          life: dot ? 0.8 + Math.random() * 0.7 : 2.4 + Math.random() * 1.4,
          a: dot ? 0.9 : 0.2 + Math.random() * 0.12,
          dot,
          grey: !dot && Math.random() < 0.3,
        })
      }
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
      last = now
      // the page's white, for the scrim and the cards (CSS reads --wk-white)
      root?.style.setProperty('--wk-white', num(sample(timeline.u), (k) => k.white ?? 0).toFixed(3))

      // where the reader is in the paint section drives the cans and the coat
      section ??= document.querySelector<HTMLElement>('.wk-paint')
      if (section) {
        const r = section.getBoundingClientRect()
        const p = (h / 2 - r.top) / r.height
        paint.swirl = clamp((p - SWIRL.from) / (SWIRL.to - SWIRL.from))
        paint.coat = smooth(COAT.from, COAT.to, paint.swirl)
      }

      // spray: mostly while the reader scrolls the cans on, so a paused cloud thins and shows the wing
      const speed = dt > 0 ? Math.abs(paint.swirl - lastSwirl) / dt : 0
      lastSwirl = paint.swirl
      if (!reduce.matches) {
        paint.nozzles.forEach((n, i) => {
          if (!n.on) {
            owed[i] = 0
            return
          }
          owed[i] += (10 + Math.min(300, speed * 1400)) * dt
          const count = Math.floor(owed[i])
          owed[i] -= count
          emit(i, count)
        })
      }

      // the cloud: slows, swells, rises a little and thins out
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      if (!puffs.length) return
      const drag = Math.exp(-2.6 * dt)
      const next: Puff[] = []
      for (const p of puffs) {
        p.age += dt
        if (p.age >= p.life) continue
        p.vx *= drag
        // the mist hangs where it lands; the droplets fall
        p.vy = p.vy * drag + (p.dot ? h * 0.25 * dt : 0)
        p.x += p.vx * dt
        p.y += p.vy * dt
        const k = p.age / p.life
        if (p.dot) {
          g.globalAlpha = p.a * (1 - k)
          g.fillStyle = '#0c0d0f'
          g.beginPath()
          g.arc(p.x, p.y, p.r, 0, Math.PI * 2)
          g.fill()
        } else {
          const r = p.r + p.grow * Math.sqrt(k) * 1.6
          // fade in over the first moment, hold, then thin out
          g.globalAlpha = p.a * Math.min(1, p.age / 0.12) * (1 - k * k)
          g.drawImage(p.grey ? wisp : mist, p.x - r, p.y - r, r * 2, r * 2)
        }
        next.push(p)
      }
      g.globalAlpha = 1
      // keep the cloud bounded on very fast scrolls
      puffs = next.length > 1800 ? next.slice(next.length - 1800) : next
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', size)
    }
  }, [])

  return (
    <div className="wk-paintfx" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  )
}
