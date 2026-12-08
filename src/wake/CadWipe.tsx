import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { MODEL_URL } from '../three/WingModel'
import { asBuilt, CV_TO_GL, VIEW } from './asBuilt'
import { measured } from '../content'
import type { Shot } from './Lightbox'

const NEAR = 0.05
const FAR = 200
// the gloss black it was sprayed, as in the 3D story
const PAINTED = new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.22, metalness: 0 })
// wide screens draw the wipe over the story's own 3D wing; phones, whose wing sits in a band
// at the top of the screen, get a small view of their own inside the figure
const WIDE = '(min-width: 761px)'

/** Pin the camera to the photo's intrinsics (pinhole, principal point off-centre). */
function PhotoCamera() {
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const { w, h, fx, fy, cx, cy } = VIEW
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
    invalidate()
  }, [camera, invalidate])
  return null
}

function PaintedCad() {
  const gltf = useGLTF(MODEL_URL)
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true)
    s.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry = m.geometry.clone()
        m.geometry.computeVertexNormals()
        m.material = PAINTED
      }
    })
    return s
  }, [gltf])
  const ref = useRef<THREE.Group>(null)
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const g = ref.current!
    g.matrixAutoUpdate = false
    g.matrix.copy(CV_TO_GL).multiply(new THREE.Matrix4().fromArray(VIEW.modelView))
    g.matrixWorldNeedsUpdate = true
    // the frame loop only draws on demand: draw once the model is in place
    invalidate()
  }, [invalidate])
  return (
    <group ref={ref}>
      <primitive object={scene} />
    </group>
  )
}

/** The painted CAD and the finished wing from the same camera: drag across to wipe between them. */
export default function CadWipe({ gl, popOut }: { gl: boolean; popOut: (shots: Shot[], index: number) => (e: React.MouseEvent) => void }) {
  const [split, setSplit] = useState(50)
  const stage = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const overlay = gl && wide
  const own = gl && !wide

  // wide: hand the photo's place on screen to the story's camera (Rig in WakeScene)
  useEffect(() => {
    if (!overlay) return
    asBuilt.photo = stage.current
    return () => {
      asBuilt.photo = null
    }
  }, [overlay])

  // phones: only start the second WebGL view once the figure is close to the screen
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = stage.current
    if (!own || !el) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '100% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [own])

  const drag = (e: React.PointerEvent) => {
    if (e.type === 'pointermove' && e.buttons !== 1) return
    const r = stage.current!.getBoundingClientRect()
    setSplit(THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 100, 0, 100))
  }
  const onKey = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, Home: -100, End: 100 }[e.key]
    if (d === undefined) return
    e.preventDefault()
    setSplit((s) => THREE.MathUtils.clamp(s + d, 0, 100))
  }

  return (
    <div className={`wk-asbuilt ${overlay ? 'wk-asbuilt--over' : ''}`}>
      <div className="wk-asbuilt__pin">
        <article className="wk-card wk-card--wipe">
          <h2>CAD vs. as built</h2>
          <p>
            The final SolidWorks assembly in gloss black, seen from the exact spot the photo was taken. Drag the line
            across the wing to compare the CAD against the finished part.
          </p>
          <figure className="wk-measure">
            <a
              href={measured.src}
              onClick={popOut([measured], 0)}
            >
              <img src={measured.src} alt={measured.caption} loading="lazy" />
            </a>
            <figcaption>{measured.caption}</figcaption>
          </figure>
        </article>
        <div
          ref={stage}
          className="wk-wipe"
          style={{ aspectRatio: `${VIEW.w} / ${VIEW.h}`, ['--split' as string]: `${gl ? split : 0}%` }}
          {...(gl && {
            role: 'slider',
            tabIndex: 0,
            'aria-label': 'Wipe between the CAD and the finished wing',
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(split),
            'aria-valuetext': `${Math.round(split)}% CAD`,
            onKeyDown: onKey,
            onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag(e)
            },
            onPointerMove: drag,
          })}
        >
          {own && (
            <div className="wk-wipe__cad">
              {near && (
                <Canvas gl={{ antialias: true, alpha: true }} dpr={[1, 2]} frameloop="demand">
                  <PhotoCamera />
                  <hemisphereLight args={['#ffffff', '#555a66', 1.6]} />
                  <directionalLight position={[2, 4, 1]} intensity={2.2} />
                  <PaintedCad />
                </Canvas>
              )}
            </div>
          )}
          <img className="wk-wipe__photo" src={VIEW.src} alt="The finished, painted wing" draggable={false} loading="lazy" />
          {gl && (
            <div className="wk-wipe__handle" aria-hidden="true">
              <span>CAD</span>
              <span>Built</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
