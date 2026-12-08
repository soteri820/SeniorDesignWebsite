import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Html, Lightformer, OrbitControls, useTexture } from '@react-three/drei'
import { useWingParts, type Category } from '../three/WingModel'
import { buildSteps } from '../content'
import ConceptWing from './ConceptWing'
import Flow from './Flow'
import SprayCans from './SprayCans'
import { frame } from './fit'
import { LAYERS, layerWrap, makeSkin } from './layup'
import { asBuilt, photoPose, photoProjection } from './asBuilt'
import { explore, keys, num, paint, ringStep, sample, thumb, timeline, wheel, wheelAngle, WHEEL_FRONT, type V3 } from './timeline'

// front tires, placed where the team's CFD domain put them
const TIRE = { x: 0.6, y: 0.2, z: -0.72, r: 0.2, w: 0.19 }

const COLORS: Record<Category, string> = {
  primary: '#ff6a2b',
  secondary: '#2cc56f',
  tertiary: '#2b4be0',
  center: '#f08a9a',
  rib: '#c9ced3',
  wall: '#cbbcf0', // City College lavender
  dowel: '#9aa1a8',
}

// the gloss black it was sprayed (Rust-Oleum 2X Ultra Cover), and the page behind the paint chapter
const PAINTED = new THREE.Color('#0c0d0f')
const DARK = new THREE.Color('#0a0c0e')
const WHITE = new THREE.Color('#ffffff')

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp3 = (a: V3, b: V3, t: number, out: THREE.Vector3) =>
  out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)

/* ---------------- camera ---------------- */
// intro framing, as shares of the full viewport: the right two-thirds are 0.667 wide;
// the rest is margin for the pointer parallax and the endplates' perspective
const INTRO_SHARE = { w: 0.56, h: 0.6 }
// portrait screens: the wing spans most of the width and sits in the upper part of the screen
const BASE_FOV = 34
const BASE_TAN = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2))
const PORTRAIT_SHARE = { w: 0.86, h: 0.32 }
const PORTRAIT_LIFT = 0.2
// the canvas sits under the story, so read the pointer from the window
const mouse = { x: 0, y: 0 }
if (typeof window !== 'undefined')
  window.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1
    mouse.y = -((e.clientY / window.innerHeight) * 2 - 1)
  })

// on load the reader can drag the wing around; the first bit of scroll hands the camera back to the story
const spin = { yaw: 0, pitch: 0, drag: null as null | { x: number; y: number } }
const atTop = () => window.scrollY < 1
const NO_SPIN = 'a, button, input, label, h1, p, dl'
if (typeof window !== 'undefined') {
  const sync = () => {
    const on = atTop() && !explore.on
    document.documentElement.classList.toggle('wk-spin', on)
    if (!on && spin.drag) {
      spin.drag = null
      document.documentElement.classList.remove('wk-spinning')
    }
  }
  window.addEventListener('scroll', sync, { passive: true })
  sync()
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || explore.on || !atTop()) return
    if ((e.target as Element).closest?.(NO_SPIN)) return
    e.preventDefault()
    spin.drag = { x: e.clientX, y: e.clientY }
    document.documentElement.classList.add('wk-spinning')
  })
  window.addEventListener('pointermove', (e) => {
    if (!spin.drag) return
    spin.yaw -= ((e.clientX - spin.drag.x) / window.innerWidth) * Math.PI * 1.6
    spin.pitch += ((e.clientY - spin.drag.y) / window.innerHeight) * Math.PI * 0.9
    spin.drag = { x: e.clientX, y: e.clientY }
  })
  const release = () => {
    spin.drag = null
    document.documentElement.classList.remove('wk-spinning')
  }
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
}
const off = new THREE.Vector3()
const sph = new THREE.Spherical()

const photoPos = new THREE.Vector3()
const photoQuat = new THREE.Quaternion()
const photoProj = new THREE.Matrix4()

function Rig() {
  const { camera, size, gl } = useThree()
  const throughPhoto = useRef(false)
  const pos = useMemo(() => new THREE.Vector3(...keys[0].cam), [])
  const look = useMemo(() => new THREE.Vector3(...keys[0].look), [])
  const tp = useMemo(() => new THREE.Vector3(), [])
  const tl = useMemo(() => new THREE.Vector3(), [])
  const pointer = useRef({ x: 0, y: 0 })
  const orbit = useRef(0)
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3 } | null
  const was = useRef(false)
  useFrame((_, dt) => {
    const cam = camera as THREE.PerspectiveCamera
    // explore mode: OrbitControls owns the camera; hand it over and take it back smoothly
    if (explore.on) {
      if (!was.current) {
        was.current = true
        controls?.target.copy(look)
        if (cam.view) cam.clearViewOffset()
      }
      // double-click flight: ease the orbit camera to the requested view
      const fly = explore.fly
      if (fly && controls) {
        tp.set(...fly.pos)
        tl.set(...fly.look)
        const k = 1 - Math.exp(-4 * dt)
        camera.position.lerp(tp, k)
        controls.target.lerp(tl, k)
        if (camera.position.distanceTo(tp) < 0.005) explore.fly = null
      }
      return
    }
    if (was.current) {
      was.current = false
      pos.copy(camera.position)
      if (controls) look.copy(controls.target)
    }
    const s = sample(timeline.u)
    lerp3(s.a.cam, s.b.cam, s.t, tp)
    lerp3(s.a.look, s.b.look, s.t, tl)
    // intro: the whole wing fits the right two-thirds of the screen at any aspect ratio,
    // easing into the design stages' framing as the reader scrolls
    const intro = 1 - smooth(0, 1, timeline.u)
    const wide = size.width > 900
    // the reader's drag orbits the camera about the wing (fit() below keeps it framed);
    // once scrolled, unwind the shortest way back to the story's view
    if (!atTop() || explore.on) {
      spin.yaw = Math.atan2(Math.sin(spin.yaw), Math.cos(spin.yaw))
      spin.yaw = THREE.MathUtils.damp(spin.yaw, 0, 4, dt)
      spin.pitch = THREE.MathUtils.damp(spin.pitch, 0, 4, dt)
    }
    if (Math.abs(spin.yaw) > 1e-4 || Math.abs(spin.pitch) > 1e-4) {
      sph.setFromVector3(off.subVectors(tp, tl))
      const phi0 = sph.phi
      sph.theta += spin.yaw
      // stay above the floor and short of straight down
      sph.phi = THREE.MathUtils.clamp(phi0 - spin.pitch, 0.12, 1.5)
      spin.pitch = phi0 - sph.phi
      tp.copy(tl).add(off.setFromSpherical(sph))
    }
    // portrait (phones): a 34° lens would have to back far off to fit the wide wing across a
    // narrow screen, out into the fog; widen the lens instead so the camera stays close
    const aspect = size.width / size.height
    // the phone's model band (wake.css) is only a little wider than tall: widen the lens to the
    // horizontal view of a 1.6 screen, so the close-ups keep their subject in frame
    const lens = (k: number) => THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan((BASE_TAN * k) / aspect)), BASE_FOV, 58)
    const fov = aspect < 1 ? lens(0.9) : !wide && aspect < 1.6 ? lens(1.6) : BASE_FOV
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    // design stages: keep the model at the same share of the screen as parts are added
    frame(s.a, s.b, s.t, cam, tp, tl, wide ? { w: 0.5 + (INTRO_SHARE.w - 0.5) * intro, h: 0.5 + (INTRO_SHARE.h - 0.5) * intro } : aspect < 1 ? PORTRAIT_SHARE : undefined)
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
    // the story cards sit on the left: frame the subject right of centre on wide screens.
    // The intro centres it on the right two-thirds (2/3 of the width, i.e. 1/6 right of centre).
    // the paint chapter centres the wing between the two spray cans
    const centred = num(s, (k) => k.centre ?? 0)
    const shift = (0.13 + (1 / 6 - 0.13) * intro) * (1 - centred)
    if (wide) cam.setViewOffset(size.width, size.height, -size.width * shift, 0, size.width, size.height)
    // portrait: the story text sits at the bottom, so lift the subject into the upper part of the screen
    // (a little more in the paint chapter, whose pinned column is the tallest)
    else if (aspect < 1) cam.setViewOffset(size.width, size.height, 0, size.height * (PORTRAIT_LIFT + 0.13 * centred), size.width, size.height)
    else if (cam.view) cam.clearViewOffset()
    // CAD vs. as built: as its photo comes to the middle of the screen, the camera becomes the one
    // that took it, with the lens placed over the photo, so the wing lines up under the picture
    const el = asBuilt.photo
    let a = 0
    let photo: DOMRect | null = null
    if (el) {
      photo = el.getBoundingClientRect()
      const off = Math.abs(photo.top + photo.height / 2 - window.innerHeight / 2) / window.innerHeight
      a = photo.height > 0 ? 1 - smooth(0.06, 0.5, off) : 0
    }
    if (photo && a > 0.001) {
      photoPose(photoPos, photoQuat)
      camera.position.lerp(photoPos, a)
      camera.quaternion.slerp(photoQuat, a)
      cam.updateProjectionMatrix()
      photoProjection(photo, gl.domElement.getBoundingClientRect(), cam.near, cam.far, photoProj)
      const e = cam.projectionMatrix.elements
      photoProj.elements.forEach((v, i) => (e[i] += (v - e[i]) * a))
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
      throughPhoto.current = true
    } else if (throughPhoto.current) {
      throughPhoto.current = false
      cam.updateProjectionMatrix()
    }
  })
  return null
}

/* ---------------- the wing, rebuilding itself ---------------- */
function Wing() {
  const parts = useWingParts()
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const appear = useRef(parts.map(() => 1))
  const ex = useRef(0)
  const wrap = useRef(0)
  // two layers of fiberglass cloth over every element part (not ribs, walls or dowels)
  const skins = useMemo(
    () =>
      parts.map((p) =>
        p.category === 'primary' || p.category === 'secondary' || p.category === 'tertiary' || p.category === 'center'
          ? Array.from({ length: LAYERS }, (_, l) => makeSkin(p.geometry, l))
          : [],
      ),
    [parts],
  )
  const materials = useMemo(
    () =>
      parts.map(
        (p) =>
          new THREE.MeshStandardMaterial({
            // the middle printed section is a shade lighter, so the three prints read as separate parts
            color: new THREE.Color(COLORS[p.category]).offsetHSL(0, 0, p.section === 1 ? 0.09 : 0),
            roughness: 0.38,
            metalness: p.category === 'rib' || p.category === 'dowel' ? 0.85 : 0,
            transparent: true,
          }),
      ),
    [parts],
  )
  const base = useMemo(() => materials.map((m) => m.color.clone()), [materials])
  const coat = useRef(-1)
  const shownCoat = useRef(0)
  useFrame((_, dt) => {
    const s = sample(timeline.u)
    // paint: the print colours go to gloss black while the spray cloud covers the wing;
    // while exploring, the reader's Paint switch fades it on and off instead
    shownCoat.current = explore.on ? THREE.MathUtils.damp(shownCoat.current, explore.paint ? 1 : 0, 6, dt) : paint.coat
    const c = Math.abs(shownCoat.current - Math.round(shownCoat.current)) < 0.002 ? Math.round(shownCoat.current) : shownCoat.current
    if (c !== coat.current) {
      coat.current = c
      materials.forEach((mat, i) => {
        mat.color.copy(base[i]).lerp(PAINTED, c)
        mat.roughness = 0.38 - 0.16 * c
        mat.metalness = (parts[i].category === 'rib' || parts[i].category === 'dowel' ? 0.85 : 0) * (1 - c)
      })
      // the glass disappears under the paint
      skins.forEach((ls) => ls.forEach((sk) => { (sk.material as THREE.MeshStandardMaterial).opacity = 0.27 * (1 - c) }))
    }
    const exTarget = explore.on ? explore.explode : num(s, (k) => k.explode)
    ex.current = THREE.MathUtils.damp(ex.current, exTarget, 4, dt)
    const wire = explore.on ? 0 : num(s, (k) => k.wire)
    // the layup is triggered, not scrubbed: once past the threshold it plays through at its own pace
    const wrapTarget = explore.on ? (explore.glass ? 1 : 0) : num(s, (k) => k.wrap) > 0.5 ? 1 : 0
    const rate = wrapTarget > wrap.current ? 0.42 : 1.4
    wrap.current += THREE.MathUtils.clamp(wrapTarget - wrap.current, -rate * dt, rate * dt)
    parts.forEach((p, i) => {
      const m = refs.current[i]
      if (!m) return
      const target = explore.on ? 1 : (s.a.show.includes(p.category) ? 1 - s.t : 0) + (s.b.show.includes(p.category) ? s.t : 0)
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
      skins[i].forEach((sk, l) => {
        sk.uniforms.uWrap.value = layerWrap(wrap.current, l) * a
        sk.uniforms.uTime.value += dt
      })
    })
  })
  return (
    <group>
      {parts.map((p, i) => (
        <mesh key={p.name} ref={(m) => { refs.current[i] = m }} geometry={p.geometry} material={materials[i]}>
          {skins[i].map((sk, l) => (
            <mesh key={l} geometry={sk.geometry} material={sk.material} renderOrder={3 + l} frustumCulled={false} />
          ))}
        </mesh>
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

/* ---------------- build photos orbiting the exploded wing ---------------- */
const photos = buildSteps.flatMap((b, si) => b.photos.map((p) => ({ src: thumb(p.src), step: si })))
// photo height, the gap between neighbours and the wider gap between steps (world units of arc)
const PH = 0.32
const GAP = 0.05
const STEP_GAP = 0.16
// the current step's flat row: gap between photos, and the most photos in one row before it splits in two
const ROW_GAP = 0.035
const ROW_MAX = 5
const tmpV = new THREE.Vector3()
const ringQ = new THREE.Quaternion()
const ringP = new THREE.Vector3()
const facer = new THREE.Object3D()
const groupQ = new THREE.Quaternion()
const Y = new THREE.Vector3(0, 1, 0)
function PhotoRing() {
  const textures = useTexture(photos.map((p) => p.src))
  const g = useRef<THREE.Group>(null)
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const rot = useRef(0)
  const shown = useRef(0)
  // lay the photos out by their real widths, so no two touch: each flat photo spans
  // 2·atan(w/2R) of the wheel, plus a gap, with a wider gap where one step ends
  const { items, R } = useMemo(() => {
    const sized = photos.map((p, i) => {
      const tex = textures[i]
      tex.colorSpace = THREE.SRGBColorSpace
      const img = tex.image as HTMLImageElement
      return { ...p, tex, h: PH, w: (PH * img.width) / img.height }
    })
    const gapAfter = (i: number) => (i === sized.length - 1 || sized[i + 1].step !== sized[i].step ? STEP_GAP : GAP)
    const span = (r: number) => sized.reduce((t, it, i) => t + 2 * Math.atan(it.w / (2 * r)) + gapAfter(i) / r, 0)
    // the smallest radius (at least 1.6) at which the whole set fits once round
    let r = 1.6
    while (span(r) > Math.PI * 2) r += 0.02
    let a = 0
    const laid = sized.map((it, i) => {
      const half = Math.atan(it.w / (2 * r))
      const ang = a + half
      a += 2 * half + gapAfter(i) / r
      return { ...it, ang }
    })
    // the current step's photos also have a place in a flat row (two rows past ROW_MAX photos),
    // laid out at full size around the row's centre; PhotoRing scales it to fit the screen
    const rows = buildSteps.map((_, si) => {
      const mine = laid.filter((it) => it.step === si)
      const nRows = mine.length > ROW_MAX ? 2 : 1
      const perRow = Math.ceil(mine.length / nRows)
      const widths = Array.from({ length: nRows }, (_, ri) =>
        mine.slice(ri * perRow, (ri + 1) * perRow).reduce((t, it, j) => t + it.w + (j ? ROW_GAP : 0), 0),
      )
      return { mine, nRows, perRow, widths, wide: Math.max(0, ...widths), tall: nRows * PH + (nRows - 1) * ROW_GAP }
    })
    const slots = laid.map((it) => {
      const st = rows[it.step]
      const j = st.mine.indexOf(it)
      const ri = Math.floor(j / st.perRow)
      let x = -st.widths[ri] / 2
      for (const o of st.mine.slice(ri * st.perRow, j)) x += o.w + ROW_GAP
      return { x: x + it.w / 2, y: st.tall / 2 - PH / 2 - ri * (PH + ROW_GAP) }
    })
    return { items: laid.map((it, i) => ({ ...it, slot: slots[i], row: rows[it.step] })), R: r }
  }, [textures])
  // how far each photo has come off the wheel into the current step's row (0 .. 1)
  const lift = useRef<number[]>([])
  // each step's middle on the wheel: the angle that brings it to the front
  useEffect(() => {
    wheel.radius = R
    wheel.stepAngles = buildSteps.map((_, si) => {
      const mine = items.filter((it) => it.step === si)
      if (!mine.length) return 0
      const first = mine[0]
      const last = mine[mine.length - 1]
      return (first.ang - Math.atan(first.w / (2 * R)) + last.ang + Math.atan(last.w / (2 * R))) / 2
    })
  }, [items, R])
  useFrame((state, dt) => {
    const s = sample(timeline.u)
    // the wheel belongs to the story: it is put away while exploring
    shown.current = THREE.MathUtils.damp(shown.current, explore.on ? 0 : num(s, (k) => (k.ring >= 0 ? 1 : 0)), 5, dt)
    const vis = shown.current
    // the turn follows the scroll continuously, so dragging the wheel and scrolling the page are one motion
    const cont = ringStep(timeline.u)
    const focus = Math.max(0, Math.round(cont))
    const target = -wheelAngle(cont) + WHEEL_FRONT
    // while exploring, the wheel holds still so it can be inspected
    if (!explore.on) rot.current = THREE.MathUtils.damp(rot.current, target, wheel.dragging ? 14 : 6, dt)
    // into the paint chapter the wheel doesn't shrink away: it flies outward, past the edges of the frame
    const out = explore.on ? 0 : num(s, (k) => k.white ?? 0)
    if (g.current) {
      g.current.rotation.y = rot.current + out * 0.9 + (explore.on ? 0 : Math.sin(state.clock.elapsedTime * 0.3) * 0.02)
      g.current.visible = vis > 0.01
      g.current.scale.setScalar(out > 0.001 ? 1 + out * out * 3.2 : 0.6 + vis * 0.4)
      g.current.updateMatrixWorld()
    }
    // the current step's row: parallel to the screen, at the depth of the wheel's front, in the
    // part of the frame the build card leaves clear, scaled so every photo fits
    const cam = state.camera as THREE.PerspectiveCamera
    const wide = state.size.width > 900
    const d = cam.position.distanceTo(tmpV.set(0, 0.3, R))
    const visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const visW = visH * cam.aspect
    const gs = g.current?.scale.x ?? 1
    if (g.current) groupQ.copy(g.current.quaternion).invert()
    items.forEach((it, i) => {
      const m = refs.current[i]
      if (!m) return
      // lift the step on screen off the wheel; hand it back as the next one turns in
      const near = explore.on ? 0 : smooth(0.62, 0.1, Math.abs(cont - it.step)) * (1 - out)
      const f = (lift.current[i] = THREE.MathUtils.damp(lift.current[i] ?? 0, near, wheel.dragging ? 12 : 7, dt))
      ringP.set(Math.sin(it.ang) * R, 0, Math.cos(it.ang) * R)
      ringQ.setFromAxisAngle(Y, it.ang)
      if (f < 0.001 || !g.current) {
        m.position.copy(ringP)
        m.quaternion.copy(ringQ)
        m.scale.setScalar(1)
      } else {
        const row = it.row
        const sc = Math.min(1, (visW * (wide ? 0.54 : 0.88)) / row.wide, (visH * 0.4) / row.tall)
        facer.position.set((wide ? 0.05 * visW : 0) + it.slot.x * sc, -0.1 * visH + it.slot.y * sc, -d)
        cam.localToWorld(facer.position)
        g.current.worldToLocal(facer.position)
        facer.quaternion.copy(groupQ).multiply(cam.quaternion)
        m.position.copy(ringP).lerp(facer.position, f)
        m.quaternion.copy(ringQ).slerp(facer.quaternion, f)
        m.scale.setScalar(1 + (sc / gs - 1) * f)
      }
      const mat = m.material as THREE.MeshBasicMaterial
      const isStep = explore.on || it.step === focus ? 1 : 0.28
      mat.opacity = THREE.MathUtils.damp(mat.opacity, vis * isStep, 5, dt)
    })
  })
  return (
    <group ref={g} position={[0, 0.3, 0]}>
      {items.map((it, i) => (
        <mesh
          key={it.src}
          ref={(m) => { refs.current[i] = m }}
          position={[Math.sin(it.ang) * R, 0, Math.cos(it.ang) * R]}
          rotation={[0, it.ang, 0]}
        >
          <planeGeometry args={[it.w, it.h]} />
          <meshBasicMaterial map={it.tex} transparent opacity={0} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}

/* the floor grid: dark lines on the dark page; once the page turns white the story drops it,
   but while exploring it stays, drawn in light grey so it reads on the white */
function Floor() {
  const dark = useRef<THREE.GridHelper>(null)
  const light = useRef<THREE.GridHelper>(null)
  const lit = useRef(0)
  useFrame((_, dt) => {
    if (!dark.current || !light.current) return
    const w = num(sample(timeline.u), (k) => k.white ?? 0)
    lit.current = THREE.MathUtils.damp(lit.current, explore.on ? 1 : 0, 6, dt)
    const set = (g: THREE.GridHelper, o: number) => {
      const mat = g.material as THREE.LineBasicMaterial
      mat.transparent = true
      mat.opacity = o
      g.visible = o > 0.01
    }
    set(dark.current, 1 - w)
    set(light.current, w * lit.current)
  })
  return (
    <>
      <gridHelper ref={dark} args={[12, 48, '#2a2e33', '#16191c']} position={[0, -0.001, 0]} />
      <gridHelper ref={light} args={[12, 48, '#b9bec4', '#dcdfe3']} position={[0, -0.001, 0]} />
    </>
  )
}

/* the paint chapter turns the whole page white, and it stays white to the end */
function Tone() {
  const { scene } = useThree()
  useFrame(() => {
    const w = num(sample(timeline.u), (k) => k.white ?? 0)
    if (scene.background instanceof THREE.Color) scene.background.copy(DARK).lerp(WHITE, w)
    if (scene.fog) scene.fog.color.copy(DARK).lerp(WHITE, w)
  })
  return null
}

export default function WakeScene({ exploring }: { exploring: boolean }) {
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
      <Tone />
      <Floor />
      <Suspense fallback={<Html center className="wing-loading wk-loading">Loading the wing…</Html>}>
        <Wing />
        <ConceptWing colors={COLORS} />
        <Flow tire={TIRE} />
        <Tires />
        <SprayCans />
        <Suspense fallback={null}>
          <PhotoRing />
        </Suspense>
      </Suspense>
      <OrbitControls
        makeDefault
        enabled={exploring}
        onStart={() => {
          explore.fly = null
        }}
        zoomToCursor
        zoomSpeed={1.4}
        screenSpacePanning
        minDistance={0.12}
        maxDistance={9}
      />
    </Canvas>
  )
}
