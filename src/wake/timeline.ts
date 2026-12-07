import type { Category } from '../three/WingModel'
import { buildSteps, evolution } from '../content'

/*
 * One keyframe per scroll section. The scene interpolates between them as the
 * reader scrolls; `u` is the continuous section index.
 */

export type V3 = [number, number, number]

export interface Key {
  cam: V3
  look: V3
  show: Category[]
  explode: number
  tire: number
  hit?: number // 1 tints the tires: the wake is striking them
  wire: number
  ring: number // build photo ring: -1 hidden, else focused step index
  cfd?: string // lead CFD image for this stage
}

const MAIN: Category[] = ['primary', 'secondary', 'tertiary', 'center', 'wall']
const ALL: Category[] = [...MAIN, 'rib', 'dowel']

const thumb = (src: string) => src.replace(/^\/media\/(\w+)\/(.+)\.(jpg|png)$/, '/media/thumb/$1-$2.jpg')
export { thumb }

const stage = (i: number, k: Omit<Key, 'cfd' | 'ring'> & { ring?: number }): Key => ({
  ring: -1,
  cfd: evolution[i].figures[0] ? thumb(evolution[i].figures[0].src) : undefined,
  ...k,
})

export const keys: Key[] = [
  // 0 intro: the finished wing
  { cam: [1.7, 0.8, 2.5], look: [-0.38, 0.12, 0.26], show: ALL, explode: 0, tire: 0, wire: 0, ring: -1 },
  // 1 airfoil: side-on, one element
  stage(0, { cam: [2.55, 0.22, 0.25], look: [0, 0.12, 0], show: ['primary'], explode: 0, tire: 0, wire: 0 }),
  // 2 flap
  stage(1, { cam: [2.35, 0.38, 0.75], look: [0, 0.14, 0], show: ['primary', 'secondary'], explode: 0, tire: 0, wire: 0 }),
  // 3 M-loft: head-on
  stage(2, { cam: [0, 0.45, 2.6], look: [0, 0.12, 0], show: ['primary', 'secondary', 'center'], explode: 0, tire: 0, wire: 0 }),
  // 4 endplates: at the tip
  stage(3, { cam: [1.5, 0.5, 1.05], look: [0.65, 0.15, 0], show: ['primary', 'secondary', 'center', 'wall'], explode: 0, tire: 0, wire: 0 }),
  // 5 tire: from behind, wake striking it
  stage(4, { cam: [1.55, 1.65, 2.15], look: [0.3, 0.05, -0.4], show: ['primary', 'secondary', 'center', 'wall'], explode: 0, tire: 1, hit: 1, wire: 0 }),
  // 6 third element: wake lifts over
  stage(5, { cam: [2.3, 1.15, 1.45], look: [0.3, 0.12, -0.45], show: MAIN, explode: 0, tire: 1, wire: 0 }),
  // 7 full car: pull back high
  stage(6, { cam: [2.6, 1.8, 2.6], look: [0, 0.1, -0.3], show: MAIN, explode: 0, tire: 1, wire: 0 }),
  // 8 structure: top-down, as lines
  stage(7, { cam: [0.02, 2.55, 0.55], look: [0, 0, 0], show: MAIN, explode: 0, tire: 0, wire: 1 }),
  // 9 surface to solid
  stage(8, { cam: [1.45, 0.95, 1.95], look: [0, 0.14, 0], show: ALL, explode: 0, tire: 0, wire: 0 }),
  // 10 designed for the shop: open it up
  stage(9, { cam: [1.25, 0.85, 1.95], look: [0, 0.2, 0], show: ALL, explode: 0.45, tire: 0, wire: 0 }),
  // 11 revisions
  stage(10, { cam: [-1.45, 0.95, 1.7], look: [0, 0.2, 0], show: ALL, explode: 0.6, tire: 0, wire: 0 }),
  // 12 final
  stage(11, { cam: [1.5, 0.75, 2.15], look: [0, 0.14, 0], show: ALL, explode: 0, tire: 0, wire: 0 }),
  // 13 build intro: burst
  { cam: [0, 1.15, 4.2], look: [0, 0.28, 0], show: ALL, explode: 1, tire: 0, wire: 0, ring: 0 },
  // 14.. build steps: photo ring turns to each step
  ...buildSteps.map((_, i): Key => ({ cam: [0, 1.0, 4.1], look: [0, 0.3, 0], show: ALL, explode: 1, tire: 0, wire: 0, ring: i })),
  // last: reassembled, finale
  { cam: [-2.3, 1.05, 2.9], look: [0, 0.14, 0], show: ALL, explode: 0, tire: 0, wire: 0, ring: -1 },
]

// shared, mutated by the scroll listener and read every frame (no React renders)
export const timeline = { u: 0 }
