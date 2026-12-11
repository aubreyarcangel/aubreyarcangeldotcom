import * as T from 'three'
import type { Game } from './rules.ts'
import { floors } from './universe.ts'
import { sheet } from './atlas.ts'

// The plant uses the same one-meter module and horizontal FOV as the wall
// pass. The depth-only shell hides the services behind closed walls.
export function plant() {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) return
  const r = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(45, 1, 0.035, 21)
  const sky = new T.HemisphereLight(0xddeeff, 0x344d76, 1.8)
  const key = new T.DirectionalLight(0xffe6bd, 2.1)
  key.position.set(-3, -2, 1)
  const lamp = new T.PointLight(0x55eaff, 1.3, 3, 2)
  scene.add(sky, key, lamp)
  const shell = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ colorWrite: false }), 2800)
  shell.renderOrder = -1
  const metal = new T.MeshPhongMaterial({ specular: 0xb3d7f5, shininess: 28 })
  const beams = new T.InstancedMesh(new T.BoxGeometry(), metal, 16000)
  const bulbs = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 8000)
  const pipe = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 10), metal, 6000)
  const batches = [shell, beams, bulbs, pipe]
  for (const obj of batches) {
    obj.frustumCulled = false
    scene.add(obj)
  }
  const mat = new T.Matrix4(),
    rot = new T.Matrix4(),
    color = new T.Color()
  const signs = floors.map((f, i) => {
    const c = sheet(512)
    c.canvas.height = 88
    c.scale(1, 88 / 512)
    c.fillStyle = '#071324'
    c.fillRect(0, 0, 512, 512)
    c.fillStyle = f.color
    c.fillRect(0, 0, 70, 512)
    c.fillStyle = '#051829'
    c.font = '900 80px Arial'
    c.textAlign = 'center'
    c.save()
    c.scale(1, 4.2)
    c.fillText('0' + (i + 1), 35, 88, 60)
    c.restore()
    c.fillStyle = '#ffffff'
    c.font = '900 49px Arial'
    c.scale(1, 5)
    c.fillText(['COLD AISLE   ↑', 'ASSEMBLY   ↑', 'ON CALL   ↑'][i], 290, 68, 388)
    const tex = new T.CanvasTexture(c.canvas)
    tex.colorSpace = T.SRGBColorSpace
    const sign = new T.Mesh(new T.PlaneGeometry(1.34, 0.215), new T.MeshBasicMaterial({ map: tex }))
    scene.add(sign)
    return sign
  })
  const box = (
    b: typeof beams,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    axis = 0,
  ) => {
    const i = b.count++
    mat.makeScale(w, h, d)
    if (axis) mat.premultiply(axis === 1 ? rot.makeRotationX(Math.PI / 2) : rot.makeRotationZ(Math.PI / 2))
    mat.setPosition(x, y, z)
    b.setMatrixAt(i, mat)
    if (b !== shell) b.setColorAt(i, color.set(tint))
  }
  function build(g: Game, idx: number) {
    for (const b of batches) b.count = 0
    const { level: l, player: p } = g,
      n = l.size,
      tint = floors[idx].color
    const steel = '#374354',
      black = '#111a29'
    const left = Math.max(1, Math.floor(p.x) - 15),
      right = Math.min(n - 2, Math.floor(p.x) + 15)
    const front = Math.max(1, Math.floor(p.y) - 15),
      back = Math.min(n - 2, Math.floor(p.y) + 15)
    for (let z = front; z <= back; z++)
      for (let x = left; x <= right; x++) {
        const q = x + n * z,
          X = x + 0.5,
          Z = z + 0.5
        if (l.walls[q]) {
          const moving=g.pushwall
          if(moving&&Math.abs(x-moving.x)+Math.abs(z-moving.y)<=2)continue
          box(shell, X, 0.5, Z, 0.998, 1, 0.998, black)
          for (const side of [-1, 1]) {
            if (!l.walls[q + n * side]) {
              const face = Z + side * 0.516
              box(beams, X, 0.066, face, 1, 0.125, 0.035, steel)
              box(bulbs, X, 0.09, face + side * 0.019, 0.83, 0.012, 0.005, tint)
              box(beams, X - 0.462, 0.5, face, 0.07, 1, 0.055, black)
              box(beams, X - 0.458, 0.5, face + side * 0.033, 0.023, 0.96, 0.018, steel)
              box(pipe, X, 0.945, face, 0.043, 1, 0.043, steel, 2)
            }
            if (!l.walls[q + side]) {
              const face = X + side * 0.516
              box(beams, face, 0.063, Z, 0.035, 0.12, 1, steel)
              box(bulbs, face + side * 0.019, 0.087, Z, 0.006, 0.011, 0.86, tint)
              box(beams, face, 0.5, Z - 0.46, 0.064, 1, 0.055, black)
              box(pipe, face, 0.946, Z, 0.04, 1, 0.04, steel, 1)
            }
          }
          continue
        }
        const door = g.doors[l.doorAt[q]]
        if (door) {
          const t = door.steps / 64
          box(
            shell,
            X + (door.vertical ? 0 : t),
            0.5,
            Z + (door.vertical ? t : 0),
            door.vertical ? 0.016 : 1,
            1,
            door.vertical ? 1 : 0.016,
            black,
          )
          continue
        }
        if (x % 2 === 0) {
          box(pipe, x + 0.08, 0.955, Z, 0.041, 1, 0.041, steel, 1)
          box(pipe, x + 0.18, 0.964, Z, 0.031, 1, 0.031, idx === 0 ? '#db6227' : tint, 1)
          box(beams, x + 0.13, 0.917, Z, 0.21, 0.02, 0.052, black)
        }
        if (z % 3 === 0) {
          box(beams, X, 0.947, z + 0.13, 1, 0.102, 0.103, black)
          box(beams, X, 0.908, z + 0.13, 0.97, 0.051, 0.126, steel)
          box(bulbs, X, 0.881, z + 0.13, 0.68, 0.012, 0.062, tint)
        }
      }
    const sx = l.start.x,
      sz = l.start.y - 3.6
    signs.forEach((s, i) => {
      s.visible = i === idx
      s.position.set(sx, 0.855, sz + 0.032)
    })
    box(beams, sx, 0.855, sz, 1.38, 0.237, 0.05, black)
    for (const dx of [-0.65, 0.65]) box(beams, sx + dx, 0.96, sz, 0.028, 0.16, 0.035, steel)
    box(bulbs, sx, 0.732, sz, 1.34, 0.008, 0.034, tint)
    lamp.color.set(tint)
    for (const b of batches) {
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) b.instanceColor.needsUpdate = true
    }
  }
  let prev = ''
  return (ctx: CanvasRenderingContext2D, g: Game, idx: number) => {
    if (gl.isContextLost()) {
      prev = ''
      return
    }
    const { width: w, height: h } = ctx.canvas
    const p = g.player
    const code = [idx, p.x | 0, p.y | 0, ...g.doors.map((d) => d.steps)].join(',')
    if (g.pushwall || code !== prev) {
      build(g, idx)
      prev = g.pushwall ? "" : code
    }
    if (canvas.width !== w || canvas.height !== h) {
      r.setSize(w, h, false)
      cam.aspect = w / h
      cam.fov = (2 * Math.atan((0.66 * h) / w) * 180) / Math.PI
      cam.updateProjectionMatrix()
    }
    cam.position.set(p.x, 0.5, p.y)
    cam.lookAt(p.x + Math.cos(p.angle), 0.5, p.y + Math.sin(p.angle))
    lamp.position.set(p.x, 0.42, p.y)
    r.render(scene, cam)
    ctx.drawImage(canvas, 0, 0)
  }
}
