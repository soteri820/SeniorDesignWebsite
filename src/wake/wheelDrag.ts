import { useEffect, type RefObject } from 'react'
import { buildSteps } from '../content'
import { BUILD_KEY, explore, ringStep, timeline, wheel, wheelAngle, wheelStep } from './timeline'

/*
 * Grab the build photo wheel and turn it: the turn is converted back into a scroll
 * position, so the page (and the build card on the left) follows the wheel. Letting
 * go settles on the nearest step, carried a little further by a flick.
 */

const LAST = buildSteps.length - 1
// pointer targets that keep their own behaviour (the cards, links and controls)
const SKIP = 'a, button, input, label, summary, details, header, .wk-card, .wk-explore, .wk-explore-cta'
// the wheel can be grabbed from the burst through the last build step
const onWheel = () => !explore.on && timeline.u > BUILD_KEY - 1.5 && timeline.u < LAST + BUILD_KEY + 0.5

/** Scroll position at which the story reaches `u` (inverse of the scroll listener in Wake.tsx). */
function scrollFor(secs: HTMLElement[], u: number) {
  const i = Math.min(secs.length - 1, Math.max(0, Math.floor(u + 0.5)))
  const el = secs[i]
  return el.offsetTop + (u + 0.5 - i) * el.offsetHeight - window.innerHeight / 2
}

export function useWheelDrag(secs: RefObject<HTMLElement[]>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    let drag: null | { x: number; id: number } = null
    // the angle the reader has dragged the wheel to, and its recent speed (radians / s)
    let angle = 0
    let vel = 0
    let lastT = 0

    // a frame late, so the story's own scroll listener has updated the timeline first
    const sync = () => requestAnimationFrame(() => root.classList.toggle('wk-wheel', onWheel()))
    // radians of turn per pixel of drag: the wheel's front edge tracks the pointer
    // (the camera is ~2.3 units from it with a 34° field of view)
    const perPx = () => (2.3 * 2 * Math.tan((17 * Math.PI) / 180)) / (window.innerHeight * wheel.radius)
    const goTo = (s: number, smooth: boolean) => {
      const u = BUILD_KEY + Math.min(LAST, Math.max(-1, s))
      window.scrollTo({ top: scrollFor(secs.current ?? [], u), behavior: smooth ? 'smooth' : 'instant' })
    }

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !onWheel() || !wheel.stepAngles.length) return
      if ((e.target as Element).closest?.(SKIP)) return
      e.preventDefault()
      drag = { x: e.clientX, id: e.pointerId }
      angle = wheelAngle(ringStep(timeline.u))
      vel = 0
      lastT = performance.now()
      wheel.dragging = true
      root.classList.add('wk-wheeling')
    }
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      // dragging left brings the next photos round to the front
      const d = -(e.clientX - drag.x) * perPx()
      drag.x = e.clientX
      angle = wheelAngle(wheelStep(angle + d)) // clamp to the wheel's ends
      const now = performance.now()
      const dt = Math.max(1, now - lastT) / 1000
      vel = vel * 0.6 + (d / dt) * 0.4
      lastT = now
      goTo(wheelStep(angle), false)
    }
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      drag = null
      wheel.dragging = false
      root.classList.remove('wk-wheeling')
      // a flick carries on by up to one more step; then settle on the nearest step
      const here = wheelStep(angle)
      const still = performance.now() - lastT > 120
      const flick = still ? 0 : Math.min(1, Math.max(-1, wheelStep(angle + vel * 0.2) - here))
      goTo(Math.round(here + flick), true)
    }

    sync()
    window.addEventListener('scroll', sync, { passive: true })
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      root.classList.remove('wk-wheel', 'wk-wheeling')
      wheel.dragging = false
      window.removeEventListener('scroll', sync)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [secs, enabled])
}
