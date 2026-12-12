import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { AIRFOILS, DIP_X, DIP_Y, SECONDARY, SPAN, TERTIARY, type P2 } from './profiles'
import { AIRFOIL_KEY, airfoilAt, explore, num, poseAt, sample, SETUP_KEY, setupAt, timeline, type Concept } from './timeline'
import { FLAP_LE, poseMain, type Pose } from './setups'
import { useWingParts } from '../three/WingModel'

/*
 * The wing as it stood during the design stages: each element is one body, a
 * straight extrusion of its 2D profile (optionally dropped into the M). The
 * endplates and divider plates are the final model's own wall meshes, so the
 * plate outline (with its curled tail) is the same on every stage. Nothing
 * else here is the finished, printed shell.
 *
 * During the CFD and FEA stages the bodies are tinted (the walls too, for FEA) with an illustrative
 * result field (see `pressure` and `displacement`): CFD is a textbook shape,
 * FEA follows the team's displacement plot; neither is solver output, and the
 * page says so.
 */

const DIP_MAX = -DIP_Y[0]

// M-centre drop at a span station (0 outside the centre)
export function dip(x: number) {
  const a = Math.abs(x)
  if (a >= DIP_X[DIP_X.length - 1]) return 0
  let i = 0
  while (i < DIP_X.length - 2 && a > DIP_X[i + 1]) i++
  const t = (a - DIP_X[i]) / (DIP_X[i + 1] - DIP_X[i])
  return DIP_Y[i] + (DIP_Y[i + 1] - DIP_Y[i]) * t
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/* ---------------- illustrative result fields ---------------- */

/** Solver-style rainbow: 0 blue → cyan → green → yellow → 1 red. */
export function rainbow(v: number, out: THREE.Color) {
  return out.setHSL((1 - Math.min(1, Math.max(0, v))) * 0.66, 0.9, 0.5, THREE.SRGBColorSpace)
}

/**
 * Pressure coefficient shape on an inverted element: strong suction just behind
 * the leading edge on the ground-facing side, recovering toward the trailing
 * edge; stagnation at the leading edge on the other side. Weakened near the tip
 * (less so once there are endplates) and strengthened in the M's ground effect.
 */
function pressure(t: number, side: number, x: number, gain: number, plate: number, m: number) {
  let cp = side > 0 ? -(1.3 * Math.exp(-(((t - 0.05) / 0.1) ** 2)) + 0.9 * (1 - t)) : 0.6 * Math.exp(-t / 0.04) + 0.4 * (1 - t * 0.6)
  cp *= gain
  cp *= 1 - 0.55 * (1 - 0.65 * plate) * smooth(0.5, SPAN.tip, Math.abs(x))
  cp *= 1 + 0.3 * m * (-dip(x) / DIP_MAX)
  return (cp + 2.2) / 3.2 // −2.2…1 → 0…1
}

/**
 * Resultant displacement, shaped after the team's SolidWorks URES plot of the
 * half wing: 0 at the inner (divider) walls where it is fixed, growing like a
 * cantilever out to the endplate, the rear elements moving most. The M-centre
 * between the two fixed walls barely moves. 1 = the plot's 3.3 mm peak.
 */
function displacement(t: number, x: number, gain: number) {
  const a = Math.abs(x)
  const w0 = SPAN.innerWall.x
  const w1 = SPAN.sideWall.x
  if (a <= w0) return 0.06 * (1 - Math.abs(2 * (a / w0) - 1)) // centre: a slight sag between the walls
  const xi = Math.min(1, (a - w0) / (w1 - w0))
  const cant = (xi * xi * (3 - xi)) / 2 // cantilever deflection, 0 → 1
  const rear = (1 - gain) / 0.3 // element gains 1 / 0.85 / 0.7 → main 0, flap 0.5, tertiary 1
  return cant * (0.68 + 0.22 * rear + 0.1 * t)
}

/**
 * Displacement on the walls, after the same URES plot: the divider plates are
 * the fixed support (0), the endplate is the far, free end and moves most,
 * from about 2.5 mm at its foot to the 3.3 mm peak at its top corner.
 * h: height up the plate 0…1, r: chord position 0 front … 1 rear.
 */
function wallDisplacement(kind: 'end' | 'div', h: number, r: number) {
  return kind === 'div' ? 0.02 * h : 0.74 + 0.2 * h + 0.06 * r
}

interface Wall {
  geometry: THREE.BufferGeometry
  kind: 'end' | 'div'
  colors: THREE.BufferAttribute
  field: Float32Array // displacement at each vertex, 0…1
}

function wall(src: THREE.BufferGeometry, kind: 'end' | 'div'): Wall {
  const geometry = src.clone()
  const p = geometry.attributes.position as THREE.BufferAttribute
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const field = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const h = (p.getY(i) - min.y) / (max.y - min.y || 1)
    const r = (max.z - p.getZ(i)) / (max.z - min.z || 1) // the leading edge points to +z
    field[i] = wallDisplacement(kind, h, r)
  }
  const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
  geometry.setAttribute('color', colors)
  return { geometry, kind, colors, field }
}

const wallBase = new THREE.Color()
function paintWall(w: Wall, fea: number) {
  for (let i = 0; i < w.colors.count; i++) {
    tmp.copy(wallBase)
    if (fea > 0.001) tmp.lerp(rainbow(w.field[i], field), fea)
    w.colors.setXYZ(i, tmp.r, tmp.g, tmp.b)
  }
  w.colors.needsUpdate = true
}

/* ---------------- geometry ---------------- */

interface Body {
  geometry: THREE.BufferGeometry
  n: number // vertices per profile ring; vertex i belongs to profile point i % n
  xs: Float32Array // span station of each vertex
  t: Float32Array // chord fraction of each profile point (0 leading edge, 1 trailing edge)
  side: Float32Array // +1 suction (ground) side, −1 pressure side
  gain: number // relative loading of this element
  base: THREE.Color
  colors: THREE.BufferAttribute
}

/** Chord fraction and side of each point of a closed (z, y) profile; the leading edge points to +z. */
function classify(profile: P2[]) {
  const n = profile.length
  let le = 0
  let te = 0
  profile.forEach(([z], i) => {
    if (z > profile[le][0]) le = i
    if (z < profile[te][0]) te = i
  })
  const zl = profile[le][0]
  const zt = profile[te][0]
  const t = new Float32Array(n)
  const arc = new Float32Array(n) // 0 on the arc le→te going forward, 1 on the other
  let i = le
  let onB = 0
  for (let k = 0; k < n; k++) {
    if (i === te) onB = 1
    arc[i] = onB
    t[i] = (zl - profile[i][0]) / (zl - zt)
    i = (i + 1) % n
  }
  const meanY = (b: number) => {
    let s = 0
    let c = 0
    profile.forEach(([, y], j) => {
      if (arc[j] === b) {
        s += y
        c++
      }
    })
    return s / Math.max(1, c)
  }
  const suctionArc = meanY(0) < meanY(1) ? 0 : 1 // inverted: the suction side is the lower one
  const side = new Float32Array(n)
  for (let j = 0; j < n; j++) side[j] = arc[j] === suctionArc ? 1 : -1
  return { t, side }
}

/** Ring layout and cap triangles for a profile, as indices into its points. */
function capTriangles(profile: P2[]) {
  const contour = profile.map(([z, y]) => new THREE.Vector2(z, y))
  return THREE.ShapeUtils.triangulateShape(contour, [])
}

/** Extrude a closed (z, y) ring along the span from x0 to x1, with end caps sharing the ring's ordering. */
function build(profile: P2[], caps: number[][], x0: number, x1: number, stations: number, base: string, gain: number, cls: { t: Float32Array; side: Float32Array }): Body {
  const n = profile.length
  const pos: number[] = []
  const idx: number[] = []
  for (let s = 0; s <= stations; s++) {
    const x = x0 + ((x1 - x0) * s) / stations
    for (const [z, y] of profile) pos.push(x, y, z)
  }
  for (let s = 0; s < stations; s++) {
    for (let i = 0; i < n; i++) {
      const a = s * n + i
      const b = s * n + ((i + 1) % n)
      idx.push(a, b, a + n, b, b + n, a + n)
    }
  }
  // flat caps at both ends (own vertices, so the edge stays crisp)
  for (const x of [x0, x1]) {
    const start = pos.length / 3
    for (const [z, y] of profile) pos.push(x, y, z)
    for (const [a, b, c] of caps) idx.push(start + a, start + b, start + c)
  }
  const g = new THREE.BufferGeometry()
  const arr = new Float32Array(pos)
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  const colors = new THREE.BufferAttribute(new Float32Array(arr.length), 3)
  g.setAttribute('color', colors)
  g.setIndex(idx)
  g.computeVertexNormals()
  const count = arr.length / 3
  const xs = new Float32Array(count)
  for (let i = 0; i < count; i++) xs[i] = arr[i * 3]
  return { geometry: g, n, xs, t: cls.t, side: cls.side, gain, base: new THREE.Color(base), colors }
}

function extrude(profile: P2[], x0: number, x1: number, stations: number, base: string, gain: number) {
  return build(profile, capTriangles(profile), x0, x1, stations, base, gain, classify(profile))
}

/*
 * The primary is rebuilt from the trade-study airfoils so it can morph between
 * them. Ring: upper surface from trailing edge to leading edge, then the lower
 * surface back to the trailing edge (2K − 1 points). In the inverted wing the
 * airfoil's upper surface faces the ground: it is the suction side.
 */
export const K = AIRFOILS[0].upper.length
export const RING = 2 * K - 1
const up = (k: number) => K - 1 - k
const lo = (k: number) => K - 1 + k

export function foilRing(from: number, to: number, e: number, out: P2[]) {
  const a = AIRFOILS[from]
  const b = AIRFOILS[to]
  const mix = (p: P2, q: P2): P2 => [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e]
  for (let k = 0; k < K; k++) out[up(k)] = mix(a.upper[k], b.upper[k])
  for (let k = 1; k < K; k++) out[lo(k)] = mix(a.lower[k], b.lower[k])
  return out
}

function primary(base: string) {
  const ring = foilRing(0, 0, 0, new Array<P2>(RING))
  const caps: number[][] = []
  for (let k = 0; k < K - 1; k++) {
    caps.push([up(k), up(k + 1), lo(k + 1)])
    if (k > 0) caps.push([up(k), lo(k + 1), lo(k)])
  }
  const t = new Float32Array(RING)
  const side = new Float32Array(RING)
  for (let k = 0; k < K; k++) {
    t[up(k)] = t[lo(k)] = k / (K - 1)
    side[up(k)] = 1
    if (k > 0) side[lo(k)] = -1
  }
  return build(ring, caps, -SPAN.tip, SPAN.tip, 140, base, 1, { t, side })
}

/** Place the primary's vertices for an airfoil blend and M amount. */
function shapePrimary(body: Body, ring: P2[], m: number, pose: Pose) {
  for (let i = 0; i < ring.length; i++) ring[i] = poseMain(ring[i], pose)
  const p = body.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const [z, y] = ring[i % body.n]
    p.setXYZ(i, body.xs[i], y + m * dip(body.xs[i]), z)
  }
  p.needsUpdate = true
  body.geometry.computeVertexNormals()
  body.geometry.computeBoundingSphere()
}

const tmp = new THREE.Color()
const field = new THREE.Color()

/** Blend each vertex from the body's own colour toward the CFD and FEA fields. */
function paint(body: Body, cfd: number, fea: number, plate: number, m: number) {
  const c = body.colors
  for (let i = 0; i < c.count; i++) {
    const j = i % body.n
    tmp.copy(body.base)
    if (cfd > 0.001) tmp.lerp(rainbow(pressure(body.t[j], body.side[j], body.xs[i], body.gain, plate, m), field), cfd)
    if (fea > 0.001) tmp.lerp(rainbow(displacement(body.t[j], body.xs[i], body.gain), field), fea)
    c.setXYZ(i, tmp.r, tmp.g, tmp.b)
  }
  c.needsUpdate = true
}

function material(color: string | null) {
  return new THREE.MeshStandardMaterial({
    color: color ?? '#ffffff',
    vertexColors: color === null,
    roughness: 0.42,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  })
}

// the flap swings about its own leading edge
export const LE = FLAP_LE

export default function ConceptWing({ colors }: { colors: { primary: string; secondary: string; tertiary: string; wall: string } }) {
  const parts = useWingParts()
  const geo = useMemo(() => {
    const { tip, inner } = SPAN
    const pri = primary(colors.primary)
    // secondary: two outer sections, plus a centre span that only exists before the M
    const secOuter = [extrude(SECONDARY, -tip, -inner, 24, colors.secondary, 0.85), extrude(SECONDARY, inner, tip, 24, colors.secondary, 0.85)]
    const secMid = extrude(SECONDARY, -inner, inner, 24, colors.secondary, 0.85)
    // shift the flap so its leading edge is the group's origin (it rotates about it)
    for (const e of [...secOuter, secMid]) e.geometry.translate(0, -LE[1], -LE[0])
    const ter = [extrude(TERTIARY, -tip, -inner, 24, colors.tertiary, 0.7), extrude(TERTIARY, inner, tip, 24, colors.tertiary, 0.7)]
    // the real walls from the final model: endplates (SideWalls) and dividers (InnerWalls)
    const walls = parts.filter((p) => p.category === 'wall')
    const plates = walls.filter((p) => /SideWalls/.test(p.name)).map((p) => wall(p.geometry, 'end'))
    const divs = walls.filter((p) => /InnerWalls/.test(p.name)).map((p) => wall(p.geometry, 'div'))
    return { pri, secOuter, secMid, ter, bodies: [pri, ...secOuter, secMid, ...ter], plates, divs }
  }, [colors, parts])

  const mats = useMemo(
    () => ({
      pri: material(null),
      sec: material(null),
      secMid: material(null),
      ter: material(null),
      plate: material(null),
      div: material(null),
    }),
    [],
  )

  const flap = useRef<THREE.Group>(null)
  const group = useRef<THREE.Group>(null)
  const ring = useRef(new Array<P2>(RING))
  const lastShape = useRef('')
  const lastPaint = useRef('')
  const vis = useRef<Concept & { cfd: number; fea: number }>({ pri: 0, sec: 0, ter: 0, plate: 0, div: 0, m: 0, cfd: 0, fea: 0 })
  const locks = useRef({ foil: false, flap: false })
  const flash = useRef({ pri: 0, sec: 0 })

  useFrame((_, dt) => {
    const s = sample(timeline.u)
    const v = vis.current
    const damp = (cur: number, target: number, l = 4) => THREE.MathUtils.damp(cur, target, l, dt)
    const target = (f: (c: Concept) => number) => (explore.on ? 0 : num(s, (k) => f(k.concept)))
    v.pri = damp(v.pri, target((c) => c.pri))
    v.sec = damp(v.sec, target((c) => c.sec))
    v.ter = damp(v.ter, target((c) => c.ter))
    v.plate = damp(v.plate, target((c) => c.plate))
    v.div = damp(v.div, target((c) => c.div))
    v.cfd = damp(v.cfd, explore.on ? 0 : num(s, (k) => k.cfd), 5)
    v.fea = damp(v.fea, explore.on ? 0 : num(s, (k) => k.fea), 5)
    // M amount: ignore keyframes where the concept wing isn't shown, so it doesn't unbend while fading out
    const am = s.a.concept.pri > 0
    const bm = s.b.concept.pri > 0
    const mTarget = am && bm ? num(s, (k) => k.concept.m) : am ? s.a.concept.m : bm ? s.b.concept.m : v.m
    v.m = THREE.MathUtils.damp(v.m, mTarget, 3, dt)

    // airfoil trade study: the primary morphs through the candidates, then locks on the E423
    const foil = airfoilAt()
    const pose = poseAt(timeline.u)
    const shapeKey = `${foil.from}|${foil.to}|${foil.e.toFixed(4)}|${v.m.toFixed(4)}|${pose.scale.toFixed(4)}|${pose.mainRot.toFixed(4)}`
    if (shapeKey !== lastShape.current && v.pri > 0.002) {
      shapePrimary(geo.pri, foilRing(foil.from, foil.to, foil.e, ring.current), v.m, pose)
      lastShape.current = shapeKey
    }

    // result colours (only while they change)
    const paintKey = `${v.cfd.toFixed(3)}|${v.fea.toFixed(3)}|${v.plate.toFixed(2)}|${v.m.toFixed(2)}|${colors.wall}`
    if (paintKey !== lastPaint.current) {
      for (const b of geo.bodies) paint(b, v.cfd, v.fea, v.plate, v.m)
      wallBase.set(colors.wall)
      for (const w of [...geo.plates, ...geo.divs]) paintWall(w, v.fea)
      lastPaint.current = paintKey
    }

    // two-element setups: place the flap where each setup put it
    if (flap.current) {
      flap.current.position.set(0, pose.flapLE[1], pose.flapLE[0])
      flap.current.rotation.x = pose.flapRot
    }

    // flash an element green when its study locks in
    const sw = setupAt()
    if (foil.locked && !locks.current.foil && timeline.u < AIRFOIL_KEY + 1) flash.current.pri = 1
    if (sw.locked && !locks.current.flap && timeline.u < SETUP_KEY + 1) flash.current.sec = 1
    locks.current.foil = foil.locked
    locks.current.flap = sw.locked
    flash.current.pri = Math.max(0, flash.current.pri - dt * 1.6)
    flash.current.sec = Math.max(0, flash.current.sec - dt * 1.6)

    const wire = num(s, (k) => k.wire) > 0.5
    const set = (m: THREE.MeshStandardMaterial, o: number) => {
      m.opacity = o
      m.depthWrite = o > 0.95
      m.wireframe = wire
    }
    set(mats.pri, v.pri)
    set(mats.sec, v.sec)
    set(mats.secMid, v.sec * (1 - v.m))
    set(mats.ter, v.ter)
    set(mats.plate, v.plate)
    set(mats.div, v.div)
    // a divider fading in still hides behind the elements it passes through
    mats.div.depthWrite = true
    mats.pri.emissive.set('#7dffb0').multiplyScalar(flash.current.pri * 0.9)
    mats.sec.emissive.set('#7dffb0').multiplyScalar(flash.current.sec * 0.9)
    mats.secMid.emissive.copy(mats.sec.emissive)

    if (group.current) group.current.visible = v.pri + v.sec + v.ter + v.plate + v.div > 0.01
  })

  return (
    <group ref={group}>
      <mesh geometry={geo.pri.geometry} material={mats.pri} />
      <group ref={flap} position={[0, LE[1], LE[0]]}>
        {geo.secOuter.map((e, i) => (
          <mesh key={i} geometry={e.geometry} material={mats.sec} />
        ))}
        <mesh geometry={geo.secMid.geometry} material={mats.secMid} />
      </group>
      {geo.ter.map((e, i) => (
        <mesh key={i} geometry={e.geometry} material={mats.ter} />
      ))}
      {geo.plates.map((w, i) => (
        <mesh key={i} geometry={w.geometry} material={mats.plate} />
      ))}
      {/* drawn after the elements so a fading divider never shows through them */}
      {geo.divs.map((w, i) => (
        <mesh key={i} geometry={w.geometry} material={mats.div} renderOrder={2} />
      ))}
    </group>
  )
}
