import { Suspense, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Html, Lightformer, useTexture } from '@react-three/drei'
import { useWingParts, type Category } from '../three/WingModel'
import { buildSteps } from '../content'
import { keys, thumb, timeline, type Key, type V3 } from './timeline'

// front tires, placed where the team's CFD domain put them
const TIRE = { x: 0.6, y: 0.2, z: -0.72, r: 0.2, w: 0.19 }

const COLORS: Record<Category, string> = {
  primary: '#ff6a2b',
  secondary: '#2cc56f',
  tertiary: '#2b4be0',
  center: '#f08a9a',
  rib: '#c9ced3',
  wall: '#24272a',
  dowel: '#9aa1a8',
}

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp3 = (a: V3, b: V3, t: number, out: THREE.Vector3) =>
  out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)

/** keyframe pair and eased blend for the current scroll position */
function sample(u: number): { a: Key; b: Key; t: number; k: number } {
  const n = keys.length - 1
  const c = THREE.MathUtils.clamp(u, 0, n)
  const k = Math.min(Math.floor(c), n - 1)
  // hold each keyframe while it is being read, move between them
  return { a: keys[k], b: keys[k + 1], t: smooth(0.28, 0.82, c - k), k }
}
const num = (s: ReturnType<typeof sample>, f: (k: Key) => number) => f(s.a) + (f(s.b) - f(s.a)) * s.t

/* ---------------- camera ---------------- */
// the canvas sits under the story, so read the pointer from the window
const mouse = { x: 0, y: 0 }
if (typeof window !== 'undefined')
  window.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1
    mouse.y = -((e.clientY / window.innerHeight) * 2 - 1)
  })
function Rig() {
  const { camera, size } = useThree()
  const pos = useMemo(() => new THREE.Vector3(...keys[0].cam), [])
  const look = useMemo(() => new THREE.Vector3(...keys[0].look), [])
  const tp = useMemo(() => new THREE.Vector3(), [])
  const tl = useMemo(() => new THREE.Vector3(), [])
  const pointer = useRef({ x: 0, y: 0 })
  const orbit = useRef(0)
  useFrame((_, dt) => {
    const s = sample(timeline.u)
    lerp3(s.a.cam, s.b.cam, s.t, tp)
    lerp3(s.a.look, s.b.look, s.t, tl)
    // a little parallax from the pointer, and a slow drift in the finale
    pointer.current.x = THREE.MathUtils.damp(pointer.current.x, mouse.x, 2, dt)
    pointer.current.y = THREE.MathUtils.damp(pointer.current.y, mouse.y, 2, dt)
    tp.x += pointer.current.x * 0.12
    tp.y += pointer.current.y * 0.06
    // finale: keep the key's radius and swing slowly around the wing
    const fin = smooth(keys.length - 2, keys.length - 1, timeline.u)
    orbit.current += dt * 0.14 * fin
    if (orbit.current > 0) {
      const r = Math.hypot(tp.x, tp.z)
      const base = Math.atan2(tp.x, tp.z)
      tp.x = Math.sin(base + orbit.current) * r
      tp.z = Math.cos(base + orbit.current) * r
      if (fin < 0.01) orbit.current = THREE.MathUtils.damp(orbit.current, 0, 2, dt)
    }
    pos.x = THREE.MathUtils.damp(pos.x, tp.x, 3, dt)
    pos.y = THREE.MathUtils.damp(pos.y, tp.y, 3, dt)
    pos.z = THREE.MathUtils.damp(pos.z, tp.z, 3, dt)
    look.x = THREE.MathUtils.damp(look.x, tl.x, 3, dt)
    look.y = THREE.MathUtils.damp(look.y, tl.y, 3, dt)
    look.z = THREE.MathUtils.damp(look.z, tl.z, 3, dt)
    camera.position.copy(pos)
    camera.lookAt(look)
    // the story cards sit on the left: frame the subject right of centre on wide screens
    const cam = camera as THREE.PerspectiveCamera
    if (size.width > 900) cam.setViewOffset(size.width, size.height, -size.width * 0.13, 0, size.width, size.height)
    else if (cam.view) cam.clearViewOffset()
  })
  return null
}

/* ---------------- the wing, rebuilding itself ---------------- */
function Wing() {
  const parts = useWingParts()
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const appear = useRef(parts.map(() => 1))
  const ex = useRef(0)
  const materials = useMemo(
    () =>
      parts.map(
        (p) =>
          new THREE.MeshStandardMaterial({
            color: COLORS[p.category],
            roughness: 0.38,
            metalness: p.category === 'rib' || p.category === 'dowel' ? 0.85 : 0,
            transparent: true,
          }),
      ),
    [parts],
  )
  useFrame((_, dt) => {
    const s = sample(timeline.u)
    ex.current = THREE.MathUtils.damp(ex.current, num(s, (k) => k.explode), 4, dt)
    const wire = num(s, (k) => k.wire)
    parts.forEach((p, i) => {
      const m = refs.current[i]
      if (!m) return
      const target = (s.a.show.includes(p.category) ? 1 - s.t : 0) + (s.b.show.includes(p.category) ? s.t : 0)
      // stagger arrivals by row so parts fly in one after another
      appear.current[i] = THREE.MathUtils.damp(appear.current[i], target, 3 + p.delay * 4, dt)
      const a = appear.current[i]
      const local = smooth(p.delay * 0.5, 0.75 + p.delay * 0.25, ex.current)
      m.position.copy(p.offset).multiplyScalar(local + (1 - a) * 2.2)
      m.position.y += (1 - a) * 0.35
      m.visible = a > 0.01
      const mat = materials[i]
      mat.opacity = a
      mat.wireframe = wire > 0.5
      mat.depthWrite = a > 0.95
    })
  })
  return (
    <group>
      {parts.map((p, i) => (
        <mesh key={p.name} ref={(m) => { refs.current[i] = m }} geometry={p.geometry} material={materials[i]} />
      ))}
    </group>
  )
}

/* ---------------- tires (only when the study had them) ---------------- */
function Tires() {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1d1f22', roughness: 0.9, transparent: true }), [])
  const hit = useMemo(() => new THREE.Color('#ff5b1a'), [])
  const base = useMemo(() => new THREE.Color('#1d1f22'), [])
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const s = sample(timeline.u)
    const tire = num(s, (k) => k.tire)
    const struck = num(s, (k) => k.hit ?? 0)
    mat.opacity = THREE.MathUtils.damp(mat.opacity, tire, 4, dt)
    mat.color.copy(base).lerp(hit, struck * 0.55)
    mat.emissive.copy(hit).multiplyScalar(struck * 0.25)
    if (g.current) g.current.visible = mat.opacity > 0.01
  })
  return (
    <group ref={g}>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * TIRE.x, TIRE.y, TIRE.z]} rotation={[0, 0, Math.PI / 2]} material={mat}>
          <cylinderGeometry args={[TIRE.r, TIRE.r, TIRE.w, 48]} />
        </mesh>
      ))}
    </group>
  )
}

/* ---------------- CFD plates hanging in the flow ---------------- */
function CfdPlates() {
  const stages = useMemo(() => keys.map((k, i) => ({ k, i })).filter((x) => x.k.cfd), [])
  const textures = useTexture(stages.map((s) => s.k.cfd!))
  const plates = useMemo(
    () =>
      stages.map(({ k, i }, j) => {
        const cam = new THREE.Vector3(...k.cam)
        const look = new THREE.Vector3(...k.look)
        const fwd = look.clone().sub(cam).normalize()
        const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize()
        const dist = cam.distanceTo(look)
        const pos = look.clone().addScaledVector(right, dist * 0.2).addScaledVector(fwd, dist * 0.15).add(new THREE.Vector3(0, dist * 0.05, 0))
        const tex = textures[j]
        tex.colorSpace = THREE.SRGBColorSpace
        const img = tex.image as HTMLImageElement
        // fit inside a box on the right third of the frame
        const ar = img.width / img.height
        const h = Math.min(dist * 0.36 / ar, dist * 0.34)
        const w = h * ar
        return { i, pos, cam, w, h, tex }
      }),
    [stages, textures],
  )
  const refs = useRef<(THREE.Mesh | null)[]>([])
  useFrame((_, dt) => {
    plates.forEach((p, j) => {
      const m = refs.current[j]
      if (!m) return
      const near = 1 - smooth(0.35, 0.7, Math.abs(timeline.u - p.i))
      const mat = m.material as THREE.MeshBasicMaterial
      mat.opacity = THREE.MathUtils.damp(mat.opacity, near, 5, dt)
      m.visible = mat.opacity > 0.01
      m.lookAt(p.cam)
      // slide in from the right as it arrives
      m.position.copy(p.pos)
      m.position.y += (1 - mat.opacity) * -0.08
    })
  })
  return (
    <group>
      {plates.map((p, j) => (
        <mesh key={p.i} ref={(m) => { refs.current[j] = m }} position={p.pos}>
          <planeGeometry args={[p.w, p.h]} />
          <meshBasicMaterial map={p.tex} transparent opacity={0} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}

/* ---------------- build photos orbiting the exploded wing ---------------- */
const photos = buildSteps.flatMap((b, si) => b.photos.map((p) => ({ src: thumb(p.src), step: si })))
const R = 1.6
function PhotoRing() {
  const textures = useTexture(photos.map((p) => p.src))
  const g = useRef<THREE.Group>(null)
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const rot = useRef(0)
  const items = useMemo(
    () =>
      photos.map((p, i) => {
        const tex = textures[i]
        tex.colorSpace = THREE.SRGBColorSpace
        const img = tex.image as HTMLImageElement
        const h = 0.36
        const w = (h * img.width) / img.height
        const ang = (i / photos.length) * Math.PI * 2
        return { ...p, tex, w, h, ang }
      }),
    [textures],
  )
  // the angle that brings a step's middle photo to the front
  const stepAngle = useMemo(
    () =>
      buildSteps.map((_, si) => {
        const idx = items.map((it, i) => (it.step === si ? i : -1)).filter((i) => i >= 0)
        return items[idx[Math.floor(idx.length / 2)]].ang
      }),
    [items],
  )
  useFrame((state, dt) => {
    const s = sample(timeline.u)
    const vis = num(s, (k) => (k.ring >= 0 ? 1 : 0))
    const step = s.t < 0.5 ? s.a.ring : s.b.ring
    const focus = Math.max(0, step)
    // rotate so the focused step faces the camera (+Z); unwind the shortest way
    let target = -stepAngle[focus] + 0.5
    while (target - rot.current > Math.PI) target -= Math.PI * 2
    while (target - rot.current < -Math.PI) target += Math.PI * 2
    rot.current = THREE.MathUtils.damp(rot.current, target, 3, dt)
    if (g.current) {
      g.current.rotation.y = rot.current + Math.sin(state.clock.elapsedTime * 0.3) * 0.02
      g.current.visible = vis > 0.01
      g.current.scale.setScalar(0.6 + vis * 0.4)
    }
    items.forEach((it, i) => {
      const m = refs.current[i]
      if (!m) return
      const mat = m.material as THREE.MeshBasicMaterial
      const isStep = it.step === focus ? 1 : 0.28
      mat.opacity = THREE.MathUtils.damp(mat.opacity, vis * isStep, 5, dt)
    })
  })
  return (
    <group ref={g} position={[0, 0.3, 0]}>
      {items.map((it, i) => (
        <mesh
          key={it.src}
          ref={(m) => { refs.current[i] = m }}
          position={[Math.sin(it.ang) * R, (i % 2) * 0.12 - 0.06, Math.cos(it.ang) * R]}
          rotation={[0, it.ang, 0]}
        >
          <planeGeometry args={[it.w, it.h]} />
          <meshBasicMaterial map={it.tex} transparent opacity={0} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}

function Floor() {
  return (
    <gridHelper args={[12, 48, '#2a2e33', '#16191c']} position={[0, -0.001, 0]} />
  )
}

export default function WakeScene() {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: keys[0].cam, fov: 34, near: 0.05, far: 40 }} gl={{ antialias: true }}>
      <color attach="background" args={['#0a0c0e']} />
      <fog attach="fog" args={['#0a0c0e', 4.5, 11]} />
      <Environment resolution={256}>
        <Lightformer intensity={2.2} position={[0, 5, -4]} scale={[10, 4, 1]} />
        <Lightformer intensity={1.4} position={[-5, 1.5, 2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer intensity={1.4} position={[5, 1.5, 2]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer intensity={1.2} position={[0, 4, 5]} scale={[10, 3, 1]} />
      </Environment>
      <ambientLight intensity={0.25} />
      <directionalLight position={[2, 4, 3]} intensity={1.1} />
      <Rig />
      <Floor />
      <Suspense fallback={<Html center className="wing-loading wk-loading">Loading the wing…</Html>}>
        <Wing />
        <Tires />
        <Suspense fallback={null}>
          <CfdPlates />
          <PhotoRing />
        </Suspense>
      </Suspense>
    </Canvas>
  )
}
