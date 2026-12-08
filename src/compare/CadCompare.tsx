import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { MODEL_URL } from '../three/WingModel'
import './compare.css'

/** One photo with the camera COLMAP solved for it. modelView maps raw CAD metres
 *  (SolidWorks axes, as stored in wing.glb) into OpenCV camera space. */
interface View {
  id: string
  src: string
  w: number
  h: number
  fx: number
  fy: number
  cx: number
  cy: number
  modelView: number[]
}

const NEAR = 0.05
const FAR = 200

/** Pin the R3F camera to the photo's intrinsics (pinhole, principal point off-centre). */
function PhotoCamera({ v }: { v: View }) {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    const { w, h, fx, fy, cx, cy } = v
    const p = new THREE.Matrix4().set(
      (2 * fx) / w, 0, 1 - (2 * cx) / w, 0,
      0, (2 * fy) / h, (2 * cy) / h - 1, 0,
      0, 0, -(FAR + NEAR) / (FAR - NEAR), (-2 * FAR * NEAR) / (FAR - NEAR),
      0, 0, -1, 0,
    )
    camera.position.set(0, 0, 0)
    camera.quaternion.identity()
    camera.updateMatrixWorld()
    camera.projectionMatrix.copy(p)
    camera.projectionMatrixInverse.copy(p).invert()
    // stop R3F from recomputing the projection on resize
    ;(camera as THREE.PerspectiveCamera).updateProjectionMatrix = () => {}
  }, [camera, v])
  return null
}

// OpenCV camera (x right, y down, z forward) -> three camera (y up, z back)
const CV_TO_GL = new THREE.Matrix4().makeScale(1, -1, -1)

function Cad({ v }: { v: View }) {
  const gltf = useGLTF(MODEL_URL)
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true)
    const mat = new THREE.MeshStandardMaterial({ color: '#8d97a8', roughness: 0.55, metalness: 0.1 })
    s.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry = m.geometry.clone()
        m.geometry.computeVertexNormals()
        m.material = mat
      }
    })
    return s
  }, [gltf])
  const ref = useRef<THREE.Group>(null)
  useLayoutEffect(() => {
    const g = ref.current!
    g.matrixAutoUpdate = false
    g.matrix.copy(CV_TO_GL).multiply(new THREE.Matrix4().fromArray(v.modelView))
    g.matrixWorldNeedsUpdate = true
  }, [v])
  return (
    <group ref={ref}>
      <primitive object={scene} />
    </group>
  )
}

export default function CadCompare() {
  const [views, setViews] = useState<View[]>([])
  const [idx, setIdx] = useState(0)
  const [split, setSplit] = useState(50)
  const [mode, setMode] = useState<'wipe' | 'overlay'>('wipe')
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch('/media/compare/views.json')
      .then((r) => r.json())
      .then((d: { views: View[] }) => setViews(d.views))
  }, [])

  const v = views[idx]
  const drag = (e: React.PointerEvent) => {
    if (e.buttons !== 1 && e.type !== 'pointerdown') return
    const r = stage.current!.getBoundingClientRect()
    setSplit(THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 100, 0, 100))
  }

  return (
    <main className="cc">
      <header className="cc-head">
        <h1>CAD vs. as built</h1>
        <p>
          The final SolidWorks assembly, drawn from each photo's solved camera position. Drag across the image to
          compare the CAD against the finished wing.
        </p>
      </header>

      {v && (
        <div
          ref={stage}
          className={`cc-stage cc-${mode}`}
          style={{ aspectRatio: `${v.w} / ${v.h}`, ['--split' as string]: `${split}%` }}
          onPointerDown={(e) => {
            ;(e.target as Element).setPointerCapture?.(e.pointerId)
            drag(e)
          }}
          onPointerMove={drag}
        >
          <img className="cc-photo" src={v.src} alt={`Finished wing, photo ${v.id}`} draggable={false} />
          <div className="cc-cad">
            <Canvas gl={{ antialias: true, alpha: true }} dpr={[1, 2]}>
              <PhotoCamera v={v} />
              <hemisphereLight args={['#ffffff', '#555a66', 1.6]} />
              <directionalLight position={[2, 4, 1]} intensity={1.6} />
              <Cad v={v} />
            </Canvas>
          </div>
          {mode === 'wipe' && (
            <div className="cc-handle" aria-hidden>
              <span>CAD</span>
              <span>Built</span>
            </div>
          )}
        </div>
      )}

      <div className="cc-controls">
        <label className="cc-slider">
          <span>{mode === 'wipe' ? 'Wipe' : 'CAD opacity'}</span>
          <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} />
        </label>
        <div className="cc-modes" role="group" aria-label="Comparison mode">
          {(['wipe', 'overlay'] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === 'wipe' ? 'Wipe' : 'Overlay'}
            </button>
          ))}
        </div>
      </div>

      <nav className="cc-thumbs" aria-label="Camera views">
        {views.map((x, i) => (
          <button key={x.id} aria-pressed={i === idx} onClick={() => setIdx(i)}>
            <img src={x.src} alt={`View ${x.id}`} />
          </button>
        ))}
      </nav>
    </main>
  )
}
