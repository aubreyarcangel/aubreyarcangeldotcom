/**
 * Draws a `Game` into a 320x200 frame: raycast walls and doors, z-buffered
 * sprites, the status bar and in-canvas panels. One ImageData is reused for
 * every frame; nothing large is allocated after `createRenderer`.
 */
import { KEY_COLORS, getArt, measure, pack, raised, sunken, surface, text, textCentered, blit, fillRect, F3, F5 } from './art.ts'
import type { Art, Surface } from './art.ts'
import { WALL, playSeconds } from './rules.ts'
import type { Game, KeyId } from './rules.ts'

export const SCREEN_W = 320
export const SCREEN_H = 200
export const VIEW_H = 160
const STATUS_H = SCREEN_H - VIEW_H
/** Camera plane half-width: about 66 degrees across. */
const PLANE = 0.66
/** Pixels per tile at distance 1, horizontally and vertically, so a tile projects as a cube (~242). */
const PROJ = SCREEN_W / 2 / PLANE
const MAX_STEPS = 128

const CEILING = pack('#1c2028')
const FLOOR = pack('#3e444e')
const DIM = pack('#000018')

/** Multiply a packed pixel's RGB by s/256. */
const shadePx = (c: number, s: number) =>
  (0xff000000 | ((((c >>> 16) & 0xff) * s) >> 8) << 16 | ((((c >>> 8) & 0xff) * s) >> 8) << 8 | (((c & 0xff) * s) >> 8)) >>> 0

export type Overlay =
  | { kind: 'none' }
  | { kind: 'paused'; touch: boolean }
  | { kind: 'complete'; touch: boolean }

export interface Renderer {
  draw(game: Game, overlay: Overlay): void
}

export function createRenderer(ctx: CanvasRenderingContext2D): Renderer {
  const art = getArt()
  const image = ctx.createImageData(SCREEN_W, SCREEN_H)
  const frame: Surface = { w: SCREEN_W, h: SCREEN_H, px: new Uint32Array(image.data.buffer) }
  const status = surface(SCREEN_W, STATUS_H)
  const zbuf = new Float64Array(SCREEN_W)
  let order = new Int32Array(8)
  let depth = new Float64Array(8)
  let statusKey = ''

  const draw = (game: Game, overlay: Overlay) => {
    castWalls(frame, game, art, zbuf)
    if (game.entities.length > order.length) {
      order = new Int32Array(game.entities.length * 2)
      depth = new Float64Array(game.entities.length * 2)
    }
    drawSprites(frame, game, art, zbuf, order, depth)
    const key = `${+game.player.keys.approval}${+game.player.keys.api}|${game.message}`
    if (key !== statusKey) {
      statusKey = key
      drawStatus(status, game, art)
    }
    frame.px.set(status.px, VIEW_H * SCREEN_W)
    if (overlay.kind === 'paused') drawPaused(frame, overlay.touch)
    else if (overlay.kind === 'complete') drawComplete(frame, game, overlay.touch)
    ctx.putImageData(image, 0, 0)
  }
  return { draw }
}

// ---------------------------------------------------------------- walls and doors

function castWalls(frame: Surface, game: Game, art: Art, zbuf: Float64Array): void {
  const px = frame.px
  const half = (VIEW_H / 2) * SCREEN_W
  px.fill(CEILING, 0, half)
  px.fill(FLOOR, half, VIEW_H * SCREEN_W)

  const lv = game.level
  const n = lv.size
  const p = game.player
  const posX = p.x
  const posY = p.y
  const dirX = Math.cos(p.angle)
  const dirY = Math.sin(p.angle)
  const planeX = -dirY * PLANE
  const planeY = dirX * PLANE

  for (let x = 0; x < SCREEN_W; x++) {
    const cam = (2 * (x + 0.5)) / SCREEN_W - 1
    const rx = dirX + planeX * cam
    const ry = dirY + planeY * cam
    let mx = Math.floor(posX)
    let my = Math.floor(posY)
    const ddx = rx === 0 ? 1e30 : Math.abs(1 / rx)
    const ddy = ry === 0 ? 1e30 : Math.abs(1 / ry)
    const sx = rx < 0 ? -1 : 1
    const sy = ry < 0 ? -1 : 1
    let sdx = (rx < 0 ? posX - mx : mx + 1 - posX) * ddx
    let sdy = (ry < 0 ? posY - my : my + 1 - posY) * ddy

    let tex: Surface = art.walls[WALL.panel]
    let dist = 64
    let u = 0
    let dark = false
    for (let step = 0; step < MAX_STEPS; step++) {
      let entry: number
      let side: number
      if (sdx < sdy) {
        entry = sdx
        sdx += ddx
        mx += sx
        side = 0
      } else {
        entry = sdy
        sdy += ddy
        my += sy
        side = 1
      }
      if (mx < 0 || my < 0 || mx >= n || my >= n) {
        dist = entry
        break
      }
      const i = my * n + mx
      const w = lv.walls[i]
      if (w) {
        dist = entry
        dark = side === 1
        // The face of a wall seen from inside a door's tile is the jamb.
        const prev = side === 0 ? i - sx : i - sy * n
        if (lv.doorAt[prev] >= 0) tex = art.jamb
        else if (w === WALL.deploy && game.exitOn) tex = art.deployOn
        else tex = art.walls[w]
        let wx = side === 0 ? posY + dist * ry : posX + dist * rx
        wx -= Math.floor(wx)
        u = (side === 0 && rx < 0) || (side === 1 && ry > 0) ? 1 - wx : wx
        break
      }
      const di = lv.doorAt[i]
      if (di < 0) continue
      // Doors sit across the middle of their tile and slide sideways.
      const d = game.doors[di]
      const exit = sdx < sdy ? sdx : sdy
      const t = d.vertical ? (rx === 0 ? -1 : (mx + 0.5 - posX) / rx) : ry === 0 ? -1 : (my + 0.5 - posY) / ry
      if (t < entry || t > exit) continue
      let f = d.vertical ? posY + t * ry - my : posX + t * rx - mx
      const open = d.steps / 64
      if (f < open) continue
      f -= open
      dist = t
      dark = !d.vertical
      tex = d.lock === 'approval' ? art.doors.approval : d.lock === 'api' ? art.doors.api : art.doors.plain
      u = (d.vertical && rx < 0) || (!d.vertical && ry > 0) ? 1 - f : f
      break
    }

    zbuf[x] = dist
    const lh = PROJ / dist
    const top = (VIEW_H - lh) / 2
    let tx = Math.floor(u * 64)
    if (tx > 63) tx = 63
    else if (tx < 0) tx = 0
    const s = ((dark ? 0.7 : 1) * Math.max(0.45, 1 - dist / 16) * 256) | 0
    const y0 = Math.max(0, Math.floor(top))
    const y1 = Math.min(VIEW_H, Math.ceil(top + lh))
    const step = 64 / lh
    let ty = (y0 + 0.5 - top) * step
    const tp = tex.px
    for (let y = y0; y < y1; y++, ty += step) {
      const t = ty < 0 ? 0 : ty > 63 ? 63 : ty | 0
      px[y * SCREEN_W + x] = shadePx(tp[t * 64 + tx], s)
    }
  }
}

// ---------------------------------------------------------------- sprites

function spriteFor(game: Game, i: number, art: Art): Surface | null {
  const e = game.entities[i]
  if (!e.active) return null
  return e.kind === 'key' ? art.keys[e.key] : null
}

function drawSprites(
  frame: Surface,
  game: Game,
  art: Art,
  zbuf: Float64Array,
  order: Int32Array,
  depth: Float64Array,
): void {
  const p = game.player
  const dirX = Math.cos(p.angle)
  const dirY = Math.sin(p.angle)
  const planeX = -dirY * PLANE
  const planeY = dirX * PLANE
  const inv = 1 / (planeX * dirY - dirX * planeY)

  // Far to near, insertion-sorted in place (the list is short).
  let count = 0
  for (let i = 0; i < game.entities.length; i++) {
    if (!spriteFor(game, i, art)) continue
    const e = game.entities[i]
    const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2
    let j = count++
    while (j > 0 && depth[j - 1] < d) {
      depth[j] = depth[j - 1]
      order[j] = order[j - 1]
      j--
    }
    depth[j] = d
    order[j] = i
  }

  const px = frame.px
  for (let k = 0; k < count; k++) {
    const e = game.entities[order[k]]
    const spr = spriteFor(game, order[k], art)!
    const ox = e.x - p.x
    const oy = e.y - p.y
    const tX = inv * (dirY * ox - dirX * oy)
    const tY = inv * (-planeY * ox + planeX * oy)
    if (tY <= 0.2) continue
    const screenX = (SCREEN_W / 2) * (1 + tX / tY)
    const size = PROJ / tY
    const top = (VIEW_H - size) / 2
    const left = screenX - size / 2
    const s = (Math.max(0.5, 1 - tY / 16) * 256) | 0
    const x0 = Math.max(0, Math.floor(left))
    const x1 = Math.min(SCREEN_W, Math.ceil(left + size))
    const y0 = Math.max(0, Math.floor(top))
    const y1 = Math.min(VIEW_H, Math.ceil(top + size))
    for (let x = x0; x < x1; x++) {
      if (tY >= zbuf[x]) continue
      const u = Math.floor(((x + 0.5 - left) * 64) / size)
      if (u < 0 || u > 63) continue
      for (let y = y0; y < y1; y++) {
        const v = Math.floor(((y + 0.5 - top) * 64) / size)
        if (v < 0 || v > 63) continue
        const c = spr.px[v * 64 + u]
        if (c) px[y * SCREEN_W + x] = shadePx(c, s)
      }
    }
  }
}

// ---------------------------------------------------------------- status bar

/** Placeholder values until scoring arrives in a later slice. */
const FIELDS: [label: string, width: number, value: string, color?: string][] = [
  ['FLOOR', 30, '1'],
  ['TOKENS', 46, '8'],
  ['CONTEXT', 54, '100%', '#6af08a'],
  ['FACE', 36, ''],
  ['GPUS', 30, '0'],
  ['COST', 70, '$0.00'],
  ['KEYS', 46, ''],
]
const NEUTRAL_MOOD = 2
const KEY_ORDER: KeyId[] = ['approval', 'api']

function drawStatus(s: Surface, game: Game, art: Art): void {
  fillRect(s, 0, 0, SCREEN_W, STATUS_H, pack('#c0c0c0'))
  fillRect(s, 0, 0, SCREEN_W, 1, pack('#ffffff'))
  fillRect(s, 0, STATUS_H - 1, SCREEN_W, 1, pack('#808080'))
  let x = 1
  for (const [label, w, value, color] of FIELDS) {
    raised(s, x, 3, w, 35)
    if (label === 'FACE') {
      sunken(s, x + 1, 4, w - 2, 33, '#0b6e6e')
      blit(s, art.faces[NEUTRAL_MOOD], x + 2, 5)
    } else {
      textCentered(s, label, x + w / 2, 5, '#202020', { font: F3 })
      sunken(s, x + 2, 12, w - 4, 24, '#14171c')
      if (label === 'KEYS') {
        KEY_ORDER.forEach((k, i) => {
          const kx = x + 4 + i * 20
          sunken(s, kx, 14, 18, 20, game.player.keys[k] ? '#2a2e38' : '#1a1d24')
          if (game.player.keys[k]) blit(s, art.miniKeys[k], kx + 4, 18)
          else fillRect(s, kx + 8, 23, 2, 2, pack(KEY_COLORS[k]))
        })
      } else {
        const tw = measure(value, F5, 2, 1)
        const tx = x + 2 + Math.max(0, Math.floor((w - 4 - tw - 1) / 2))
        text(s, value, tx + 1, 18, '#000000', { scale: 2, gap: 1 })
        text(s, value, tx, 17, color ?? '#ffd24a', { scale: 2, gap: 1 })
      }
    }
    x += w + 1
  }
  if (game.message) {
    // Over FLOOR, TOKENS and CONTEXT, like a status line.
    const w = 30 + 46 + 54 + 2
    sunken(s, 2, 4, w - 2, 33, '#14171c')
    textCentered(s, game.message, 2 + (w - 2) / 2, 17, '#ffd24a', { font: F5 })
  }
}

// ---------------------------------------------------------------- panels

/** Darken every other pixel of the 3D view (a dithered scrim). */
function scrim(frame: Surface): void {
  const px = frame.px
  for (let y = 0; y < VIEW_H; y++) for (let x = y & 1; x < SCREEN_W; x += 2) px[y * SCREEN_W + x] = DIM
}

function dialog(frame: Surface, x: number, y: number, w: number, h: number, title: string): void {
  fillRect(frame, x - 1, y - 1, w + 2, h + 2, pack('#000000'))
  raised(frame, x, y, w, h)
  fillRect(frame, x + 3, y + 3, w - 6, 11, pack('#14209a'))
  text(frame, title, x + 6, y + 5, '#ffffff', { font: F5 })
}

function drawPaused(frame: Surface, touch: boolean): void {
  scrim(frame)
  const w = 150
  const h = 52
  const x = (SCREEN_W - w) / 2
  const y = (VIEW_H - h) / 2
  dialog(frame, x, y, w, h, 'SLOP 3D')
  textCentered(frame, 'PAUSED', SCREEN_W / 2, y + 20, '#000000', { scale: 2, gap: 2 })
  textCentered(frame, touch ? 'TAP TO RESUME' : 'CLICK TO RESUME', SCREEN_W / 2, y + 40, '#404040', { font: F3 })
}

function drawComplete(frame: Surface, game: Game, touch: boolean): void {
  scrim(frame)
  const w = 200
  const h = 84
  const x = (SCREEN_W - w) / 2
  const y = (VIEW_H - h) / 2
  dialog(frame, x, y, w, h, 'FLOOR 1 COMPLETE')
  textCentered(frame, 'DEPLOYED.', SCREEN_W / 2, y + 22, '#1a6a2a', { scale: 2, gap: 2 })
  const secs = Math.floor(playSeconds(game))
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  text(frame, 'TIME', x + 30, y + 44, '#000000')
  text(frame, time, x + w - 30 - measure(time), y + 44, '#000000')
  for (let dx = x + 30; dx < x + w - 30; dx += 2) frame.px[(y + 54) * SCREEN_W + dx] = pack('#a8a8a8')
  textCentered(frame, touch ? 'TAP TO PLAY AGAIN' : 'PRESS SPACE TO PLAY AGAIN', SCREEN_W / 2, y + 66, '#404040', { font: F3 })
}
