import { Parts, plaque, ink, steel, pearl, cyan, amber, canvas } from './geometry.ts'
import { rooms } from './atlas.ts'
import { skin } from './decor.ts'
import { PUSH_TICS, WALL } from './rules.ts'
import type { Game } from './rules.ts'

export function facility(b: Parts) {
  const entry = plaque('THE HARNESS', '01   /   COLD AISLE    ↑', '#72ffed')
  const signs = [
    plaque('ACCESS', 'USE TO OPEN', '#67ffec'),
    plaque('APPROVAL', 'KEY REQUIRED', '#ffa34f'),
    plaque('API KEY', 'AUTH REQUIRED', '#ff697a'),
    plaque('DEPLOY', 'PUSH TO SHIP', '#ffd061'),
    plaque('LIVE', 'DEPLOYED', '#67ffec'),
  ]
  const status = plaque('∞  SLOP SYSTEMS', 'CAMPUS    /    NIGHT SHIFT', '#f7fbff')
  const path = canvas(512, 512)
  path.strokeStyle = 'white'
  path.lineWidth = 32
  path.beginPath()
  path.moveTo(81, 309)
  path.lineTo(256, 170)
  path.lineTo(431, 309)
  path.stroke()
  const dark = 0x091425
  function robot(t: number) {
    const a = Math.sin(t * 1.4) * 0.47
    b.put(b.pipe, ink, 0, -0.025, 0, 0.23, 0.11, 0.23)
    b.put(b.pipe, amber, 0, -0.086, 0, 0.185, 0.04, 0.185)
    b.group(0, -0.12, 0, 0, t * 0.6)
    const x = 0.32 * Math.cos(a),
      y = -0.24 + 0.18 * Math.sin(a)
    b.rod(amber, 0, 0, 0, x, y, 0, 0.095)
    b.rod(steel, 0, -0.06, 0, x, y - 0.07, 0, 0.026)
    b.put(b.pipe, ink, x, y, 0, 0.132, 0.16, 0.132, Math.PI / 2)
    b.rod(pearl, x, y, 0, x - 0.17, -0.52, 0, 0.071)
    b.put(b.box, ink, x - 0.17, -0.55, 0, 0.135, 0.076, 0.135)
    for (const s of [-1, 1]) b.put(b.box, amber, x - 0.17 + s * 0.07, -0.61, 0, 0.025, 0.12, 0.042, 0, 0, s * a * 0.4)
    b.put(b.neon, cyan, x - 0.17, -0.596, 0, 0.076, 0.015, 0.076)
    b.pop()
  }
  function face(id: number, x: number, y: number, r: number, t: number) {
    const screen = skin(0, x, y, id)
    const rack = id === WALL.rack || id === WALL.vault
    const crate = id === WALL.crate || id === WALL.conveyor
    b.put(b.box, dark, 0, 0.84, -0.058, 1, 1.68, 0.11)
    b.card(screen?.canvas ?? rooms[rack ? 0 : crate ? 2 : 3], 0, 0.78, 0.003, 0.968, 1.36)
    b.put(b.box, ink, 0, 0.068, 0.022, 1, 0.135, 0.06)
    b.put(b.neon, crate ? amber : cyan, 0, 0.111, 0.056, 0.88, 0.009, 0.012)
    b.put(b.box, steel, -0.477, 0.8, 0.032, 0.045, 1.58, 0.082)
    b.put(b.box, ink, 0, 1.49, 0.048, 1, 0.17, 0.12)
    b.put(b.neon, cyan, 0, 1.424, 0.111, 0.72, 0.011, 0.008)
    if (r > 8) return
    if (id === WALL.deploy) {
      b.put(b.soft, amber, 0, 0.75, 0.073, 0.64, 0.69, 0.139)
      b.card(signs[3], 0, 0.91, 0.146, 0.54, 0.19)
      b.put(b.box, ink, 0, 0.61, 0.15, 0.36, 0.24, 0.05)
      b.put(b.neon, 0xff4620, 0, 0.61, 0.188, 0.24, 0.132, 0.075)
    } else if (rack && !screen) {
      for (let j = 0; j < 8; j++) {
        const h = 0.211 + j * 0.148
        b.put(b.box, steel, 0, h, 0.043, 0.91, 0.019, 0.081)
        b.put(b.box, ink, 0.325, h + 0.07, 0.036, 0.19, 0.106, 0.075)
        b.put(b.neon, (j + x) % 3 ? cyan : amber, 0.348, h + 0.07, 0.078, 0.058, 0.018, 0.012)
      }
      for (const i of [-1, 1]) b.rod(ink, i * 0.406, 0.14, 0.091, i * 0.406, 1.4, 0.091, 0.027)
    } else if (id === WALL.office || id === WALL.bay) {
      b.put(b.box, steel, 0, 0.44, 0.073, 0.94, 0.048, 0.185)
      b.put(b.soft, ink, 0, 0.646, 0.078, 0.5, 0.324, 0.068)
      b.card(status, 0, 0.65, 0.115, 0.456, 0.203)
      b.put(b.box, ink, 0, 0.478, 0.109, 0.4, 0.021, 0.094)
      b.put(b.neon, amber, 0, 0.49, 0.153, 0.3, 0.008, 0.006)
    } else if (crate) {
      for (let j = 0; j < 5; j++)
        b.put(b.pipe, steel, 0, 0.46, 0.014 + j * 0.034, 0.031, 0.88, 0.031, 0, 0, Math.PI / 2)
      b.put(b.box, amber, 0.32 * Math.sin(t), 0.553, 0.082, 0.18, 0.16, 0.15)
    }
  }
  return (g: Game, t: number, mask: Uint8Array) => {
    const p = g.player,
      l = g.level,
      n = l.size
    const dirX = Math.cos(p.angle),
      dirY = Math.sin(p.angle)
    const push = g.pushwall
    const covered = (x: number, z: number) => {
      if (!push) return false
      const k = Math.floor(push.tics / PUSH_TICS)
      return (
        (x === push.x + push.dx * k && z === push.y + push.dy * k) ||
        (x === push.x + push.dx * (k + 1) && z === push.y + push.dy * (k + 1))
      )
    }
    for (let z = Math.max(1, Math.floor(p.y) - 16); z <= Math.min(n - 2, p.y + 16); z++)
      for (let x = Math.max(1, Math.floor(p.x) - 16); x <= Math.min(n - 2, p.x + 16); x++) {
        if (!mask[z * n + x]) continue
        const X = x + 0.5,
          Z = z + 0.5,
          dx = X - p.x,
          dz = Z - p.y,
          r = Math.hypot(dx, dz)
        if (r > 16 || dx * dirX + dz * dirY < r * 0.68 - 1.6) continue
        const q = z * n + x,
          id = l.walls[q]
        if (id && !covered(x, z)) {
          for (const [i, j, ang] of [
            [0, 1, 0],
            [0, -1, Math.PI],
            [1, 0, Math.PI / 2],
            [-1, 0, -Math.PI / 2],
          ]) {
            if ((l.walls[q + i + j * n] && !covered(x + i, z + j)) || dx * i + dz * j > -0.46) continue
            b.group(X + i * 0.5, 0, Z + j * 0.5, 0, ang)
            face(id, x, z, r, t)
            b.pop()
          }
          continue
        }
        const door = g.doors[l.doorAt[q]]
        if (door) {
          b.group(X, 0, Z, 0, door.vertical ? -Math.PI / 2 : 0)
          b.put(b.box, ink, 0, 1.472, 0, 1, 0.465, 0.19)
          b.put(b.box, steel, door.steps / 64, 0.62, 0, 0.998, 1.24, 0.069)
          for (const side of [-1, 1]) {
            b.group(0, 0, 0, 0, side === 1 ? 0 : Math.PI)
            b.card(rooms[1], (side * door.steps) / 64, 0.62, 0.036, 1, 1.24)
            b.card(
              signs[door.lock === 'approval' ? 1 : door.lock === 'api' ? 2 : 0],
              (side * door.steps) / 64,
              0.762,
              0.041,
              0.73,
              0.22,
            )
            b.put(b.neon, door.lock ? amber : cyan, 0, 1.265, 0.102, 0.91, 0.023, 0.012)
            b.pop()
          }
          b.pop()
        }
        if (z % 2 === 0) {
          b.put(b.box, ink, X, 1.55, z + 0.1, 1, 0.15, 0.16)
          b.put(b.box, steel, X, 1.51, z + 0.1, 0.99, 0.06, 0.184)
          if (x % 2 === 0) {
            if (r < 8) {
              const angle = Math.atan2(-dx, -dz)
              b.put(b.mist, cyan, X, 1.45, Z, 1.26, 0.37, 1, 0, angle)
              b.put(b.mist, 0x57899b, X, 0.9, Z, 0.96, 1.69, 1, 0, angle)
            }
            b.put(b.box, steel, X, 1.599, Z, 0.58, 0.07, 0.41)
            b.put(b.neon, 0xdcffff, X, 1.552, Z, 0.53, 0.026, 0.352)
          }
        }
        if (x % 3 === 0) {
          b.put(b.pipe, steel, x + 0.15, 1.563, Z, 0.108, 1, 0.108, Math.PI / 2)
          b.put(b.pipe, amber, x + 0.275, 1.565, Z, 0.063, 1, 0.063, Math.PI / 2)
          b.put(b.box, ink, x + 0.206, 1.51, Z, 0.25, 0.044, 0.056)
        }
        if (r < 7 && x % 4 === 1 && z % 4 === 0) {
          for (let j = 0; j < 6; j++) {
            const fog = (0.14 * t + j * 0.167) % 1
            b.put(
              b.mist,
              0x667e92,
              X + 0.14 * Math.sin(t * 0.9 + j),
              0.12 + fog * 0.88,
              Z,
              0.15 + fog * 0.6,
              0.14 + fog * 0.52,
              1,
              0,
              Math.atan2(-dx, -dz),
              j + t * 0.23,
            )
          }
        }
        if (r < 7 && x % 4 === 0 && z % 6 === 0) {
          b.group(X, 1.51, Z)
          robot(t + x)
          b.pop()
        }
      }
    if (push) {
      const x = push.x + 0.5 + (push.dx * push.tics) / PUSH_TICS,
        z = push.y + 0.5 + (push.dy * push.tics) / PUSH_TICS
      b.put(b.box, ink, x, 0.825, z, 1, 1.65, 1)
      for (let i = 0; i < 4; i++) {
        b.group(x, 0, z, 0, (i * Math.PI) / 2)
        b.card(rooms[2], 0, 0.8, 0.501, 1, 1.6)
        b.pop()
      }
    }
    if (mask[53 * n + 6] && Math.abs(p.y - 54) < 9 && p.x < 14) {
      b.put(b.box, ink, 6.5, 1.34, 52.9, 1.67, 0.45, 0.095)
      b.card(entry, 6.5, 1.34, 52.951, 1.62, 0.426)
      b.put(b.neon, cyan, 6.5, 1.109, 52.9, 1.53, 0.012, 0.058)
      for (const side of [-1, 1]) b.put(b.pipe, steel, 6.5 + side * 0.69, 1.59, 52.9, 0.028, 0.2, 0.028)
      for (let j = 0; j < 3; j++) b.card(path.canvas, 6.5, 0.004, 54 + j * 0.52, 0.51, 0.42, -Math.PI / 2)
    }
  }
}
