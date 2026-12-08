import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Edges, useGLTF } from '@react-three/drei'
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const MODEL_URL = '/models/wing.glb'
useGLTF.preload(MODEL_URL)

export type Category = 'primary' | 'secondary' | 'tertiary' | 'center' | 'rib' | 'wall' | 'dowel'
type Row = 'primary' | 'secondary' | 'tertiary' | 'center' | 'wall' | 'dowel'

export interface Part {
  name: string
  category: Category
  row: Row
  geometry: THREE.BufferGeometry
  centre: THREE.Vector3
  offset: THREE.Vector3
  delay: number
  section: number // printed elements: 0, 1, 2 from the centre outward; -1 otherwise
}

// SolidWorks axes: X = chord (leading edge at +X), Y = span, Z = up.
// Three axes:      X = span, Y = up, Z = chord (leading edge toward +Z, the viewer).
export const PERM = new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1)
/** Where useWingParts moved the assembly from: a raw CAD point p sits at PERM·p − WING_MID in the scene. */
export const WING_MID = new THREE.Vector3()

const ROW_OFFSET: Record<Row, [number, number]> = {
  // [up, chord] in metres when fully exploded
  primary: [0.0, 0.1],
  secondary: [0.09, 0.0],
  tertiary: [0.18, -0.1],
  center: [0.27, 0.04],
  wall: [0.06, 0],
  dowel: [0.09, 0],
}
/** Mirror a geometry across x = 0, keeping faces pointing outward. */
function mirrorX(src: THREE.BufferGeometry) {
  const g = src.clone()
  g.scale(-1, 1, 1)
  if (g.index) {
    const a = g.index.array
    for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]]
    g.index.needsUpdate = true
  } else {
    for (const attr of Object.values(g.attributes) as THREE.BufferAttribute[]) {
      const n = attr.itemSize
      const arr = attr.array
      for (let v = 0; v < attr.count; v += 3)
        for (let k = 0; k < n; k++) [arr[(v + 1) * n + k], arr[(v + 2) * n + k]] = [arr[(v + 2) * n + k], arr[(v + 1) * n + k]]
      attr.needsUpdate = true
    }
  }
  return g
}

/**
 * The CAD rods run a few millimetres past the endplates. Cut each one flush with the
 * outer face of the plate it passes through. The plates are bent, so the face is found
 * per rod: the outermost plate vertex around that rod's hole.
 */
function trimRodsToEndplates(raw: { name: string; category: Category; geometry: THREE.BufferGeometry }[]) {
  const plates = raw.filter((r) => r.category === 'wall').map((r) => r.geometry.getAttribute('position'))
  for (const r of raw) {
    if (r.category !== 'dowel') continue
    const pos = r.geometry.getAttribute('position')
    r.geometry.computeBoundingBox()
    const bb = r.geometry.boundingBox!
    const c = bb.getCenter(new THREE.Vector3())
    // only rods that run along the span (the long through-rods)
    if (bb.max.x - bb.min.x < 3 * (bb.max.z - bb.min.z)) continue
    const radius = Math.max(bb.max.y - bb.min.y, bb.max.z - bb.min.z) / 2 + 0.003
    for (const side of [-1, 1]) {
      const end = side > 0 ? bb.max.x : bb.min.x
      let face = -Infinity // outermost |x| of plate vertices around the hole near this end
      for (const p of plates)
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i)
          if (Math.sign(x) !== side || Math.abs(Math.abs(x) - Math.abs(end)) > 0.03) continue
          if (Math.hypot(p.getY(i) - c.y, p.getZ(i) - c.z) > radius) continue
          face = Math.max(face, Math.abs(x))
        }
      if (face === -Infinity || face >= Math.abs(end)) continue
      for (let i = 0; i < pos.count; i++) if (side * pos.getX(i) > face) pos.setX(i, side * face)
    }
    pos.needsUpdate = true
    r.geometry.computeBoundingBox()
  }
}

const ROW_DELAY: Record<Row, number> = { dowel: 0, wall: 0.12, center: 0.22, tertiary: 0.28, secondary: 0.34, primary: 0.4 }

function rowOf(name: string, category: Category): Row {
  if (category === 'dowel' || category === 'wall') return category
  if (/Center/.test(name)) return 'center'
  if (/Tertiary/.test(name)) return 'tertiary'
  if (/Secondary/.test(name)) return 'secondary'
  return 'primary'
}

export function useWingParts(): Part[] {
  const gltf = useGLTF(MODEL_URL)
  return useMemo(() => {
    const raw: { name: string; category: Category; geometry: THREE.BufferGeometry }[] = []
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const extras = (mesh.userData ?? {}) as { part?: string; category?: Category }
      let g = mesh.geometry.clone()
      g.applyMatrix4(PERM)
      g.deleteAttribute('normal')
      g = mergeVertices(g)
      g = toCreasedNormals(g, Math.PI / 5)
      raw.push({ name: extras.part ?? mesh.name, category: extras.category ?? 'rib', geometry: g })
    })
    const box = new THREE.Box3()
    raw.forEach((r) => {
      r.geometry.computeBoundingBox()
      box.union(r.geometry.boundingBox!)
    })
    const mid = box.getCenter(new THREE.Vector3())
    // sit the assembly on y = 0
    mid.y = box.min.y
    WING_MID.copy(mid)
    raw.forEach((r) => r.geometry.translate(-mid.x, -mid.y, -mid.z))
    trimRodsToEndplates(raw)
    // The export only has the outer-section ribs on one side (x < 0). The wing is
    // symmetric and was built with ribs on both sides, so mirror the missing ones.
    const ribs = raw.filter((r) => r.category === 'rib' && !/^Mirror/.test(r.name))
    for (const r of ribs) {
      r.geometry.computeBoundingBox()
      const c = r.geometry.boundingBox!.getCenter(new THREE.Vector3())
      if (c.x > -0.25) continue // centre ribs are already mirrored in the export
      raw.push({ name: `Mirror${r.name}`, category: 'rib', geometry: mirrorX(r.geometry) })
    }
    const parts = raw.map((r) => {
      r.geometry.computeBoundingBox()
      const centre = r.geometry.boundingBox!.getCenter(new THREE.Vector3())
      const row = rowOf(r.name, r.category)
      const side = Math.sign(centre.x) || 1
      let [up, chord] = ROW_OFFSET[row]
      let span = centre.x * 0.3
      if (row === 'wall') span += side * 0.12
      // the centre section's rods drop out below the wing; the outer ones slide out sideways
      if (row === 'dowel' && Math.abs(centre.x) < 0.25) [up, chord] = [-0.22, 0]
      else if (row === 'dowel') span += side * 0.32
      const delay = ROW_DELAY[row] + Math.min(Math.abs(centre.x), 0.8) * 0.08
      return { ...r, row, centre, offset: new THREE.Vector3(span, up, chord), delay, section: -1 }
    })
    // number the three printed sections of each element, from the centre outward
    for (const cat of ['primary', 'secondary', 'tertiary'] as const)
      for (const side of [-1, 1]) {
        const list = parts.filter((p) => p.category === cat && Math.sign(p.centre.x) === side)
        list.sort((a, b) => Math.abs(a.centre.x) - Math.abs(b.centre.x)).forEach((p, i) => (p.section = i))
      }
    return parts
  }, [gltf])
}

export interface WingStyle {
  colors: Record<Category, string>
  roughness?: number
  metalness?: Partial<Record<Category, number>>
  edges?: string | null
  edgeThreshold?: number
  flat?: boolean
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3)

export default function WingModel({
  explode,
  style,
  highlight,
  onHover,
}: {
  explode: number
  style: WingStyle
  highlight?: Category | null
  onHover?: (part: Part | null) => void
}) {
  const parts = useWingParts()
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const current = useRef(explode)

  const materials = useMemo(() => {
    const m = {} as Record<Category, THREE.Material>
    ;(Object.keys(style.colors) as Category[]).forEach((c) => {
      m[c] = style.flat
        ? new THREE.MeshBasicMaterial({ color: style.colors[c], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        : new THREE.MeshStandardMaterial({
            color: style.colors[c],
            roughness: style.roughness ?? 0.45,
            metalness: style.metalness?.[c] ?? 0,
            polygonOffset: !!style.edges,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          })
    })
    return m
  }, [style])

  const hiMaterial = useMemo(
    () =>
      style.flat
        ? new THREE.MeshBasicMaterial({ color: '#cfd8ff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        : new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.4 }),
    [style.flat],
  )

  useFrame((_, dt) => {
    current.current = THREE.MathUtils.damp(current.current, explode, 3.2, dt)
    const t = current.current
    parts.forEach((p, i) => {
      const mesh = refs.current[i]
      if (!mesh) return
      const local = ease(THREE.MathUtils.clamp((t - p.delay * 0.6) / (1 - 0.6 * 0.5), 0, 1))
      mesh.position.copy(p.offset).multiplyScalar(local)
    })
  })

  return (
    <group>
      {parts.map((p, i) => (
        <mesh
          key={p.name}
          ref={(m) => {
            refs.current[i] = m
          }}
          geometry={p.geometry}
          material={highlight && highlight === p.category ? hiMaterial : materials[p.category]}
          onPointerOver={(e) => {
            e.stopPropagation()
            onHover?.(p)
          }}
          onPointerOut={() => onHover?.(null)}
        >
          {style.edges && <Edges threshold={style.edgeThreshold ?? 28} color={style.edges} />}
        </mesh>
      ))}
    </group>
  )
}
