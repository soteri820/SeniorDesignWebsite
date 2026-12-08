import * as THREE from 'three'
import { AIRFOILS, DIP_Y, SECONDARY, SPAN, TERTIARY, type P2 } from './profiles'
import type { Key } from './timeline'

/*
 * Auto-framing for the design stages: the camera keeps the keyframe's viewing
 * direction but sets its distance so the model takes the same share of the
 * screen, widening as elements, plates and tires are added.
 */

const range = (pts: P2[]) => {
  let z0 = Infinity
  let z1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const [z, y] of pts) {
    z0 = Math.min(z0, z)
    z1 = Math.max(z1, z)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  return { z0, z1, y0, y1 }
}
const PRI = range(AIRFOILS.flatMap((a) => [...a.upper, ...a.lower]))
const SEC = range(SECONDARY)
const TER = range(TERTIARY)
const TIRE = { x: 0.6 + 0.095, y1: 0.4, z0: -0.92, z1: -0.52 }

function keyBox(k: Key, out: THREE.Box3) {
  const c = k.concept
  out.makeEmpty()
  const add = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    out.expandByPoint(new THREE.Vector3(x0, y0, z0))
    out.expandByPoint(new THREE.Vector3(x1, y1, z1))
  }
  // the real parts (intro) span the finished wing: all three elements, the M dip and the endplates
  const real = k.show.length > 0
  const plate = real || c.plate > 0.5
  const tip = plate ? SPAN.sideWall.x + SPAN.sideWall.t / 2 : SPAN.tip
  add(-tip, tip, PRI.y0 + (real ? 1 : c.m) * DIP_Y[0], PRI.y1, PRI.z0, PRI.z1)
  if (real || c.sec > 0.5) add(-tip, tip, SEC.y0, SEC.y1, SEC.z0, SEC.z1)
  if (real || c.ter > 0.5) add(-tip, tip, TER.y0, TER.y1, TER.z0, TER.z1)
  if (plate) add(-tip, tip, SPAN.sideWall.y0, SPAN.sideWall.y1, SPAN.sideWall.z0, SPAN.sideWall.z1)
  if (k.tire > 0.5) add(-TIRE.x, TIRE.x, 0, TIRE.y1, TIRE.z0, TIRE.z1)
  return out
}

const ba = new THREE.Box3()
const bb = new THREE.Box3()
const centre = new THREE.Vector3()
const d = new THREE.Vector3()
const r = new THREE.Vector3()
const u = new THREE.Vector3()
const p = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

/**
 * Move `pos` along the line from `look` so the subject of keys a→b fills
 * `share` of the screen, and aim at the subject's centre. Returns false when
 * neither key asks for it.
 */
export function frame(a: Key, b: Key, t: number, cam: THREE.PerspectiveCamera, pos: THREE.Vector3, look: THREE.Vector3, share = { w: 0.5, h: 0.5 }) {
  const fa = a.fit ?? 0
  const fb = b.fit ?? 0
  const amount = fa + (fb - fa) * t
  if (amount <= 0) return
  // subject box, blended between the two keys
  keyBox(a, ba)
  keyBox(b, bb)
  ba.min.lerp(bb.min, t)
  ba.max.lerp(bb.max, t)
  ba.getCenter(centre)

  d.subVectors(pos, look).normalize()
  r.crossVectors(UP, d).normalize()
  if (r.lengthSq() < 1e-6) r.set(1, 0, 0)
  u.crossVectors(d, r)
  const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
  const tanH = tanV * cam.aspect
  let dist = 0
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? ba.max.x : ba.min.x, i & 2 ? ba.max.y : ba.min.y, i & 4 ? ba.max.z : ba.min.z).sub(centre)
    const toward = p.dot(d)
    dist = Math.max(dist, toward + Math.abs(p.dot(r)) / (tanH * share.w), toward + Math.abs(p.dot(u)) / (tanV * share.h))
  }
  const fitPos = centre.clone().addScaledVector(d, dist)
  pos.lerp(fitPos, amount)
  look.lerp(centre, amount)
}
