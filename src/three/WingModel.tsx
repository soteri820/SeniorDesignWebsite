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
}

// SolidWorks axes: X = chord (leading edge at +X), Y = span, Z = up.
// Three axes:      X = span, Y = up, Z = chord (leading edge toward +Z, the viewer).
const PERM = new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1)

const ROW_OFFSET: Record<Row, [number, number]> = {
  // [up, chord] in metres when fully exploded
  primary: [0.0, 0.1],
  secondary: [0.09, 0.0],
  tertiary: [0.18, -0.1],
  center: [0.27, 0.04],
  wall: [0.06, 0],
  dowel: [0.09, 0],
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
    return raw.map((r) => {
      r.geometry.translate(-mid.x, -mid.y, -mid.z)
      r.geometry.computeBoundingBox()
      const centre = r.geometry.boundingBox!.getCenter(new THREE.Vector3())
      const row = rowOf(r.name, r.category)
      const side = Math.sign(centre.x) || 1
      const [up, chord] = ROW_OFFSET[row]
      let span = centre.x * 0.3
      if (row === 'wall') span += side * 0.12
      if (row === 'dowel') span += side * 0.32
      const delay = ROW_DELAY[row] + Math.min(Math.abs(centre.x), 0.8) * 0.08
      return { ...r, row, centre, offset: new THREE.Vector3(span, up, chord), delay }
    })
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
