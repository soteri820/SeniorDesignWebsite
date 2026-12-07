import { PRIMARY, SECONDARY, type P2 } from './profiles'

/*
 * The two-element setups from the team's weekly notes (setup table, Mar–Apr
 * 2026). Each one places a 200 mm S1223 relative to the E423 main element:
 *   gap   height of the flap above the main element's trailing-edge tip (mm)
 *   dist  distance from the main element's leading edge to the flap's (mm)
 * plus the main chord and both angles of attack, and the downforce and drag
 * the team recorded for it. Setup 9 is what the notes carried forward (Apr 23),
 * and it is what the final model measures: 300 mm spacing, about 10 mm slot,
 * 355 mm main at −5°, flap at −15°.
 */

export interface Setup {
  n: number
  gap: number
  dist: number
  mainChord: number
  mainAoa: number
  secAoa: number
  df: number
  drag: number
}

const S = (n: number, gap: number, dist: number, mainChord: number, mainAoa: number, secAoa: number, df: number, drag: number): Setup => ({
  n,
  gap,
  dist,
  mainChord,
  mainAoa,
  secAoa,
  df,
  drag,
})

const TABLE: Setup[] = [
  S(1, 0, 200, 305, -5, -20, 160, 32),
  S(2, 10, 220, 305, -5, -20, 165, 30.4),
  S(3, 10, 240, 305, -5, -20, 145, 26.5),
  S(4, 20, 220, 330, -5, -15, 172, 34),
  S(5, 10, 240, 355, -5, -15, 138, 24),
  S(6, 10, 220, 355, -5, -15, 116, 17),
  S(7, 10, 280, 355, -5, -15, 143, 26),
  S(8, 10, 300, 355, -8, -15, 146, 28),
  S(9, 10, 300, 355, -5, -15, 144, 27),
  S(10, 20, 300, 355, -5, -15, 150, 28),
]

/** Shown in this order; the study locks on the last one, setup 9. */
export const SETUPS: Setup[] = [1, 2, 3, 4, 5, 6, 7, 8, 10, 9].map((n) => TABLE[n - 1])

/* ---------------- the final model's own layout (the baseline) ---------------- */

/** The flap's leading edge in the final model (it swings about this point). */
export const FLAP_LE: P2 = SECONDARY.reduce((b, p) => (p[0] > b[0] ? p : b), SECONDARY[0])
const MAIN_LE: P2 = PRIMARY.reduce((b, p) => (p[0] > b[0] ? p : b), PRIMARY[0])
const MAIN_TE: P2 = PRIMARY.reduce((b, p) => (p[0] < b[0] ? p : b), PRIMARY[0])
const MAIN_CHORD = Math.hypot(MAIN_LE[0] - MAIN_TE[0], MAIN_LE[1] - MAIN_TE[1]) * 1000 // ≈ 354 mm
const BASE_MAIN_AOA = 5
const BASE_SEC_AOA = 15
const DEG = Math.PI / 180

/** A pose for the two elements: how to move the model's main element and flap. */
export interface Pose {
  scale: number // main chord relative to the model's
  mainRot: number // extra main rotation about its leading edge (rad, + raises the trailing edge)
  flapRot: number // extra flap rotation about its leading edge
  flapLE: P2 // where the flap's leading edge goes
}

export const IDENTITY: Pose = { scale: 1, mainRot: 0, flapRot: 0, flapLE: FLAP_LE }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Rotate and scale a point about an origin, in the (z, y) plane, like a rotation about +x. */
function about(p: P2, o: P2, rot: number, scale: number): P2 {
  const dz = (p[0] - o[0]) * scale
  const dy = (p[1] - o[1]) * scale
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  return [o[0] + dy * s + dz * c, o[1] + dy * c - dz * s]
}

/** Lowest point of the flap's surface at chord station z (flap positioned with its leading edge at the origin). */
function flapUnderside(rot: number, z: number) {
  let best = Infinity
  const pts = SECONDARY.map((p) => about(p, FLAP_LE, rot, 1)).map(([pz, py]): P2 => [pz - FLAP_LE[0], py - FLAP_LE[1]])
  for (let i = 0; i < pts.length; i++) {
    const [za, ya] = pts[i]
    const [zb, yb] = pts[(i + 1) % pts.length]
    if ((za - z) * (zb - z) > 0 || za === zb) continue
    best = Math.min(best, ya + ((yb - ya) * (z - za)) / (zb - za))
  }
  return best === Infinity ? 0 : best
}

/** Pose for a blend of two setups (a → b by t). */
export function poseFor(a: Setup, b: Setup, t: number): Pose {
  const chord = lerp(a.mainChord, b.mainChord, t)
  const gap = lerp(a.gap, b.gap, t) / 1000
  const dist = lerp(a.dist, b.dist, t) / 1000
  const mainRot = (lerp(-a.mainAoa, -b.mainAoa, t) - BASE_MAIN_AOA) * DEG
  const flapRot = (lerp(-a.secAoa, -b.secAoa, t) - BASE_SEC_AOA) * DEG
  const scale = chord / MAIN_CHORD
  const te = about(MAIN_TE, MAIN_LE, mainRot, scale)
  const z = MAIN_LE[0] - dist
  const y = te[1] + gap - flapUnderside(flapRot, te[0] - z)
  return { scale, mainRot, flapRot, flapLE: [z, y] }
}

/** Blend a pose toward the model's own layout (w = 1 keeps the pose). */
export function mixPose(p: Pose, w: number): Pose {
  return {
    scale: lerp(1, p.scale, w),
    mainRot: p.mainRot * w,
    flapRot: p.flapRot * w,
    flapLE: [lerp(FLAP_LE[0], p.flapLE[0], w), lerp(FLAP_LE[1], p.flapLE[1], w)],
  }
}

/** Move a main-element ring point for a pose. */
export const poseMain = (p: P2, pose: Pose): P2 => about(p, MAIN_LE, pose.mainRot, pose.scale)

/** Move a flap point (in the model's frame) for a pose. */
export function poseFlap(p: P2, pose: Pose): P2 {
  const [z, y] = about(p, FLAP_LE, pose.flapRot, 1)
  return [z - FLAP_LE[0] + pose.flapLE[0], y - FLAP_LE[1] + pose.flapLE[1]]
}
