import type { Category } from '../three/WingModel'
import { buildSteps } from '../content'
import { AIRFOILS } from './profiles'
import { mixPose, poseFor, SETUPS, type Pose } from './setups'

/*
 * One keyframe per scroll section. The scene interpolates between them as the
 * reader scrolls; `u` is the continuous section index.
 *
 * Each design stage shows the geometry as it was at that point. Until the wing
 * was designed for the printer (stage 09) it is drawn as simple extrusions of
 * the 2D profiles, one body per element (`concept`). From stage 09 on it is the
 * real SolidWorks parts (`show`), printed in three sections per element.
 */

export type V3 = [number, number, number]

export interface Concept {
  pri: number // primary (E423)
  sec: number // secondary (S1223)
  ter: number // tertiary (S1223)
  plate: number // endplates
  div: number // inner divider walls
  m: number // 0: straight extrusion, 1: lofted into the M
}

export interface Key {
  cam: V3
  look: V3
  show: Category[] // real parts
  concept: Concept
  explode: number
  tire: number
  hit?: number // 1 tints the tires: the wake is striking them
  wire: number
  ring: number // build photo ring: -1 hidden, else focused step index
  cfd: number // CFD colours on the model
  fea: number // FEA displacement colours on the model
  flow: Flow
  wrap: number // fiberglass layup wrapped onto the parts
  fit?: number // 1: auto-frame the design-stage model at a constant screen share (fit.ts)
  white?: number // 1: a white page, from the paint chapter to the end
  centre?: number // 1: the wing centred on screen (the paint chapter, for the cans to swirl round)
}

/** Illustrative flow trails for the CFD stages. */
export interface Flow {
  on: number
  lift: number // how far the wake is turned up behind the wing
  arch: number // M-loft: the wake splits into two arches around the tires
  rake: number // 0: a 2D slice beside the end of the wing, 1: across the whole span
}

const MAIN: Category[] = ['primary', 'secondary', 'tertiary', 'center', 'wall']
const ALL: Category[] = [...MAIN, 'rib', 'dowel']

const NONE: Concept = { pri: 0, sec: 0, ter: 0, plate: 0, div: 0, m: 0 }
const c = (o: Partial<Concept>): Concept => ({ ...NONE, ...o })
const NOFLOW: Flow = { on: 0, lift: 0, arch: 0, rake: 1 }
const flow = (lift: number, arch: number, rake: number): Flow => ({ on: 1, lift, arch, rake })
const BASE = { show: [] as Category[], concept: NONE, explode: 0, tire: 0, wire: 0, ring: -1, cfd: 0, fea: 0, flow: NOFLOW, wrap: 0 }

const thumb = (src: string) => src.replace(/^\/media\/(\w+)\/(.+)\.(jpg|png)$/, '/media/thumb/$1-$2.jpg')
export { thumb }

type StageKey = Pick<Key, 'cam' | 'look'> & Partial<Key>
const stage = (k: StageKey): Key => ({ ...BASE, ...k })

export const keys: Key[] = [
  // 0 intro: the finished wing, auto-framed into the right two-thirds of the screen (Rig in WakeScene)
  stage({ cam: [1.7, 0.8, 2.5], look: [-0.38, 0.12, 0.26], show: ALL, wrap: 1, fit: 1 }),
  // 1 part title, Analysis & Design: the first extrusion, three-quarter view, nothing on it yet
  stage({ cam: [2.1, 0.95, 1.7], look: [0, 0.1, 0], concept: c({ pri: 1 }), fit: 1 }),
  // 2 airfoil study: the candidate profiles, extruded straight, flip by until the E423 locks (airfoilAt). Side-on.
  stage({ cam: [2.55, 0.22, 0.25], look: [0, 0.12, 0], concept: c({ pri: 1 }), cfd: 1, flow: flow(0.05, 0, 0), fit: 1 }),
  // 3 two-element setups: the S1223 moves through the setups in the weekly notes, then locks on setup 9 (poseAt)
  stage({ cam: [2.15, 0.2, 0.06], look: [0, 0.15, 0.02], concept: c({ pri: 1, sec: 1 }), cfd: 1, flow: flow(0.1, 0, 0), fit: 1 }),
  // 4 M-loft: a single element lofted into the M. Head-on.
  stage({ cam: [0, 0.45, 2.6], look: [0, 0.1, 0], concept: c({ pri: 1, m: 1 }), cfd: 1, flow: flow(0.07, 1, 1), fit: 1 }),
  // 5 endplates: at the tip
  stage({ cam: [1.5, 0.5, 1.05], look: [0.65, 0.15, 0], concept: c({ pri: 1, m: 1, plate: 1 }), cfd: 1, flow: flow(0.08, 1, 1) }),
  // 6 two elements meet the tire: from behind, wake striking it
  stage({ cam: [1.55, 1.65, 2.15], look: [0.3, 0.05, -0.4], concept: c({ pri: 1, sec: 1, m: 1, plate: 1 }), tire: 1, hit: 1, cfd: 1, flow: flow(0.1, 1, 1), fit: 1 }),
  // 7 third element: nearly side-on, low, so the wake is seen lifting up and over the tire
  stage({ cam: [2.6, 0.55, 0.35], look: [0.45, 0.18, -0.5], concept: c({ pri: 1, sec: 1, ter: 1, m: 1, plate: 1 }), tire: 1, hit: 1, cfd: 1, flow: flow(0.3, 1, 1), fit: 1 }),
  // 8 structure check: displacement colours (after the team's URES plot), with the divider plates from the FEA model
  stage({ cam: [1.1, 1.75, 1.6], look: [0, 0.1, 0], concept: c({ pri: 1, sec: 1, ter: 1, m: 1, plate: 1, div: 1 }), fea: 1, fit: 1 }),
  // 9 design freeze: still one solid body per element
  stage({ cam: [1.45, 0.95, 1.95], look: [0, 0.14, 0], concept: c({ pri: 1, sec: 1, ter: 1, m: 1, plate: 1, div: 1 }), fit: 1 }),
  // 10 designed for the printer: the real parts arrive, each element in three printed sections
  stage({ cam: [1.25, 0.85, 1.95], look: [0, 0.2, 0], show: ALL, explode: 0.45 }),
  // 11 lighter, then reprinted
  stage({ cam: [-1.45, 0.95, 1.7], look: [0, 0.2, 0], show: ALL, explode: 0.6 }),
  // 12 final CAD: the fiberglass layup flies on and wraps the elements
  stage({ cam: [1.5, 0.75, 2.15], look: [0, 0.14, 0], show: ALL, wrap: 1 }),
  // 13 build intro: burst
  stage({ cam: [0, 1.15, 4.2], look: [0, 0.28, 0], show: ALL, explode: 1, ring: 0 }),
  // 14.. build steps: photo ring turns to each step
  ...buildSteps.map((_, i): Key => stage({ cam: [0, 1.0, 4.1], look: [0, 0.3, 0], show: ALL, explode: 1, ring: i })),
  // manufacturing improvements: the wheel goes, the parts hang exploded while the lessons read
  stage({ cam: [1.6, 0.9, 3.4], look: [0, 0.25, 0], show: ALL, explode: 0.85 }),
  // paint: the wheel flies out, the page turns white and the wing reassembles beside the pinned text; the
  // spray cans swirl round it with the scroll (SprayCans, PaintFx) and leave it gloss black.
  // The page stays white from here to the end.
  stage({ cam: [0, 0.62, 2.7], look: [0, 0.12, 0], show: ALL, wrap: 1, white: 1, fit: 1 }),
  // budget: the assembled, wrapped wing, low and close
  stage({ cam: [1.35, 0.42, 1.9], look: [0, 0.16, 0], show: ALL, wrap: 1, white: 1 }),
  // last: reassembled, finale
  stage({ cam: [-2.3, 1.05, 2.9], look: [0, 0.14, 0], show: ALL, wrap: 1, white: 1 }),
]

/* ---------------- trade studies (stages 01 and 02) ----------------
 * While one of these stages is on screen the page holds still and the wheel,
 * touch or arrow keys step through the options instead (see Wake.tsx). Each
 * study ends on the option the team chose, which locks in with a check.
 */
export const DESIGN_KEY = 1 // part title: Analysis & Design
export const AIRFOIL_KEY = 2
export const SETUP_KEY = 3
export const PAINT_KEY = keys.length - 3

export interface Study {
  key: number // keyframe the study plays on
  n: number // options; the last is the one chosen
  index: number // option the reader has stepped to
  shown: number // animated toward index
  lockedAt: number // time the last option was reached (ms)
}

export const studies: Record<'airfoil' | 'setup', Study> = {
  airfoil: { key: AIRFOIL_KEY, n: AIRFOILS.length, index: 0, shown: 0, lockedAt: 0 },
  setup: { key: SETUP_KEY, n: SETUPS.length, index: 0, shown: 0, lockedAt: 0 },
}

export interface StepState {
  index: number // option on screen
  from: number
  to: number
  e: number // blend from → to
  locked: boolean
}

function stepOf(st: Study): StepState {
  const s = Math.min(st.n - 1, Math.max(0, st.shown))
  const from = Math.min(Math.floor(s), st.n - 2)
  const e = s - from
  return { index: Math.round(s), from, to: from + 1, e, locked: st.index === st.n - 1 && s > st.n - 1.04 }
}
export const airfoilAt = () => stepOf(studies.airfoil)
export const setupAt = () => stepOf(studies.setup)

/** Once per frame: animate each study, and settle it when the reader is well before or past it. */
export function tickStudies(u: number, dt: number) {
  for (const st of Object.values(studies)) {
    if (u < st.key - 0.5) st.index = 0
    else if (u > st.key + 0.5) st.index = st.n - 1
    // jumping past a study (scrollbar, links) snaps it rather than playing it
    if (Math.abs(u - st.key) > 0.75) st.shown = st.index
    else st.shown += (st.index - st.shown) * (1 - Math.exp(-7 * dt))
  }
}

/** Main element and flap layout: the setup on screen during stage 02, easing to the final model after it. */
export function poseAt(u: number): Pose {
  const st = setupAt()
  const w = 1 - smooth(SETUP_KEY + 0.4, SETUP_KEY + 2.5, u)
  return mixPose(poseFor(SETUPS[st.from], SETUPS[st.to], st.e), w)
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** keyframe pair and eased blend for a scroll position */
export function sample(u: number): { a: Key; b: Key; t: number; k: number } {
  const n = keys.length - 1
  const cl = Math.min(n, Math.max(0, u))
  const k = Math.min(Math.floor(cl), n - 1)
  // hold each keyframe while it is being read, move between them
  return { a: keys[k], b: keys[k + 1], t: smooth(0.28, 0.82, cl - k), k }
}
export const num = (s: ReturnType<typeof sample>, f: (k: Key) => number) => f(s.a) + (f(s.b) - f(s.a)) * s.t

// shared, mutated by the scroll listener and read every frame (no React renders)
export const timeline = { u: 0 }

// explore mode: the reader drives the camera and sets the explode amount
export const explore = {
  on: false,
  explode: 0,
  // what the reader has switched on
  glass: true,
  paint: false, // gloss black on, or the raw print colours
  // a camera move requested by double-clicking something (consumed by the rig)
  fly: null as null | { pos: V3; look: V3 },
}

/* ---------------- the build photo wheel ----------------
 * The wheel's turn is tied to the page: scrolling through the build steps turns it,
 * and dragging it scrolls the page (Wake.tsx), so the card on the left always
 * matches the photos at the front. `s` is the continuous build step (0 .. n-1).
 */
// first build step's keyframe: the one after the burst, which is the first to show the wheel
export const BUILD_KEY = keys.findIndex((k) => k.ring >= 0) + 1
export const wheel = {
  // angle of each step's middle on the wheel, increasing (set by PhotoRing once the photos load)
  stepAngles: [] as number[],
  radius: 1.6,
  dragging: false,
}
// the current step's middle turns to face the camera head-on
export const WHEEL_FRONT = 0
// the burst (s = -1) holds the wheel this far short of the first step, so it turns in as the steps begin
const LEAD = 0.6
/** continuous build step for a scroll position: -1 at the burst, 0 .. n-1 through the steps */
export const ringStep = (u: number) => Math.min(buildSteps.length - 1, Math.max(-1, u - BUILD_KEY))
/** wheel angle (radians) for a continuous build step */
export function wheelAngle(s: number) {
  const a = wheel.stepAngles
  if (!a.length) return 0
  if (s < 0) return a[0] + s * LEAD
  const i = Math.min(a.length - 2, Math.max(0, Math.floor(s)))
  if (a.length === 1) return a[0]
  return a[i] + (a[i + 1] - a[i]) * Math.min(1, Math.max(0, s - i))
}
/** the continuous build step that brings an angle to the front (inverse of wheelAngle) */
export function wheelStep(angle: number) {
  const a = wheel.stepAngles
  if (a.length < 2) return 0
  if (angle <= a[0]) return Math.max(-1, (angle - a[0]) / LEAD)
  for (let i = 0; i < a.length - 1; i++) if (angle <= a[i + 1]) return i + (angle - a[i]) / (a[i + 1] - a[i])
  return a.length - 1
}

/*
 * The paint chapter, scrubbed by the scroll. PaintFx reads how far the reader is
 * through the paint section and sets `swirl` (0 → 1: the cans come in, circle the
 * wing and leave) and `coat` (0: the raw print colours under the glass, 1: the
 * gloss black it was sprayed). SprayCans (3D) places the cans from `swirl` and
 * publishes where each nozzle is on screen, so PaintFx can draw the spray from it.
 */
export interface Nozzle {
  on: boolean // in the frame and spraying
  x: number // screen position of the nozzle, CSS px
  y: number
  dx: number // unit screen direction of the spray
  dy: number
  reach: number // screen distance from the nozzle to the wing's middle, px
}
const nozzle = (): Nozzle => ({ on: false, x: 0, y: 0, dx: 1, dy: 0, reach: 100 })
export const paint = { coat: 0, swirl: 0, nozzles: [nozzle(), nozzle()] }

// reader preferences that hold for the whole story (the streamlines switch in the header)
export const view = { streamlines: true }
