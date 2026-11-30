/**
 * Draws a Slop 3D frame into a 320x200 pixel buffer: raycast walls and doors,
 * z-buffered world sprites, the held tool, full-view tint flashes, the HUD
 * (status bar, message, partner line, power-up timers) and in-canvas panels.
 *
 * The core (`createPainter`) paints into any 320x200 `Surface`, so it runs
 * headless; `createRenderer` is the thin canvas wrapper. The world geometry
 * comes from the game (`RenderWorld`, matched structurally); everything else
 * comes from `ViewExtras`, plain data the caller fills each frame. Nothing
 * large is allocated per frame.
 */
import { KEY_COLORS, getArt, measure, pack, raised, sunken, surface, fillRect, F3, F5 } from './art.ts'
import type { Art, Font, Surface } from './art.ts'
import { PUSH_TICS, WALL } from './rules.ts'

export const SCREEN_W = 320
export const SCREEN_H = 200
export const VIEW_H = 160
const STATUS_H = SCREEN_H - VIEW_H
/** Camera plane half-width: about 66 degrees across. */
const PLANE = 0.66
/** Pixels per tile at distance 1, horizontally and vertically, so a tile projects as a cube (~242). */
const PROJ = SCREEN_W / 2 / PLANE
const MAX_STEPS = 128
/** Sprites closer than this (in tiles, along the view) are skipped. */
const NEAR = 0.15
/** Walls are drawn as if at least this far away (in tiles), so a wall at distance 0 still fills its column. */
const MIN_WALL_DIST = 1e-3

const CEILING = pack('#1c2028')
const FLOOR = pack('#3e444e')
const DIM = pack('#000018')

/** Multiply a packed pixel's RGB by s/256. */
const shadePx = (c: number, s: number) =>
  (0xff000000 | ((((c >>> 16) & 0xff) * s) >> 8) << 16 | ((((c >>> 8) & 0xff) * s) >> 8) << 8 | (((c & 0xff) * s) >> 8)) >>> 0

/** Blend a packed pixel toward packed `t` by a/256. */
const blendPx = (c: number, t: number, a: number) => {
  const r = c & 0xff
  const g = (c >>> 8) & 0xff
  const b = (c >>> 16) & 0xff
  return (
    (0xff000000 |
      ((b + ((((t >>> 16) & 0xff) - b) * a >> 8)) << 16) |
      ((g + ((((t >>> 8) & 0xff) - g) * a >> 8)) << 8) |
      (r + (((t & 0xff) - r) * a >> 8))) >>>
    0
  )
}

// ---------------------------------------------------------------- view model

/** The game state the raycaster reads. `Game` from rules.ts satisfies it structurally. */
export interface RenderWorld {
  level: {
    size: number
    /** Wall id per tile (rules.WALL), 0 = open. */
    walls: ArrayLike<number>
    /** Door index per tile, or -1. */
    doorAt: ArrayLike<number>
  }
  doors: readonly { vertical: boolean; /** 0 closed .. 64 open */ steps: number; lock: 'approval' | 'api' | null }[]
  /** DEPLOY has been flipped: the exit wall lights up. */
  exitOn: boolean
  player: { x: number; y: number; angle: number }
  /**
   * The wall sliding right now, if any: the tile it started from, its
   * direction (a unit step on one axis) and how far it has moved, in tics
   * (PUSH_TICS a tile). `level.walls` marks every tile it spans (rules.ts
   * keeps it that way).
   */
  pushwall?: { x: number; y: number; dx: number; dy: number; tics: number } | null
}

/** One billboard in the world. */
export interface WorldSprite {
  /** Position in tiles (tile centers are at n + 0.5). */
  x: number
  y: number
  /**
   * The frame to draw. 64 pixels = one tile, standing on the floor: a 64x64
   * world sprite fills one tile from floor to ceiling, like the sprites.ts art.
   */
  surface: Surface
  /** 0..1 extra brightness for a hit flash. */
  flash?: number
}

export interface Hud {
  floor: number
  score: number
  tokens: number
  /** 0..100. The bar turns warning-colored under 25. */
  context: number
  gpus: number
  gpusTotal: number
  costCents: number
  keys: { approval: boolean; api: boolean }
  /** 32x32 pair-partner face (sprites.faces or art.faces). */
  face: Surface
  /** 24x12 icon of the active tool (sprites.tools[kind].icon). */
  toolIcon: Surface
  /** Capitals, at most 32 px in the 3x5 font with words squeezed (e.g. 'UNIT TEST', 'VERIFIER'); else 'TOOL'. */
  toolName: string
  /** Slots 1-4: which tools are owned. */
  ownedTools: readonly boolean[]
  /** 0-based active slot. */
  activeTool: number
  /** Shown on the floor-complete panel, e.g. 'MODEL: NUMBER ONE THIS WEEK'. */
  modelLine: string
  /** Transient status line, capitals, at most 28 characters; drawn at the top of the view. */
  message: string | null
  /** Pair-partner one-liner, at most 28 characters; drawn as a caption above the face. */
  partnerLine: string | null
  /** 0..1 remaining fraction; 0 = off. Drawn as small timers at the top left of the view. */
  powerups: { skill: number; sandbox: number }
}

export interface ViewExtras {
  /** In any order; sorted far to near here. */
  sprites: readonly WorldSprite[]
  /** TOOL_W x TOOL_H first-person tool frame, drawn bottom-center of the view, or null. */
  toolView: Surface | null
  /** Pixel offset for the tool: walk bob and recoil. Positive y moves it down. */
  toolBob?: { x: number; y: number }
  /** 0..1 warm red-orange tint over the view. */
  hurtFlash: number
  /** 0..1 pale gold tint over the view. */
  pickupFlash: number
  hud: Hud
}

export type Overlay =
  | { kind: 'none' }
  | { kind: 'paused'; touch: boolean }
  | { kind: 'complete'; touch: boolean; seconds: number }

/** Paints frames into a caller-owned 320x200 surface; keeps its own scratch buffers. */
export interface Painter {
  paint(frame: Surface, world: RenderWorld, extras: ViewExtras, overlay: Overlay): void
}

export interface Renderer {
  draw(world: RenderWorld, overlay: Overlay, extras?: ViewExtras): void
  /**
   * Paint straight into the 320x200 frame and show it. The frame still holds
   * the last picture, so `paint` can draw over it (a pause panel) or cover it
   * (a full screen).
   */
  present(paint: (frame: Surface) => void): void
}

/** A HUD with nothing to report, for callers that do not have one yet. */
export function blankHud(): Hud {
  const art = getArt()
  return {
    floor: 1,
    score: 0,
    tokens: 0,
    context: 100,
    gpus: 0,
    gpusTotal: 0,
    costCents: 0,
    keys: { approval: false, api: false },
    face: art.faces[2],
    toolIcon: surface(24, 12),
    toolName: 'TOOL',
    ownedTools: [true, false, false, false],
    activeTool: 0,
    modelLine: '',
    message: null,
    partnerLine: null,
    powerups: { skill: 0, sandbox: 0 },
  }
}

export function createPainter(): Painter {
  const art = getArt()
  const status = surface(SCREEN_W, STATUS_H)
  const zbuf = new Float64Array(SCREEN_W)
  const rowOff = new Int32Array(VIEW_H)
  let order = new Int32Array(64)
  let depth = new Float64Array(64)
  let side = new Float64Array(64)
  let statusKey = ''
  let statusFace: Surface | null = null
  let statusIcon: Surface | null = null

  const paint = (frame: Surface, world: RenderWorld, extras: ViewExtras, overlay: Overlay) => {
    castWalls(frame, world, art, zbuf)
    const n = extras.sprites.length
    if (n > order.length) {
      order = new Int32Array(n * 2)
      depth = new Float64Array(n * 2)
      side = new Float64Array(n * 2)
    }
    drawSprites(frame, world, extras.sprites, zbuf, order, depth, side, rowOff)
    if (extras.toolView) {
      const t = extras.toolView
      const bx = extras.toolBob ? Math.round(extras.toolBob.x) : 0
      const by = extras.toolBob ? Math.round(extras.toolBob.y) : 0
      blitClip(frame, t, ((SCREEN_W - t.w) >> 1) + bx, VIEW_H - t.h + by, VIEW_H)
    }
    if (extras.hurtFlash > 0) tintView(frame, HURT, Math.min(1, extras.hurtFlash) * 0.42)
    if (extras.pickupFlash > 0) tintView(frame, PICKUP, Math.min(1, extras.pickupFlash) * 0.28)

    const hud = extras.hud
    const rows = drawTimers(frame, hud.powerups)
    if (hud.message) drawMessage(frame, hud.message, rows)
    if (hud.partnerLine) drawPartnerLine(frame, hud.partnerLine)

    const key = statusSignature(hud)
    if (key !== statusKey || hud.face !== statusFace || hud.toolIcon !== statusIcon) {
      statusKey = key
      statusFace = hud.face
      statusIcon = hud.toolIcon
      drawStatus(status, hud, art)
    }
    frame.px.set(status.px, VIEW_H * SCREEN_W)
    if (overlay.kind === 'paused') drawPaused(frame, overlay.touch)
    else if (overlay.kind === 'complete') drawComplete(frame, hud, overlay.seconds, overlay.touch)
  }
  return { paint }
}

/**
 * The parts of a canvas 2D context the renderer uses. Structural, so this
 * module type-checks without the DOM library (the view tests import its types).
 */
export interface Context2D {
  createImageData(w: number, h: number): { data: Uint8ClampedArray }
  putImageData(image: { data: Uint8ClampedArray }, dx: number, dy: number): void
}

export function createRenderer(ctx: Context2D): Renderer {
  const painter = createPainter()
  const image = ctx.createImageData(SCREEN_W, SCREEN_H)
  const frame: Surface = { w: SCREEN_W, h: SCREEN_H, px: new Uint32Array(image.data.buffer) }
  let fallback: ViewExtras | null = null
  const draw = (world: RenderWorld, overlay: Overlay, extras?: ViewExtras) => {
    if (!extras) extras = fallback ??= { sprites: [], toolView: null, hurtFlash: 0, pickupFlash: 0, hud: blankHud() }
    painter.paint(frame, world, extras, overlay)
    ctx.putImageData(image, 0, 0)
  }
  const present = (paint: (frame: Surface) => void) => {
    paint(frame)
    ctx.putImageData(image, 0, 0)
  }
  return { draw, present }
}

// ---------------------------------------------------------------- walls and doors

function castWalls(frame: Surface, world: RenderWorld, art: Art, zbuf: Float64Array): void {
  const px = frame.px
  const half = (VIEW_H / 2) * SCREEN_W
  px.fill(CEILING, 0, half)
  px.fill(FLOOR, half, VIEW_H * SCREEN_W)

  const lv = world.level
  const n = lv.size
  const p = world.player
  const posX = p.x
  const posY = p.y
  const dirX = Math.cos(p.angle)
  const dirY = Math.sin(p.angle)
  const planeX = -dirY * PLANE
  const planeY = dirX * PLANE
  // A sliding wall is a one-tile block with its corner at (blockX, blockY),
  // `moved` tiles along from where it started, off the tile grid along its axis.
  const slide = world.pushwall ?? null
  const moved = slide ? slide.tics / PUSH_TICS : 0
  const blockX = slide ? slide.x + slide.dx * moved : 0
  const blockY = slide ? slide.y + slide.dy * moved : 0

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
      // This tile's place along the slide: 0 is where it started, -1 is off its
      // path. The block spans tiles floor(moved) and the next.
      let along = -1
      if (slide?.dx && my === slide.y) along = (mx - slide.x) * slide.dx
      else if (slide?.dy && mx === slide.x) along = (my - slide.y) * slide.dy
      if (w && slide && along >= 0 && along <= Math.floor(moved) + 1) {
        // A tile the sliding wall spans: hit the block itself (slab test), or
        // carry on through the part of the tile it has left, like a door.
        const t0x = rx === 0 ? (posX >= blockX && posX <= blockX + 1 ? -Infinity : Infinity) : Math.min((blockX - posX) / rx, (blockX + 1 - posX) / rx)
        const t1x = rx === 0 ? (posX >= blockX && posX <= blockX + 1 ? Infinity : -Infinity) : Math.max((blockX - posX) / rx, (blockX + 1 - posX) / rx)
        const t0y = ry === 0 ? (posY >= blockY && posY <= blockY + 1 ? -Infinity : Infinity) : Math.min((blockY - posY) / ry, (blockY + 1 - posY) / ry)
        const t1y = ry === 0 ? (posY >= blockY && posY <= blockY + 1 ? Infinity : -Infinity) : Math.max((blockY - posY) / ry, (blockY + 1 - posY) / ry)
        const t = Math.max(t0x, t0y)
        const exit = sdx < sdy ? sdx : sdy
        if (t > Math.min(t1x, t1y) || t < entry - 1e-9 || t > exit + 1e-9) continue
        dist = t
        side = t0x > t0y ? 0 : 1
        dark = side === 1
        tex = art.walls[w]
        const f = side === 0 ? posY + t * ry - blockY : posX + t * rx - blockX
        const wx = f < 0 ? 0 : f > 1 ? 1 : f
        u = (side === 0 && rx < 0) || (side === 1 && ry > 0) ? 1 - wx : wx
        break
      }
      if (w) {
        dist = entry
        dark = side === 1
        // The face of a wall seen from inside a door's tile is the jamb.
        const prev = side === 0 ? i - sx : i - sy * n
        if (lv.doorAt[prev] >= 0) tex = art.jamb
        else if (w === WALL.deploy && world.exitOn) tex = art.deployOn
        else tex = art.walls[w]
        let wx = side === 0 ? posY + dist * ry : posX + dist * rx
        wx -= Math.floor(wx)
        u = (side === 0 && rx < 0) || (side === 1 && ry > 0) ? 1 - wx : wx
        break
      }
      const di = lv.doorAt[i]
      if (di < 0) continue
      // Doors sit across the middle of their tile and slide sideways.
      const d = world.doors[di]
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

    if (!(dist > MIN_WALL_DIST)) dist = MIN_WALL_DIST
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

/**
 * Billboards, far to near, clipped per column against the wall z-buffer.
 * `order`, `depth` and `side` are scratch (at least sprites.length long);
 * `rowOff` holds one texture row offset per screen row.
 */
function drawSprites(
  frame: Surface,
  world: RenderWorld,
  sprites: readonly WorldSprite[],
  zbuf: Float64Array,
  order: Int32Array,
  depth: Float64Array,
  side: Float64Array,
  rowOff: Int32Array,
): void {
  const p = world.player
  const dirX = Math.cos(p.angle)
  const dirY = Math.sin(p.angle)
  const planeX = -dirY * PLANE
  const planeY = dirX * PLANE
  const inv = 1 / (planeX * dirY - dirX * planeY)

  // Camera space, then an insertion sort far to near (stable, and fine for a few dozen).
  let count = 0
  for (let i = 0; i < sprites.length; i++) {
    const sp = sprites[i]
    const ox = sp.x - p.x
    const oy = sp.y - p.y
    const tY = inv * (-planeY * ox + planeX * oy)
    if (tY <= NEAR) continue
    const tX = inv * (dirY * ox - dirX * oy)
    let j = count++
    while (j > 0 && depth[j - 1] < tY) {
      depth[j] = depth[j - 1]
      side[j] = side[j - 1]
      order[j] = order[j - 1]
      j--
    }
    depth[j] = tY
    side[j] = tX
    order[j] = i
  }

  const px = frame.px
  for (let k = 0; k < count; k++) {
    const sp = sprites[order[k]]
    const spr = sp.surface
    const sw = spr.w
    const sh = spr.h
    const spx = spr.px
    const tY = depth[k]
    // Pixels per texel: 64 texels span one tile.
    const scale = PROJ / tY / 64
    const screenX = (SCREEN_W / 2) * (1 + side[k] / tY)
    const w = sw * scale
    const h = sh * scale
    const left = screenX - w / 2
    // Stand on the floor: the bottom of a one-tile column at this depth.
    const top = (VIEW_H + PROJ / tY) / 2 - h
    const x0 = Math.max(0, Math.floor(left))
    const x1 = Math.min(SCREEN_W, Math.ceil(left + w))
    const y0 = Math.max(0, Math.floor(top))
    const y1 = Math.min(VIEW_H, Math.ceil(top + h))
    if (x0 >= x1 || y0 >= y1) continue
    const step = 1 / scale
    for (let y = y0; y < y1; y++) {
      let v = Math.floor((y + 0.5 - top) * step)
      if (v < 0) v = 0
      else if (v >= sh) v = sh - 1
      rowOff[y] = v * sw
    }
    const s = (Math.max(0.5, 1 - tY / 16) * 256) | 0
    const flash = sp.flash ? Math.min(1, sp.flash) : 0
    const fl = (flash * 200) | 0
    for (let x = x0; x < x1; x++) {
      if (tY >= zbuf[x]) continue
      const u = Math.floor((x + 0.5 - left) * step)
      if (u < 0 || u >= sw) continue
      let o = y0 * SCREEN_W + x
      if (fl === 0) {
        for (let y = y0; y < y1; y++, o += SCREEN_W) {
          const c = spx[rowOff[y] + u]
          if (c) px[o] = shadePx(c, s)
        }
      } else {
        for (let y = y0; y < y1; y++, o += SCREEN_W) {
          const c = spx[rowOff[y] + u]
          if (c) px[o] = blendPx(shadePx(c, s), 0xffffffff, fl)
        }
      }
    }
  }
}

/** Copy `src` at (x, y), skipping transparent pixels, clipped to rows above `maxY`. */
function blitClip(dst: Surface, src: Surface, x: number, y: number, maxY: number): void {
  const i0 = Math.max(0, -x)
  const i1 = Math.min(src.w, dst.w - x)
  const j0 = Math.max(0, -y)
  const j1 = Math.min(src.h, maxY - y)
  const sp = src.px
  const dp = dst.px
  for (let j = j0; j < j1; j++) {
    const so = j * src.w
    const d = (y + j) * dst.w + x
    for (let i = i0; i < i1; i++) {
      const c = sp[so + i]
      if (c) dp[d + i] = c
    }
  }
}

// ---------------------------------------------------------------- tints

const HURT = pack('#f0401a')
const PICKUP = pack('#ffe7a0')

/** Blend the whole 3D view toward `color` by `alpha` (0..1). */
function tintView(frame: Surface, color: number, alpha: number): void {
  const a = (alpha * 256) | 0
  if (a <= 0) return
  const px = frame.px
  for (let i = 0, n = VIEW_H * SCREEN_W; i < n; i++) px[i] = blendPx(px[i], color, a)
}

/** Blend a rectangle toward `color` by a/256 (a translucent panel). */
function shadeRect(s: Surface, x: number, y: number, w: number, h: number, color: number, a: number): void {
  const x0 = Math.max(0, x)
  const y0 = Math.max(0, y)
  const x1 = Math.min(s.w, x + w)
  const y1 = Math.min(s.h, y + h)
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s.px[j * s.w + i] = blendPx(s.px[j * s.w + i], color, a)
}

// ---------------------------------------------------------------- text

interface Clip {
  x0: number
  y0: number
  x1: number
  y1: number
}
const FULL: Clip = { x0: 0, y0: 0, x1: SCREEN_W, y1: SCREEN_H }

/** Draw `str` with separate horizontal and vertical scale, clipped. Returns the width. */
function glyphs(
  s: Surface,
  str: string,
  x: number,
  y: number,
  color: number,
  font: Font,
  sx = 1,
  sy = sx,
  gap = 1,
  clip: Clip = FULL,
): number {
  const cx0 = Math.max(0, clip.x0)
  const cy0 = Math.max(0, clip.y0)
  const cx1 = Math.min(s.w, clip.x1)
  const cy1 = Math.min(s.h, clip.y1)
  let cx = x
  for (const ch of str.toUpperCase()) {
    const gl = font.g[ch] ?? font.g['?']
    for (let j = 0; j < gl.length; j++) {
      const row = gl[j]
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '#') continue
        const px0 = Math.max(cx0, cx + i * sx)
        const px1 = Math.min(cx1, cx + i * sx + sx)
        const py0 = Math.max(cy0, y + j * sy)
        const py1 = Math.min(cy1, y + j * sy + sy)
        for (let py = py0; py < py1; py++) s.px.fill(color, py * s.w + px0, py * s.w + Math.max(px0, px1))
      }
    }
    cx += gl[0].length * sx + gap
  }
  return cx - gap - x
}

// ---------------------------------------------------------------- view HUD: timers, message, partner line

const PANEL_BG = pack('#0c0e14')
const TIMER_W = 60
const TIMER_H = 9

/** Small skill / sandbox timers at the top left of the view. Returns how many rows were drawn. */
function drawTimers(frame: Surface, p: Hud['powerups']): number {
  let row = 0
  const one = (label: string, f: number, color: string) => {
    if (!(f > 0)) return
    const y = 2 + row++ * (TIMER_H + 1)
    shadeRect(frame, 2, y, TIMER_W, TIMER_H, PANEL_BG, 176)
    glyphs(frame, label, 4, y + 2, pack(color), F3)
    const bx = 2 + TIMER_W - 26
    fillRect(frame, bx, y + 3, 24, 3, pack('#2a2e38'))
    fillRect(frame, bx, y + 3, Math.max(1, Math.round(24 * Math.min(1, f))), 3, pack(f < 0.25 ? '#ffffff' : color))
  }
  one('SKILL', p.skill, '#c88aff')
  one('SANDBOX', p.sandbox, '#4fb6ff')
  return row
}

/** The transient status line, top center of the view; below the timers if they would touch. */
function drawMessage(frame: Surface, msg: string, timerRows: number): void {
  const tw = Math.min(SCREEN_W - 8, measure(msg, F5))
  const w = tw + 8
  const x = Math.max(0, (SCREEN_W - w) >> 1)
  const y = timerRows > 0 && x < 2 + TIMER_W + 2 ? 2 + timerRows * (TIMER_H + 1) : 2
  shadeRect(frame, x, y, w, 11, PANEL_BG, 192)
  glyphs(frame, msg, x + 4, y + 2, pack('#ffd24a'), F5, 1, 1, 1, { x0: x + 4, y0: y, x1: x + w - 4, y1: y + 11 })
}

/** The pair partner's one-liner: a caption above the status bar, pointing at the face. */
function drawPartnerLine(frame: Surface, line: string): void {
  const tw = Math.min(SCREEN_W - 12, measure(line, F5))
  const w = tw + 8
  const cx = LAYOUT.face + (BOX.face >> 1)
  const x = Math.max(2, Math.min(SCREEN_W - 2 - w, Math.round(cx - w / 2)))
  const y = VIEW_H - 14
  const ink = pack('#62f29a')
  shadeRect(frame, x, y, w, 11, pack('#07231a'), 216)
  fillRect(frame, x, y, w, 1, ink)
  fillRect(frame, x, y + 10, w, 1, ink)
  fillRect(frame, x, y, 1, 11, ink)
  fillRect(frame, x + w - 1, y, 1, 11, ink)
  // A tail down toward the monitor.
  fillRect(frame, cx - 2, y + 11, 5, 1, ink)
  fillRect(frame, cx - 1, y + 12, 3, 1, ink)
  fillRect(frame, cx, y + 13, 1, 1, ink)
  glyphs(frame, line, x + 4, y + 2, ink, F5, 1, 1, 1, { x0: x + 4, y0: y, x1: x + w - 4, y1: y + 11 })
}

// ---------------------------------------------------------------- status bar

/** Box widths, left to right, with a 1px gap between boxes. */
export const BOX = { floor: 22, score: 49, tokens: 38, context: 44, face: 36, gpus: 24, cost: 47, keys: 14, tool: 35 } as const
type BoxId = keyof typeof BOX

/** Left edge of every box. */
function statusLayout(): Record<BoxId, number> {
  const out = {} as Record<BoxId, number>
  let x = 1
  for (const k of Object.keys(BOX) as BoxId[]) {
    out[k] = x
    x += BOX[k] + 1
  }
  return out
}
const LAYOUT = statusLayout()

const LABEL_INK = pack('#202020')
const WELL = '#14171c'
const VALUE = '#ffd24a'
const SHADOW = pack('#000000')

function statusSignature(h: Hud): string {
  const t = h.ownedTools
  return `${h.floor}|${h.score}|${h.tokens}|${Math.round(h.context)}|${h.gpus}/${h.gpusTotal}|${h.costCents}|${+h.keys.approval}${+h.keys.api}|${h.toolName}|${+!!t[0]}${+!!t[1]}${+!!t[2]}${+!!t[3]}|${h.activeTool}`
}

/** Label in the 3x5 font, centered in the box's top strip; words squeeze together if needed. */
function boxLabel(s: Surface, str: string, x: number, w: number, fallback: string): void {
  const room = w - 3
  const cx = x + 1 + room / 2
  if (measure(str, F3) <= room) {
    glyphs(s, str, Math.round(cx - measure(str, F3) / 2), 5, LABEL_INK, F3)
    return
  }
  const words = str.split(' ').filter(Boolean)
  const tight = words.reduce((a, wd) => a + measure(wd, F3), 0) + (words.length - 1) * 2
  if (tight <= room) {
    let lx = Math.round(cx - tight / 2)
    for (const wd of words) lx += glyphs(s, wd, lx, 5, LABEL_INK, F3) + 2
    return
  }
  glyphs(s, fallback, Math.round(cx - measure(fallback, F3) / 2), 5, LABEL_INK, F3)
}

/**
 * Readout styles tried in order: [main x scale, main y scale, affix font, affix y scale, main font].
 * Chunky digits first, then tall narrow ones, then small; the affix shrinks to 3x5 before the digits do,
 * and the digits go to 3x5 last.
 */
const STYLES: readonly [number, number, Font, number, Font][] = [
  [2, 2, F5, 2, F5],
  [2, 2, F3, 1, F5],
  [1, 2, F5, 2, F5],
  [1, 2, F3, 1, F5],
  [1, 1, F5, 1, F5],
  [1, 1, F3, 1, F5],
  [1, 1, F3, 1, F3],
]

type ReadoutAffix = { pre?: string; post?: string; air?: number; fullAffix?: boolean }

/**
 * How a readout fits a box `w` wide: the biggest style in which `main` and
 * its prefix / suffix fit. `air` keeps that many pixels free in the well
 * (room for the drop shadow), so a readout that fills the well edge to edge
 * drops to the next style; `fullAffix` skips the styles that shrink the affix
 * (a 3x5 '$' reads badly) unless nothing else fits. When no style fits even
 * in 3x5 digits the affix is left out and `main` shown alone; when even that
 * does not fit (`width` > `room`), the smallest style is used and clipped.
 */
export function readoutFit(main: string, w: number, affix: ReadoutAffix = {}) {
  const room = w - 6
  const air = affix.air ?? 0
  const widthOf = (k: number, pre: string, post: string) => {
    const [sx, , af, , mf] = STYLES[k]
    return measure(main, mf, sx, 1) + (pre ? measure(pre, af) + 1 : 0) + (post ? measure(post, af) + 1 : 0)
  }
  const pick = (k: number, pre: string, post: string) => ({ style: k, pre, post, width: widthOf(k, pre, post), room })
  const pre = affix.pre ?? ''
  const post = affix.post ?? ''
  const last = STYLES.length - 1
  for (let k = 0; k <= last; k++) {
    if (affix.fullAffix && STYLES[k][2] === F3 && k !== last) continue
    if (widthOf(k, pre, post) + air <= room) return pick(k, pre, post)
  }
  // Without the affix only the digit sizes matter: the styles with an F5 affix, and the last.
  for (let k = 0; k <= last; k++) {
    if (STYLES[k][2] === F3 && k !== last) continue
    if (widthOf(k, '', '') + air <= room) return pick(k, '', '')
  }
  return pick(last, '', '')
}

/** A readout in a box's well, laid out by `readoutFit`, bottom-aligned and clipped to the well. */
function readout(s: Surface, x: number, w: number, y: number, main: string, color: string, affix: ReadoutAffix = {}): void {
  const clip: Clip = { x0: x + 3, y0: 13, x1: x + w - 3, y1: 35 }
  const { style, pre, post, width, room } = readoutFit(main, w, affix)
  const [sx, sy, af, asy, mf] = STYLES[style]
  const ink = pack(color)
  const h = 7 * sy
  const top = sy === 1 ? y + 3 : y
  let tx = clip.x0 + Math.max(0, Math.floor((room - width) / 2))
  const part = (str: string, font: Font, fsx: number, fsy: number) => {
    const yy = top + h - font.h * fsy
    glyphs(s, str, tx + 1, yy + 1, SHADOW, font, fsx, fsy, 1, clip)
    tx += glyphs(s, str, tx, yy, ink, font, fsx, fsy, 1, clip) + 1
  }
  if (pre) part(pre, af, 1, asy)
  part(main, mf, sx, sy)
  if (post) part(post, af, 1, asy)
}

function contextColor(c: number): string {
  return c < 25 ? '#ff6a3a' : c < 50 ? '#ffd24a' : '#6af08a'
}

function drawStatus(s: Surface, hud: Hud, art: Art): void {
  fillRect(s, 0, 0, SCREEN_W, STATUS_H, pack('#c0c0c0'))
  fillRect(s, 0, 0, SCREEN_W, 1, pack('#ffffff'))
  fillRect(s, 0, STATUS_H - 1, SCREEN_W, 1, pack('#808080'))
  const L = LAYOUT
  const well = (id: BoxId, label: string, fallback = label) => {
    raised(s, L[id], 3, BOX[id], 35)
    boxLabel(s, label, L[id], BOX[id], fallback)
    sunken(s, L[id] + 2, 12, BOX[id] - 4, 24, WELL)
  }

  well('floor', 'FLOOR')
  readout(s, L.floor, BOX.floor, 17, String(hud.floor), VALUE)

  well('score', 'SCORE')
  readout(s, L.score, BOX.score, 17, String(Math.max(0, Math.floor(hud.score))), VALUE, { air: 2 })

  well('tokens', 'TOKENS')
  readout(s, L.tokens, BOX.tokens, 17, String(Math.max(0, Math.floor(hud.tokens))), VALUE)

  const ctx = Math.max(0, Math.min(100, Math.round(hud.context)))
  const cc = contextColor(ctx)
  well('context', 'CONTEXT')
  readout(s, L.context, BOX.context, 14, String(ctx), cc, { post: '%', air: 2 })
  const bx = L.context + 4
  const bw = BOX.context - 8
  fillRect(s, bx, 30, bw, 3, pack('#2a2e38'))
  if (ctx > 0) fillRect(s, bx, 30, Math.max(1, Math.round((bw * ctx) / 100)), 3, pack(cc))

  raised(s, L.face, 3, BOX.face, 35)
  sunken(s, L.face + 1, 4, BOX.face - 2, 33, '#0b6e6e')
  blitClip(s, hud.face, L.face + 2, 5, STATUS_H)

  well('gpus', 'GPUS')
  readout(s, L.gpus, BOX.gpus, 17, String(hud.gpus), VALUE, { post: `/${hud.gpusTotal}` })

  well('cost', 'COST')
  const cents = Math.max(0, Math.round(hud.costCents))
  readout(s, L.cost, BOX.cost, 17, `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`, '#e8e2cc', { pre: '$', air: 2, fullAffix: true })

  // Key slots: no label, two stacked wells.
  raised(s, L.keys, 3, BOX.keys, 35)
  ;(['approval', 'api'] as const).forEach((k, i) => {
    const ky = 5 + i * 16
    sunken(s, L.keys + 2, ky, 10, 15, hud.keys[k] ? '#2a2e38' : '#1a1d24')
    if (hud.keys[k]) blitClip(s, art.miniKeys[k], L.keys + 2, ky + 2, STATUS_H)
    else fillRect(s, L.keys + 6, ky + 6, 2, 2, pack(KEY_COLORS[k]))
  })

  // Tool: its name, its icon, and slot pips 1-4.
  well('tool', hud.toolName, 'TOOL')
  const tx = L.tool
  blitClip(s, hud.toolIcon, tx + 3 + ((BOX.tool - 6 - hud.toolIcon.w) >> 1), 14, STATUS_H)
  const pipsW = 4 * 5 + 3 * 2
  const px0 = tx + 3 + ((BOX.tool - 6 - pipsW) >> 1)
  for (let i = 0; i < 4; i++) {
    const x = px0 + i * 7
    const owned = !!hud.ownedTools[i]
    const active = i === hud.activeTool
    if (active) fillRect(s, x, 27, 5, 7, pack(owned ? '#ffd24a' : '#5a5040'))
    glyphs(s, String(i + 1), x + 1, 28, pack(active ? '#14171c' : owned ? '#c8d0da' : '#3e4450'), F3)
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
  glyphs(frame, title, x + 6, y + 5, pack('#ffffff'), F5)
}

const centered = (frame: Surface, str: string, cx: number, y: number, color: string, font: Font, sc = 1, gap = sc) =>
  glyphs(frame, str, Math.round(cx - measure(str, font, sc, gap) / 2), y, pack(color), font, sc, sc, gap)

function drawPaused(frame: Surface, touch: boolean): void {
  scrim(frame)
  const w = 150
  const h = 52
  const x = (SCREEN_W - w) / 2
  const y = (VIEW_H - h) / 2
  dialog(frame, x, y, w, h, 'SLOP 3D')
  centered(frame, 'PAUSED', SCREEN_W / 2, y + 20, '#000000', F5, 2, 2)
  centered(frame, touch ? 'TAP TO RESUME' : 'CLICK TO RESUME', SCREEN_W / 2, y + 40, '#404040', F3)
}

function drawComplete(frame: Surface, hud: Hud, seconds: number, touch: boolean): void {
  scrim(frame)
  const w = 200
  const h = 94
  const x = (SCREEN_W - w) / 2
  const y = (VIEW_H - h) / 2
  dialog(frame, x, y, w, h, `FLOOR ${hud.floor} COMPLETE`)
  centered(frame, 'DEPLOYED.', SCREEN_W / 2, y + 22, '#1a6a2a', F5, 2, 2)
  const secs = Math.max(0, Math.floor(seconds))
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  glyphs(frame, 'TIME', x + 30, y + 44, pack('#000000'), F5)
  glyphs(frame, time, x + w - 30 - measure(time), y + 44, pack('#000000'), F5)
  for (let dx = x + 30; dx < x + w - 30; dx += 2) frame.px[(y + 54) * SCREEN_W + dx] = pack('#a8a8a8')
  if (hud.modelLine) centered(frame, hud.modelLine, SCREEN_W / 2, y + 60, '#14209a', F5)
  centered(frame, touch ? 'TAP TO PLAY AGAIN' : 'PRESS SPACE TO PLAY AGAIN', SCREEN_W / 2, y + 78, '#404040', F3)
}
