import * as THREE from 'three'
import { PERM, WING_MID } from '../three/WingModel'

/** The photo of the finished wing, with the camera COLMAP solved for it. modelView maps raw CAD
 *  metres (SolidWorks axes, as stored in wing.glb) into OpenCV camera space. */
export const VIEW = {
  src: '/media/compare/IMG_3958.jpg',
  w: 1600,
  h: 1200,
  // COLMAP's solve, refined by fitting the CAD's edges to the wing's in the photo: the camera sits
  // ~10 cm off the wing's centreline, and the principal point is a pixel or two off the image centre
  fx: 1223.9542233310456,
  fy: 1223.9542233310456,
  cx: 800.9652708143456,
  cy: 601.6742487042242,
  modelView: [
    -0.1845118640382566, 0.7020917558750808, -6.638575349280482, 0,
    6.675003397338979, -0.06927114871038312, -0.1928504165992524, 0,
    -0.08913555550558411, -6.64077772583917, -0.6998472536604836, 0,
    -6.924075777854548, 8.141369752747357, 17.986456757202177, 1,
  ],
}

// OpenCV camera (x right, y down, z forward) -> three camera (y up, z back)
export const CV_TO_GL = new THREE.Matrix4().makeScale(1, -1, -1)

/** The CAD-vs-built figure: while its photo is on screen, the story's 3D wing is drawn from the
 *  photo's camera, lined up under the photo (Rig in WakeScene), and the wipe uncovers it. */
export const asBuilt = { photo: null as HTMLElement | null }

/**
 * The projection that draws the scene through the photo's lens, placed where the photo sits
 * inside the canvas: a pinhole whose principal point is the photo's, in canvas pixels.
 */
export function photoProjection(photo: DOMRect, canvas: DOMRect, near: number, far: number, out: THREE.Matrix4) {
  const W = canvas.width
  const H = canvas.height
  const sx = photo.width / VIEW.w
  const sy = photo.height / VIEW.h
  const fx = VIEW.fx * sx
  const fy = VIEW.fy * sy
  const cx = photo.left - canvas.left + VIEW.cx * sx
  const cy = photo.top - canvas.top + VIEW.cy * sy
  return out.set(
    (2 * fx) / W, 0, 1 - (2 * cx) / W, 0,
    0, (2 * fy) / H, (2 * cy) / H - 1, 0,
    0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near),
    0, 0, -1, 0,
  )
}

/**
 * Where the photo's camera stands in the story scene, whose wing useWingParts has turned
 * (PERM) and moved (WING_MID). COLMAP's units are not metres, but a uniform scale about the
 * camera doesn't change what it sees, so only the position and the rotation are kept.
 */
export function photoPose(pos: THREE.Vector3, quat: THREE.Quaternion) {
  // scene -> raw CAD -> OpenCV camera -> three camera
  const toRaw = new THREE.Matrix4().copy(PERM).invert().multiply(new THREE.Matrix4().makeTranslation(WING_MID.x, WING_MID.y, WING_MID.z))
  const view = new THREE.Matrix4().copy(CV_TO_GL).multiply(new THREE.Matrix4().fromArray(VIEW.modelView)).multiply(toRaw)
  const scale = new THREE.Vector3()
  view.invert().decompose(pos, quat, scale)
}
