import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
export const ink = 0x131f2b,
  steel = 0x527087,
  pearl = 0xe2e1cb,
  amber = 0xff6621,
  cyan = 0x66ffec
export function canvas(w: number, h: number) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return el.getContext('2d')!
}
export function texture(el: HTMLCanvasElement) {
  const map = new T.CanvasTexture(el)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 2
  return map
}
export function plaque(title: string, line: string, accent: string, background = '#081421') {
  const c = canvas(512, 160)
  c.fillStyle = background
  c.fillRect(0, 0, 512, 160)
  c.fillStyle = accent
  c.fillRect(0, 0, 11, 160)
  c.font = '900 65px Arial'
  c.fillText(title, 32, 83, 455)
  c.font = 'bold 30px monospace'
  c.fillStyle = 'white'
  c.fillText(line, 34, 130, 449)
  return c.canvas
}
const cube = new T.BoxGeometry(),
  round = new RoundedBoxGeometry(1, 1, 1, 1, 0.105)
const tube = new T.CylinderGeometry(0.5, 0.5, 1, 12),
  orb = new T.SphereGeometry(0.5, 14, 10)
const ring = new T.TorusGeometry(0.43, 0.07, 7, 32),
  quad = new T.PlaneGeometry()
const lit = new T.MeshPhongMaterial({ specular: 0x7891a2, shininess: 44 })
const unlit = new T.MeshBasicMaterial()
const paint = new T.Color()
const at = new T.Vector3(),
  scale = new T.Vector3(),
  axis = new T.Vector3(0, 1, 0)
const quat = new T.Quaternion(),
  angles = new T.Euler()
type Batch = T.InstancedMesh
// All models share geometry. A local transform stack lets joints and their
// attachments move as one while submitting a single draw per material.
export class Parts {
  scene: T.Scene
  stacks = Array.from({ length: 16 }, () => new T.Matrix4())
  depth = 0
  batches: Batch[] = []
  cards = new Map<HTMLCanvasElement, Batch>()
  box: Batch
  soft: Batch
  pipe: Batch
  ball: Batch
  hoop: Batch
  mist: Batch
  shade: Batch
  neon: Batch
  constructor(scene: T.Scene, sz = 1) {
    this.scene = scene
    const c = canvas(96, 96)
    const falloff = c.createRadialGradient(48, 48, 0, 48, 48, 48)
    falloff.addColorStop(0, '#fff')
    falloff.addColorStop(0.48, '#ffffff77')
    falloff.addColorStop(1, '#ffffff00')
    c.fillStyle = falloff
    c.fillRect(0, 0, 96, 96)
    const map = texture(c.canvas)
    this.mist = this.batch(
      quad,
      new T.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        opacity: 0.18,
      }),
      500,
    )
    this.shade = this.batch(
      quad,
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.91 }),
      200,
    )
    this.box = this.batch(cube, lit, 3200 * sz)
    this.soft = this.batch(round, lit, 240 * sz)
    this.pipe = this.batch(tube, lit, 640 * sz)
    this.ball = this.batch(orb, lit, 220 * sz)
    this.hoop = this.batch(ring, lit, 80 * sz)
    this.neon = this.batch(cube, unlit, 1800 * sz)
  }
  batch(geo: T.BufferGeometry, mat: T.Material, n: number) {
    const b = new T.InstancedMesh(geo, mat, n)
    b.count = 0
    b.frustumCulled = false
    this.scene.add(b)
    this.batches.push(b)
    return b
  }
  begin() {
    this.depth = 0
    for (const b of this.batches) b.count = 0
  }
  end() {
    for (const b of this.batches) {
      b.visible = b.count > 0
      if (!b.visible) continue
      for (const [attr, stride] of [
        [b.instanceMatrix, 16],
        [b.instanceColor, 3],
      ] as const) {
        if (!attr) continue
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, b.count * stride)
        attr.needsUpdate = true
      }
    }
  }
  group(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) {
    const m = this.stacks[++this.depth]
    m.compose(at.set(x, y, z), quat.setFromEuler(angles.set(rx, ry, rz, 'YXZ')), scale.setScalar(s)).premultiply(
      this.stacks[this.depth - 1],
    )
  }
  pop() {
    this.depth--
  }
  put(
    b: Batch,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    if (b.count >= b.instanceMatrix.count) return
    const m = this.stacks[this.depth + 1]
    m.compose(at.set(x, y, z), quat.setFromEuler(angles.set(rx, ry, rz)), scale.set(w, h, d)).premultiply(
      this.stacks[this.depth],
    )
    b.setMatrixAt(b.count, m)
    b.setColorAt(b.count++, paint.setHex(color))
  }
  rod(col: number, x: number, y: number, z: number, a: number, b: number, c: number, r: number) {
    if (this.pipe.count >= this.pipe.instanceMatrix.count) return
    const length = at.set(a - x, b - y, c - z).length()
    quat.setFromUnitVectors(axis, at.normalize())
    const m = this.stacks[this.depth + 1]
    m.compose(at.set((x + a) / 2, (y + b) / 2, (z + c) / 2), quat, scale.set(r, length, r)).premultiply(
      this.stacks[this.depth],
    )
    this.pipe.setMatrixAt(this.pipe.count, m)
    this.pipe.setColorAt(this.pipe.count++, paint.setHex(col))
  }
  card(image: HTMLCanvasElement, x: number, y: number, z: number, w: number, h: number, rx = 0, ry = 0, rz = 0) {
    let b = this.cards.get(image)
    if (!b) {
      const mat = new T.MeshBasicMaterial({ map: texture(image), alphaTest: 0.35 })
      b = this.batch(quad, mat, 400)
      this.cards.set(image, b)
    }
    this.put(b, 0xffffff, x, y, z, w, h, 1, rx, ry, rz)
  }
  refresh(image: HTMLCanvasElement) {
    const b = this.cards.get(image)
    if (b) (b.material as T.MeshBasicMaterial).map!.needsUpdate = true
  }
}
