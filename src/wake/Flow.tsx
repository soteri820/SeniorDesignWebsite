import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { dip, foilRing, rainbow, RING } from './ConceptWing'
import { SECONDARY, SPAN, TERTIARY, type P2 } from './profiles'
import { airfoilAt, explore, num, poseAt, sample, timeline, view } from './timeline'
import { poseFlap, poseMain, type Pose } from './setups'

/*
 * Illustrative flow trails for the CFD stages: streamlines that run back along
 * −z, are routed over or under whatever elements exist at that stage, then
 * turned upward behind the wing by `flow.lift`. Dashes drift along each line at
 * the local speed and the colour is speed (blue slow, red fast). This is a
 * picture of the idea, not the team's solver output; the legend says so.
 *
 * rake 0: a dense 2D sheet just outside the tip, read against the end profile
 * (stages 01–02, which were 2D studies). rake 1: lines across the whole span.
 * Behind both, a fainter field of lines seeded over the whole inflow plane, so
 * the flow fills the space rather than sitting in a few sheets.
 */

const NZ = 300
const Z_IN = 1.0
const Z_OUT = -1.75
const LINES = 56
const SPANS = [-0.7, -0.5, -0.33, -0.12, 0.12, 0.33, 0.5, 0.7]
const HEIGHTS = [0.02, 0.05, 0.08, 0.13, 0.17, 0.22, 0.28]
const SHEET_X = 0.79

// the background field: a jittered grid of seeds over the whole inflow plane
const FIELD_COLS = 22
const FIELD_ROWS = 10
const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}
const FIELD = Array.from({ length: FIELD_COLS * FIELD_ROWS }, (_, k) => {
  const c = k % FIELD_COLS
  const r = Math.floor(k / FIELD_COLS)
  const x = -1.35 + (2.7 * (c + 0.15 + 0.7 * hash(k))) / FIELD_COLS
  const y = 0.015 + (0.75 * (r + 0.1 + 0.8 * hash(k + 991))) / FIELD_ROWS
  return { x, y, a: 0.32 + 0.25 * hash(k + 4219) }
})
const TOTAL = LINES + FIELD.length

// obstacle envelope of the element stack, binned along the chord
const BINS = 96
const ZB0 = -0.45
const ZB1 = 0.45
const bin = (z: number) => Math.floor(((z - ZB0) / (ZB1 - ZB0)) * BINS)

interface Envelope {
  lo: Float32Array
  hi: Float32Array
}
const envelope = (): Envelope => ({ lo: new Float32Array(BINS), hi: new Float32Array(BINS) })

function clear(e: Envelope) {
  e.lo.fill(Infinity)
  e.hi.fill(-Infinity)
}

/*
 * Round off an envelope with a parabolic dilation, so the lines meet a smooth
 * bump that tapers in front of the leading edge and behind the trailing edge
 * instead of a cliff they have to kink around.
 */
const BIN_W = (ZB1 - ZB0) / BINS
const ROUND = 9 // curvature of the taper (per metre², in y per z²)
const REACH = 12 // bins either side
function round(src: Envelope, out: Envelope) {
  for (let b = 0; b < BINS; b++) {
    let lo = Infinity
    let hi = -Infinity
    for (let k = Math.max(0, b - REACH); k <= Math.min(BINS - 1, b + REACH); k++) {
      if (src.lo[k] === Infinity) continue
      const d = ROUND * ((k - b) * BIN_W) ** 2
      if (src.lo[k] + d < lo) lo = src.lo[k] + d
      if (src.hi[k] - d > hi) hi = src.hi[k] - d
    }
    out.lo[b] = lo
    out.hi[b] = hi
  }
}

/** Add a closed profile's outline to an envelope (edges sampled finely so no bin is skipped). */
function addProfile(e: Envelope, pts: P2[]) {
  for (let i = 0; i < pts.length; i++) {
    const [za, ya] = pts[i]
    const [zb, yb] = pts[(i + 1) % pts.length]
    const steps = Math.max(1, Math.ceil(Math.hypot(zb - za, yb - ya) / 0.003))
    for (let k = 0; k <= steps; k++) {
      const f = k / steps
      const z = za + (zb - za) * f
      const y = ya + (yb - ya) * f
      const b = bin(z)
      if (b < 0 || b >= BINS) continue
      if (y < e.lo[b]) e.lo[b] = y
      if (y > e.hi[b]) e.hi[b] = y
    }
  }
}

function placeFlap(pose: Pose, out: P2[]) {
  SECONDARY.forEach((p, i) => (out[i] = poseFlap(p, pose)))
  return out
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const VERT = /* glsl */ `
attribute float phase;
attribute float alpha;
attribute vec3 color;
varying float vPhase;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vPhase = phase;
  vAlpha = alpha;
  vColor = color;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
varying float vPhase;
varying float vAlpha;
varying vec3 vColor;
void main() {
  float p = fract(vPhase * 5.0 - uTime * 0.55);
  float puff = smoothstep(0.0, 0.12, p) * (1.0 - smoothstep(0.35, 0.8, p));
  gl_FragColor = vec4(vColor, (0.18 + 0.82 * puff) * vAlpha * uOpacity);
  #include <colorspace_fragment>
}`

export default function Flow({ tire }: { tire: { x: number; y: number; z: number; r: number; w: number } }) {
  const { geometry, material } = useMemo(() => {
    const max = TOTAL * (NZ - 1) * 2
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, -0.4), 3)
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    return { geometry: g, material: m }
  }, [])

  const work = useMemo(
    () => ({
      outer: envelope(),
      centre: envelope(),
      outerR: envelope(),
      centreR: envelope(),
      ring: new Array<P2>(RING),
      flap: new Array<P2>(SECONDARY.length),
      ys: new Float32Array(NZ),
      tmp: new Float32Array(NZ),
      col: new THREE.Color(),
    }),
    [],
  )
  const lines = useRef<THREE.LineSegments>(null)
  const last = useRef('')
  const opacity = useRef(0)

  useFrame((_, dt) => {
    const s = sample(timeline.u)
    const on = explore.on || !view.streamlines ? 0 : num(s, (k) => k.flow.on)
    opacity.current = THREE.MathUtils.damp(opacity.current, on, 4, dt)
    material.uniforms.uOpacity.value = opacity.current
    material.uniforms.uTime.value += dt
    if (lines.current) lines.current.visible = opacity.current > 0.01
    if (opacity.current < 0.01) return

    // the scene the lines must flow around
    const lift = num(s, (k) => k.flow.lift)
    const arch = num(s, (k) => k.flow.arch)
    const rake = num(s, (k) => k.flow.rake)
    const m = num(s, (k) => k.concept.m)
    const hasSec = num(s, (k) => k.concept.sec) > 0.5
    const hasTer = num(s, (k) => k.concept.ter) > 0.5
    const tires = num(s, (k) => k.tire) > 0.5
    const foil = airfoilAt()
    const pose = poseAt(timeline.u)
    const key = [lift, arch, rake, m, foil.from, foil.e, pose.scale, pose.mainRot, pose.flapRot, pose.flapLE[0], pose.flapLE[1]].map((v) => v.toFixed(3)).join('|') + `${hasSec}${hasTer}${tires}`
    if (key === last.current) return
    last.current = key

    const { outer, centre, outerR, centreR, ys, tmp, col } = work
    const pri = foilRing(foil.from, foil.to, foil.e, work.ring)
    for (let i = 0; i < pri.length; i++) pri[i] = poseMain(pri[i], pose)
    const flap = placeFlap(pose, work.flap)
    clear(outer)
    clear(centre)
    addProfile(outer, pri)
    addProfile(centre, pri)
    if (hasSec) {
      addProfile(outer, flap)
      if (m < 0.5) addProfile(centre, flap)
    }
    if (hasTer) addProfile(outer, TERTIARY)
    round(outer, outerR)
    round(centre, centreR)
    const yLE = pri[RING >> 1][1]

    const pos = geometry.attributes.position as THREE.BufferAttribute
    const clr = geometry.attributes.color as THREE.BufferAttribute
    const pha = geometry.attributes.phase as THREE.BufferAttribute
    const alp = geometry.attributes.alpha as THREE.BufferAttribute
    let v = 0
    const zAt = (j: number) => Z_IN + ((Z_OUT - Z_IN) * j) / (NZ - 1)

    const blur = (radius: number) => {
      const n = 2 * radius + 1
      for (let j = 0; j < NZ; j++) {
        let sum = 0
        for (let k = -radius; k <= radius; k++) sum += ys[Math.min(NZ - 1, Math.max(0, j + k))]
        tmp[j] = sum / n
      }
      ys.set(tmp)
    }

    for (let i = 0; i < TOTAL; i++) {
      const field = i >= LINES
      let x0: number
      let y0: number
      let lineAlpha = 1
      if (field) {
        const f = FIELD[i - LINES]
        x0 = f.x
        y0 = f.y
        lineAlpha = f.a
      } else {
        // rake 0: a dense sheet of heights at one station; rake 1: a grid across the span
        x0 = THREE.MathUtils.lerp(SHEET_X, SPANS[i % SPANS.length], rake)
        y0 = THREE.MathUtils.lerp(0.012 + (i * 0.36) / LINES, HEIGHTS[Math.floor(i / SPANS.length) % HEIGHTS.length], rake)
      }
      // field lines past the tip pass the wing by; the sheet reads against the end profile
      const routed = !field || Math.abs(x0) < SPAN.tip + 0.01
      const inCentre = Math.abs(x0) < SPAN.inner
      const env = inCentre ? centreR : outerR
      const raw = inCentre ? centre : outer
      const yoff = inCentre ? m * dip(x0) : 0
      const below = y0 < yLE + yoff

      // route around the stack: clamp to the rounded envelope, blur, repeat
      const clamp = (y: number, j: number) => {
        if (!routed) return y
        const b = bin(zAt(j))
        if (b < 0 || b >= BINS || env.lo[b] === Infinity) return y
        return below ? Math.min(y, env.lo[b] + yoff - 0.01) : Math.max(y, env.hi[b] + yoff + 0.01)
      }
      for (let j = 0; j < NZ; j++) ys[j] = clamp(y0, j)
      if (routed) {
        for (let pass = 0; pass < 5; pass++) {
          for (let r = 0; r < 3; r++) blur(4)
          for (let j = 0; j < NZ; j++) ys[j] = Math.max(0.006, clamp(ys[j], j))
        }
        // a last light pass takes the corners off what the clamp left
        blur(2)
        blur(2)
      }

      // build the segments, with the wake turned up behind the wing
      const near = y0 < 0.12 ? 1 : Math.exp(-(((y0 - 0.12) / 0.2) ** 2))
      const out = Math.max(0, Math.abs(x0) - SPAN.tip)
      const nearX = field ? Math.exp(-((out / 0.18) ** 2)) : 1
      let phase = ((i * 0.618034) % 1) * 0.2 // stagger the puffs from line to line
      let prev: [number, number, number, number] | null = null // x, y, z, speed
      let length = 0
      for (let j = 0; j < NZ; j++) {
        const z = zAt(j)
        const spread = Math.abs(x0) > SPAN.inner ? arch * 0.09 * smooth(-0.3, -1.3, z) : 0
        const x = x0 + Math.sign(x0) * spread
        const y = ys[j] + lift * 1.3 * near * nearX * smooth(-0.15, -0.6, z)
        // speed: crowded under the wing is fast, over it slower, free stream in between
        const b = bin(z)
        let speed = 1
        if (routed && b >= 0 && b < BINS && raw.lo[b] !== Infinity) {
          speed += below ? 1.0 * Math.exp(-Math.abs(raw.lo[b] + yoff - y) / 0.04) : -0.45 * Math.exp(-Math.abs(y - raw.hi[b] - yoff) / 0.04)
        }
        // the tire stops the line
        if (tires && Math.abs(Math.abs(x) - tire.x) < tire.w / 2 && (y - tire.y) ** 2 + (z - tire.z) ** 2 < tire.r ** 2) break
        if (prev) {
          const ds = Math.hypot(x - prev[0], y - prev[1], z - prev[2])
          const next = phase + ds / speed
          const ends = (l: number, jj: number) => lineAlpha * Math.min(1, l / 0.25) * Math.min(1, (NZ - 1 - jj) / 35)
          const put = (px: number, py: number, pz: number, sp: number, ph: number, a: number) => {
            pos.setXYZ(v, px, py, pz)
            rainbow((sp - 0.55) / 1.25, col)
            clr.setXYZ(v, col.r, col.g, col.b)
            pha.setX(v, ph)
            alp.setX(v, a)
            v++
          }
          put(prev[0], prev[1], prev[2], prev[3], phase, ends(length, j - 1))
          put(x, y, z, speed, next, ends(length + ds, j))
          phase = next
          length += ds
        }
        prev = [x, y, z, speed]
      }
    }
    geometry.setDrawRange(0, v)
    pos.needsUpdate = clr.needsUpdate = pha.needsUpdate = alp.needsUpdate = true
  })

  return <lineSegments ref={lines} geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
}
