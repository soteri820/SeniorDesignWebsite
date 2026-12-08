import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { paint } from './timeline'

/*
 * The two cans the wing was sprayed with (Rust-Oleum Painter's Touch 2X Ultra
 * Cover Paint + Primer, Gloss Black, as in the fume-hood photos), circling the
 * wing as the reader scrolls through the paint chapter. `paint.swirl` (set by
 * PaintFx from the scroll) places them; each frame they publish where their
 * nozzles are on screen so PaintFx can draw the spray from there.
 */

// a real can is 66 mm across and about 240 mm tall; drawn larger so the labels read beside a 1.37 m wing
const S = 2.2
const R = 0.033 * S
const BODY = 0.19 * S
const DOME = 0.032 * S
const CENTRE = new THREE.Vector3(0, 0.14, 0) // middle of the wing
// the path round the wing: a squarish loop (superellipse) that hugs the span and the chord,
// clearing the endplate corners (x 0.77, z ±0.32) by about a can's width
const RX = 0.95
const RZ = 0.52
// the nozzles ride at the wing's middle height
const NOZZLE_Y = 0.2
const TURNS = 1.15

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** the label, unrolled: front panel at the middle (u = 0.5, which faces the can's −z) */
function labelTexture() {
  const W = 1024
  const H = 760
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const draw = () => {
    const mid = W / 2
    g.fillStyle = '#f5f5f2'
    g.fillRect(0, 0, W, H)

    // back of the can: directions and fine print, suggested with rows of grey
    g.fillStyle = '#c9cccf'
    for (const x0 of [40, W - 300]) {
      for (let y = 150; y < 470; y += 16) g.fillRect(x0, y, 200 + ((y * 37) % 60), 6)
    }

    // red maker's banner across the top
    g.fillStyle = '#d4251c'
    g.fillRect(0, 34, W, 74)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = "700 58px 'Saira Condensed', 'Archivo', sans-serif"
    g.fillText('RUST-OLEUM', mid, 73)
    g.font = "700 30px 'Saira Condensed', 'Archivo', sans-serif"
    g.fillText('RUST-OLEUM', 140, 73)
    g.fillText('RUST-OLEUM', W - 140, 73)

    // the line name
    g.fillStyle = '#1b3f8f'
    g.font = "italic 700 34px 'Archivo', sans-serif"
    g.fillText("Painter's Touch", mid, 140)

    // the big blue 2X, with the yellow badge beside it
    const blue = g.createLinearGradient(0, 160, 0, 330)
    blue.addColorStop(0, '#3b86e0')
    blue.addColorStop(1, '#1446a8')
    g.font = "700 210px 'Saira Condensed', 'Archivo', sans-serif"
    g.lineWidth = 8
    g.strokeStyle = '#0d2a66'
    g.strokeText('2X', mid - 30, 255)
    g.fillStyle = blue
    g.fillText('2X', mid - 30, 255)
    g.fillStyle = '#f4c20d'
    g.beginPath()
    g.arc(mid + 150, 205, 44, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#1b1b1b'
    g.font = "700 22px 'Saira Condensed', 'Archivo', sans-serif"
    g.fillText('PAINT +', mid + 150, 193)
    g.fillText('PRIMER', mid + 150, 217)

    // ULTRA COVER band
    g.fillStyle = '#1b4fb0'
    g.fillRect(mid - 230, 350, 460, 62)
    g.fillStyle = '#fff'
    g.font = "700 50px 'Saira Condensed', 'Archivo', sans-serif"
    g.fillText('ULTRA COVER', mid, 382)
    g.fillStyle = '#1b1b1b'
    g.font = "700 32px 'Archivo', sans-serif"
    g.fillText('PAINT + PRIMER', mid, 445)

    // the colour: a gloss-black band with a little sheen
    const band = g.createLinearGradient(0, 480, 0, 690)
    band.addColorStop(0, '#26282c')
    band.addColorStop(0.35, '#0b0c0e')
    band.addColorStop(1, '#030304')
    g.fillStyle = band
    g.fillRect(0, 480, W, 210)
    g.fillStyle = 'rgba(255,255,255,0.08)'
    g.fillRect(0, 488, W, 10)
    g.fillStyle = '#fff'
    g.font = "700 64px 'Saira Condensed', 'Archivo', sans-serif"
    g.fillText('GLOSS BLACK', mid, 560)
    g.font = "400 24px 'Archivo', sans-serif"
    g.fillStyle = '#c9ced3'
    g.fillText('FOR WOOD, METAL, PLASTIC & MORE', mid, 625)
    g.fillText('NET WT 12 OZ (340 g)', mid, 660)

    // white foot of the label
    g.fillStyle = '#f5f5f2'
    g.fillRect(0, 690, W, 70)
  }
  draw()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  // redraw once the page's fonts are in, so the label uses them
  document.fonts?.ready.then(() => {
    draw()
    tex.needsUpdate = true
  })
  return tex
}

/** one can, standing on its base at the origin: nozzle facing +z, label front facing −z */
function useCanParts() {
  return useMemo(() => {
    const label = new THREE.MeshStandardMaterial({ map: labelTexture(), roughness: 0.32, metalness: 0.05 })
    const chrome = new THREE.MeshStandardMaterial({ color: '#d9dde1', roughness: 0.18, metalness: 1 })
    const white = new THREE.MeshStandardMaterial({ color: '#eceeef', roughness: 0.45 })
    const hole = new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.6 })
    // shoulder dome, valve cup and actuator, turned from one profile
    const dome = new THREE.LatheGeometry(
      [
        new THREE.Vector2(R, 0),
        new THREE.Vector2(R * 0.98, DOME * 0.35),
        new THREE.Vector2(R * 0.85, DOME * 0.7),
        new THREE.Vector2(R * 0.6, DOME * 0.95),
        new THREE.Vector2(R * 0.36, DOME),
        new THREE.Vector2(R * 0.36, DOME * 1.25),
        new THREE.Vector2(R * 0.3, DOME * 1.3),
        new THREE.Vector2(0, DOME * 1.3),
      ],
      48,
    )
    return { label, chrome, white, hole, dome }
  }, [])
}

function Can({ index }: { index: number }) {
  const p = useCanParts()
  const outer = useRef<THREE.Group>(null)
  const inner = useRef<THREE.Group>(null)
  const tip = useRef<THREE.Object3D>(null)
  const { camera, size } = useThree()
  const v = useMemo(() => ({ a: new THREE.Vector3(), c: new THREE.Vector3() }), [])
  const last = useRef(0)

  useFrame((state) => {
    const g = outer.current
    if (!g || !inner.current || !tip.current) return
    const sw = paint.swirl
    const n = paint.nozzles[index]
    // in from beyond the frame, round the wing, out again
    const inAmt = smooth(0, 0.14, sw) * (1 - smooth(0.86, 1, sw))
    const shown = sw > 0.001 && sw < 0.999
    g.visible = shown
    n.on = shown && inAmt > 0.6
    if (!shown) return
    const ang = (index === 0 ? -Math.PI / 2 : Math.PI / 2) + sw * TURNS * Math.PI * 2 + 0.35
    const far = 1 + (1 - inAmt) * 2.6
    const bob = Math.sin(sw * Math.PI * 5 + index * 2) * 0.025
    // superellipse: x ∝ sign(sin)·√|sin|, so the loop runs close along the sides instead of bulging at the corners
    const se = (x: number) => Math.sign(x) * Math.sqrt(Math.abs(x))
    const top = BODY + DOME * 1.3 + 0.013 * S
    g.position.set(CENTRE.x + se(Math.sin(ang)) * RX * far, NOZZLE_Y - top + bob, CENTRE.z + se(Math.cos(ang)) * RZ * far)
    // face the wing (local +z, the nozzle) and lean in toward it
    v.a.set(CENTRE.x, g.position.y, CENTRE.z)
    g.lookAt(v.a)
    // a hand's small shake while it sprays
    const t = state.clock.elapsedTime
    const moving = Math.abs(sw - last.current) > 1e-5 ? 1 : 0.35
    last.current = sw
    inner.current.rotation.x = 0.2 + Math.sin(t * 31 + index) * 0.02 * moving
    inner.current.rotation.z = Math.sin(t * 23 + index * 3) * 0.025 * moving

    // publish the nozzle on screen: its position, and the way the spray leaves it
    tip.current.getWorldPosition(v.a)
    v.c.copy(CENTRE)
    v.a.project(camera)
    v.c.project(camera)
    const sx = (x: number) => ((x + 1) / 2) * size.width
    const sy = (y: number) => ((1 - y) / 2) * size.height
    n.x = sx(v.a.x)
    n.y = sy(v.a.y)
    // the spray always heads for the middle of the wing on screen
    const dx = sx(v.c.x) - n.x
    const dy = sy(v.c.y) - n.y
    const l2 = Math.hypot(dx, dy) || 1
    n.dx = dx / l2
    n.dy = dy / l2
    n.reach = Math.max(60, Math.hypot(sx(v.c.x) - n.x, sy(v.c.y) - n.y))
  })

  return (
    <group ref={outer} visible={false}>
      <group ref={inner}>
        {/* body with the label */}
        <mesh material={p.label} position={[0, BODY / 2, 0]}>
          <cylinderGeometry args={[R, R, BODY, 64, 1, true]} />
        </mesh>
        {/* base */}
        <mesh material={p.chrome} position={[0, 0.004, 0]}>
          <cylinderGeometry args={[R * 0.97, R * 0.93, 0.008, 48]} />
        </mesh>
        {/* shoulder and valve */}
        <mesh geometry={p.dome} material={p.chrome} position={[0, BODY, 0]} />
        {/* actuator, with its spray hole facing the wing */}
        <group position={[0, BODY + DOME * 1.3, 0]}>
          <mesh material={p.white} position={[0, 0.011 * S, 0]}>
            <cylinderGeometry args={[R * 0.36, R * 0.4, 0.022 * S, 32]} />
          </mesh>
          <mesh material={p.hole} position={[0, 0.013 * S, R * 0.37]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.0028 * S, 0.0028 * S, 0.004, 12]} />
          </mesh>
          <object3D ref={tip} position={[0, 0.013 * S, R * 0.4]} />
        </group>
      </group>
    </group>
  )
}

export default function SprayCans() {
  // hand the nozzles back off when the cans leave the scene
  useEffect(() => () => paint.nozzles.forEach((n) => (n.on = false)), [])
  return (
    <>
      <Can index={0} />
      <Can index={1} />
    </>
  )
}
