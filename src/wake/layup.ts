import * as THREE from 'three'

/*
 * The fiberglass wet layup: two layers of cloth that fly in as flat sheets
 * above each element, then drape and wrap onto it from the leading edge back.
 * Each skin is the part's own surface pushed out a little along its normals,
 * so it follows the part when the wing is exploded.
 */

export const LAYERS = 2
const THICK = 0.0016 // per layer, exaggerated a little so both read

let weave: THREE.CanvasTexture | null = null
/** A plain-weave cloth texture, drawn once. */
function weaveTexture() {
  if (weave) return weave
  const n = 64
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  g.fillStyle = '#8f9a8f'
  g.fillRect(0, 0, n, n)
  const h = n / 4
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const over = (i + j) % 2 === 0
      const grad = over ? g.createLinearGradient(i * h, 0, i * h + h, 0) : g.createLinearGradient(0, j * h, 0, j * h + h)
      grad.addColorStop(0, '#b9c4b8')
      grad.addColorStop(0.5, '#ffffff')
      grad.addColorStop(1, '#b9c4b8')
      g.fillStyle = grad
      g.fillRect(i * h + 1, j * h + 1, h - 2, h - 2)
    }
  }
  weave = new THREE.CanvasTexture(c)
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping
  weave.colorSpace = THREE.SRGBColorSpace
  weave.anisotropy = 4
  return weave
}

export interface Skin {
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  uniforms: { uWrap: { value: number }; uTime: { value: number } }
}

/** One layer of cloth over a part's geometry (layer 0 is laid first, closest to the part). */
export function makeSkin(src: THREE.BufferGeometry, layer: number): Skin {
  const g = src.clone()
  if (!g.attributes.normal) g.computeVertexNormals()
  g.computeBoundingBox()
  const box = g.boundingBox!
  const pos = g.attributes.position as THREE.BufferAttribute
  const nrm = g.attributes.normal as THREE.BufferAttribute
  const count = pos.count
  const flat = new Float32Array(count * 3)
  const delay = new Float32Array(count)
  const uv = new Float32Array(count * 2)
  const top = box.max.y
  const zc = (box.min.z + box.max.z) / 2
  const off = THICK * (layer + 1)
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i) + nrm.getX(i) * off
    const y = pos.getY(i) + nrm.getY(i) * off
    const z = pos.getZ(i) + nrm.getZ(i) * off
    pos.setXYZ(i, x, y, z)
    // the unrolled sheet: a flat, slightly larger piece of cloth floating above the part
    flat[i * 3] = x * 1.04
    flat[i * 3 + 1] = top + 0.14 + layer * 0.07
    flat[i * 3 + 2] = zc + (z - zc) * 1.2 + (y - top) * 0.6
    // drape from the leading edge (+z) back to the trailing edge
    delay[i] = (box.max.z - z) / Math.max(1e-4, box.max.z - box.min.z)
    uv[i * 2] = x * 26
    uv[i * 2 + 1] = (z + y) * 26
  }
  g.setAttribute('aFlat', new THREE.BufferAttribute(flat, 3))
  g.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))

  const uniforms = { uWrap: { value: 0 }, uTime: { value: 0 } }
  const material = new THREE.MeshStandardMaterial({
    color: layer === 0 ? '#e9efe4' : '#f6f8f1',
    map: weaveTexture(),
    roughness: 0.28,
    metalness: 0,
    transparent: true,
    opacity: 0.27,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWrap;
uniform float uTime;
attribute vec3 aFlat;
attribute float aDelay;
varying float vLaid;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float k = smoothstep(aDelay * 0.45, aDelay * 0.45 + 0.55, uWrap);
vec3 sheet = aFlat + vec3(0.0, sin(aFlat.x * 7.0 + uTime * 1.6 + aFlat.z * 5.0) * 0.012, 0.0);
transformed = mix(sheet, transformed, k);
vLaid = k;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWrap;\nvarying float vLaid;')
      // fades in as it starts to fly, a little paler while still in the air
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= smoothstep(0.0, 0.15, uWrap) * mix(0.7, 1.0, vLaid);')
  }
  material.customProgramCacheKey = () => `layup${layer}`
  return { geometry: g, material, uniforms }
}

/** Per-layer progress for an overall wrap amount: layer 2 starts after layer 1 is mostly on. */
export function layerWrap(wrap: number, layer: number) {
  const span = 0.62
  const start = layer * (1 - span)
  return Math.min(1, Math.max(0, (wrap - start) / span))
}
