/**
 * Draws a Slop 3D frame into a 320x200 pixel buffer: raycast walls and doors,
 * z-buffered world sprites, the held tool, full-view tint flashes, the HUD
 * (status bar, message, partner line, power-up timers).
 *
 * The core (`createPainter`) paints into any 320x200 `Surface`, so it runs
 * headless; `createRenderer` is the thin canvas wrapper. The world geometry
 * comes from the game (`RenderWorld`, matched structurally); everything else
 * comes from `ViewExtras`, plain data the caller fills each frame. Nothing
 * large is allocated per frame.
 */
import { KEY_COLORS, getArt, glyphAt, SCREEN_H, SCREEN_W, measure, pack, raised, sunken, surface, fillRect, F3, F5 } from './art.ts'
import type { Art, Font, Surface } from './art.ts'
import { PUSH_TICS, WALL } from './rules.ts'
import { getSprites } from './sprites.ts'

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
  /**
   * World size multiplier (default 1): at 2, 64 pixels span two tiles, so the
   * frame stands twice as tall and wide, still centered on (x, y) and on the floor.
   */
  scale?: number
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
  /** 32x32 pair-partner face (sprites.faces). */
  face: Surface
  /** 24x12 icon of the active tool (sprites.tools[kind].icon). */
  toolIcon: Surface
  /** Capitals, at most 32 px in the 3x5 font with words squeezed (e.g. 'UNIT TEST', 'VERIFIER'); else 'TOOL'. */
  toolName: string
  /** Slots 1-4: which tools are owned. */
  ownedTools: readonly boolean[]
  /** 0-based active slot. */
  activeTool: number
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

/** Panels drawn over the view. None are left: pause and the tally are drawn elsewhere (screens.ts, React). */
export type Overlay = { kind: 'none' }

/** Paints frames into a caller-owned 320x200 surface; keeps its own scratch buffers. */
export interface Painter {
  paint(frame: Surface, world: RenderWorld, extras: ViewExtras, overlay: Overlay): void
}

export interface Renderer {
  /** Paint the world and show it; `over`, if given, draws on the finished frame before it is shown. */
  draw(world: RenderWorld, overlay: Overlay, extras: ViewExtras, over?: (frame: Surface) => void): void
  /**
   * Paint straight into the 320x200 frame and show it. The frame still holds
   * the last picture, so `paint` can draw over it (a pause panel) or cover it
   * (a full screen).
   */
  present(paint: (frame: Surface) => void): void
}

/** A HUD with nothing to report, for callers that do not have one yet. */
export function blankHud(): Hud {
  return {
    floor: 1,
    score: 0,
    tokens: 0,
    context: 100,
    gpus: 0,
    gpusTotal: 0,
    costCents: 0,
    keys: { approval: false, api: false },
    face: getSprites().faces.normal[1],
    toolIcon: surface(24, 12),
    toolName: 'TOOL',
    ownedTools: [true, false, false, false],
    activeTool: 0,
    message: null,
    partnerLine: null,
    powerups: { skill: 0, sandbox: 0 },
  }
}

export function createPainter(base?: Uint32Array): Painter {
  const art = getArt()
  const status = surface(SCREEN_W, STATUS_H)
  const zbuf = new Float64Array(SCREEN_W)
  const rowOff = new Int32Array(VIEW_H)
  let order = new Int32Array(64)
  let depth = new Float64Array(64)
  let side = new Float64Array(64)
  const statusSnap = newSnap()
  let statusFace: Surface | null = null
  let statusIcon: Surface | null = null

  const paint = (frame: Surface, world: RenderWorld, extras: ViewExtras, _overlay: Overlay) => {
    castWalls(frame, world, art, zbuf)
    base?.set(frame.px)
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

    if (statusChanged(statusSnap, hud) || hud.face !== statusFace || hud.toolIcon !== statusIcon) {
      statusFace = hud.face
      statusIcon = hud.toolIcon
      drawStatus(status, hud, art)
    }
    frame.px.set(status.px, VIEW_H * SCREEN_W)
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
  if (typeof HTMLCanvasElement!=='undefined' && (ctx as CanvasRenderingContext2D).canvas instanceof HTMLCanvasElement)
    return modern(ctx as CanvasRenderingContext2D)
  const painter = createPainter()
  const image = ctx.createImageData(SCREEN_W, SCREEN_H)
  const frame: Surface = { w: SCREEN_W, h: SCREEN_H, px: new Uint32Array(image.data.buffer) }
  const draw = (world: RenderWorld, overlay: Overlay, extras: ViewExtras, over?: (frame: Surface) => void) => {
    painter.paint(frame, world, extras, overlay)
    over?.(frame)
    ctx.putImageData(image, 0, 0)
  }
  const present = (paint: (frame: Surface) => void) => {
    paint(frame)
    ctx.putImageData(image, 0, 0)
  }
  return { draw, present }
}

// ---------------------------------------------------------------- walls and doors

function rgb(r:number,g:number,b:number){
 return 0xff000000|Math.min(255,Math.max(0,r))|Math.min(255,g)<<8|Math.min(255,b)<<16
}
function castWalls(frame: Surface, world: RenderWorld, art: Art, zbuf: Float64Array, scale=1): void {
  const px = frame.px, width=frame.w, height=VIEW_H*scale
  const half = (height / 2) * width
  px.fill(CEILING, 0, half)
  px.fill(FLOOR, half, height * width)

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

  for (let x = 0; x < width; x++) {
    const cam = (2 * (x + 0.5)) / width - 1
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
    const lh = PROJ * scale / dist
    const top = (height - lh) / 2
    let tx = Math.floor(u * 64)
    if (tx > 63) tx = 63
    else if (tx < 0) tx = 0
    const s = ((dark ? 0.7 : 1) * Math.max(0.45, 1 - dist / 16) * 256) | 0
    const y0 = Math.max(0, Math.floor(top))
    const y1 = Math.min(height, Math.ceil(top + lh))
    const step = 64 / lh
    if(scale>1){
      for(let j=0;j<y0;j++){
        const depth=PROJ*scale/(height-2*j-1)
        const fx=posX+rx*depth, fy=posY+ry*depth
        const a=Math.abs(fx-Math.floor(fx)-.5), b=Math.abs(fy-Math.floor(fy)-.5)
        const seam=Math.max(a,b)
        const lit=((Math.floor(fx)+Math.floor(fy))&1)===0
        const tube=lit && a<.31 && b<.064
        const glow=lit?1/(1+120*b*b+14*a*a):0
        const fog=1/(1+depth*.19)
        const noise=((Math.floor(fx*240)*17^Math.floor(fy*240)*23)&7)
        const trim=seam>.491?-.53:seam>.483?.26:0
        const v=(1+trim)*fog
        const floor=v*(34+noise+glow*88)
        const ceil=v*(24+noise+glow*90)
        px[j*width+x]=tube?0xfffaffdc:rgb(ceil*.55,ceil+6,ceil*1.16+13)
        px[(height-1-j)*width+x]=rgb(floor*.66+4,floor+10,floor*1.16+18)
      }
    }
    let ty = (y0 + 0.5 - top) * step
    const tp = tex.px
    for (let y = y0; y < y1; y++, ty += step) {
      const t = ty < 0 ? 0 : ty > 63 ? 63 : ty | 0
      const raw=tp[t*64+tx]
      if(scale===1){px[y*width+x]=shadePx(raw,s);continue}
      const h=ty/64
      const border=Math.min(u,1-u,h,1-h)
      const strip=h>.06&&h<.073&&u>.08&&u<.92
      const glow=1/(1+600*(h-.066)**2)
      const occlusion=Math.min(1,.44+border*8)
      const grain=((Math.floor(ty*4)*13^Math.floor(u*256)*7)&7)-3
      const power=Math.max(raw&255,raw>>8&255,raw>>16&255)
      const light=(power>210?1.15:s/256*(1.08+.33*glow))*occlusion
      const cool=glow*48+Math.min(21,dist*2)+grain
      px[y*width+x]=strip?0xffecff84:rgb((raw&255)*light+cool*.19,(raw>>8&255)*light+cool,(raw>>16&255)*light+cool*1.22+6)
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
    // Pixels per texel: 64 texels span one tile (or `sp.scale` tiles).
    const scale = (PROJ / tY / 64) * (sp.scale ?? 1)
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
/** One box reused for the per-frame clips; `glyphs` reads it before it draws, so callers never overlap. */
const SCRATCH: Clip = { x0: 0, y0: 0, x1: 0, y1: 0 }
function clipTo(x0: number, y0: number, x1: number, y1: number): Clip {
  SCRATCH.x0 = x0
  SCRATCH.y0 = y0
  SCRATCH.x1 = x1
  SCRATCH.y1 = y1
  return SCRATCH
}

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
  for (let k = 0; k < str.length; k++) {
    const gl = glyphAt(font, str, k)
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

/** One timer row at `row`, if `f` is running. Returns whether it drew. */
function timer(frame: Surface, row: number, label: string, f: number, color: string): boolean {
  if (!(f > 0)) return false
  const y = 2 + row * (TIMER_H + 1)
  shadeRect(frame, 2, y, TIMER_W, TIMER_H, PANEL_BG, 176)
  glyphs(frame, label, 4, y + 2, pack(color), F3)
  const bx = 2 + TIMER_W - 26
  fillRect(frame, bx, y + 3, 24, 3, pack('#2a2e38'))
  fillRect(frame, bx, y + 3, Math.max(1, Math.round(24 * Math.min(1, f))), 3, pack(f < 0.25 ? '#ffffff' : color))
  return true
}

/** Small skill / sandbox timers at the top left of the view. Returns how many rows were drawn. */
function drawTimers(frame: Surface, p: Hud['powerups']): number {
  let row = 0
  if (timer(frame, row, 'SKILL', p.skill, '#c88aff')) row++
  if (timer(frame, row, 'SANDBOX', p.sandbox, '#4fb6ff')) row++
  return row
}

/** The transient status line, top center of the view; below the timers if they would touch. */
function drawMessage(frame: Surface, msg: string, timerRows: number): void {
  const tw = Math.min(SCREEN_W - 8, measure(msg, F5))
  const w = tw + 8
  const x = Math.max(0, (SCREEN_W - w) >> 1)
  const y = timerRows > 0 && x < 2 + TIMER_W + 2 ? 2 + timerRows * (TIMER_H + 1) : 2
  shadeRect(frame, x, y, w, 11, PANEL_BG, 192)
  glyphs(frame, msg, x + 4, y + 2, pack('#ffd24a'), F5, 1, 1, 1, clipTo(x + 4, y, x + w - 4, y + 11))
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
  glyphs(frame, line, x + 4, y + 2, ink, F5, 1, 1, 1, clipTo(x + 4, y, x + w - 4, y + 11))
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

/** What the status bar was last drawn from, apart from the face and tool icon (compared by identity). */
interface StatusSnap {
  drawn: boolean
  floor: number
  score: number
  tokens: number
  context: number
  gpus: number
  gpusTotal: number
  costCents: number
  approval: boolean
  api: boolean
  toolName: string
  t0: boolean
  t1: boolean
  t2: boolean
  t3: boolean
  activeTool: number
}
const newSnap = (): StatusSnap => ({
  drawn: false, floor: 0, score: 0, tokens: 0, context: 0, gpus: 0, gpusTotal: 0, costCents: 0,
  approval: false, api: false, toolName: '', t0: false, t1: false, t2: false, t3: false, activeTool: 0,
})

/** Compare the status bar's inputs with the snapshot and update it; true if any changed. */
function statusChanged(k: StatusSnap, h: Hud): boolean {
  const t = h.ownedTools
  const context = Math.round(h.context)
  const same =
    k.drawn && k.floor === h.floor && k.score === h.score && k.tokens === h.tokens && k.context === context &&
    k.gpus === h.gpus && k.gpusTotal === h.gpusTotal && k.costCents === h.costCents &&
    k.approval === h.keys.approval && k.api === h.keys.api && k.toolName === h.toolName &&
    k.t0 === !!t[0] && k.t1 === !!t[1] && k.t2 === !!t[2] && k.t3 === !!t[3] && k.activeTool === h.activeTool
  if (same) return false
  k.drawn = true
  k.floor = h.floor
  k.score = h.score
  k.tokens = h.tokens
  k.context = context
  k.gpus = h.gpus
  k.gpusTotal = h.gpusTotal
  k.costCents = h.costCents
  k.approval = h.keys.approval
  k.api = h.keys.api
  k.toolName = h.toolName
  k.t0 = !!t[0]
  k.t1 = !!t[1]
  k.t2 = !!t[2]
  k.t3 = !!t[3]
  k.activeTool = h.activeTool
  return true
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

function modern(ctx:CanvasRenderingContext2D):Renderer{
  const k=matchMedia('(pointer:coarse)').matches?2:3
  const w=SCREEN_W*k,h=SCREEN_H*k
  ctx.canvas.width=w;ctx.canvas.height=h
  const buffer=document.createElement('canvas')
  buffer.width=SCREEN_W;buffer.height=SCREEN_H
  const layer=buffer.getContext('2d')!
  const img=layer.createImageData(SCREEN_W,SCREEN_H)
  const frame={w:SCREEN_W,h:SCREEN_H,px:new Uint32Array(img.data.buffer)}
  const base=new Uint32Array(frame.px.length)
  const painter=createPainter(base)
  const bg=ctx.createImageData(w,VIEW_H*k)
  const scene={w,h:VIEW_H*k,px:new Uint32Array(bg.data.buffer)}
  const z=new Float64Array(w)
  const vignette=ctx.createRadialGradient(w/2,h*.4,w*.1,w/2,h*.4,w*.59)
  vignette.addColorStop(0,'#030d2000');vignette.addColorStop(1,'#0308189a')
  function present(){
    layer.putImageData(img,0,0)
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(buffer,0,0,w,h)
  }
  return {
    draw(world,overlay,extras,over){
      painter.paint(frame,world,extras,overlay)
      over?.(frame)
      if(extras.hurtFlash || extras.pickupFlash){
        const mask={w:SCREEN_W,h:SCREEN_H,px:base}
        tintView(mask,HURT,Math.min(1,extras.hurtFlash)*.42)
        tintView(mask,PICKUP,Math.min(1,extras.pickupFlash)*.28)
      }
      castWalls(scene,world,getArt(),z,k)
      ctx.putImageData(bg,0,0)
      ctx.fillStyle=vignette;ctx.fillRect(0,0,w,scene.h)
      if(extras.hurtFlash || extras.pickupFlash){
        ctx.fillStyle='rgba(240,64,26,'+Math.min(1,extras.hurtFlash)*.42+')'
        ctx.fillRect(0,0,w,scene.h)
        ctx.fillStyle='rgba(255,231,160,'+Math.min(1,extras.pickupFlash)*.28+')'
        ctx.fillRect(0,0,w,scene.h)
      }
      for(let i=0;i<SCREEN_W*VIEW_H;i++)if(frame.px[i]===base[i])frame.px[i]=0
      present();dashboard(ctx,extras.hud,k,buffer)
    },
    present(paint){paint(frame);present()}
  }
}

function dashboard(c:CanvasRenderingContext2D,h:Hud,k:number,source:HTMLCanvasElement){
 c.save()
 c.scale(k,k);c.translate(0,160)
 c.fillStyle='#06111e';c.fillRect(0,0,320,40)
 c.fillStyle='#346078';c.fillRect(0,0,320,.6)
 c.textAlign='center'
 function cell(id:BoxId,label:string,value:string,color='#edffff'){
  const w=BOX[id],x=LAYOUT[id]+w/2
  c.fillStyle='#95baca';c.font='bold 6px Arial'
  c.fillText(label,x,12,w-3)
  c.fillStyle=color;c.font='bold 12px Arial';c.fillText(value,x,28,w-4)
 }
 cell('floor','FLOOR',String(h.floor))
 cell('score','SCORE',String(h.score))
 cell('tokens','TOKENS',String(h.tokens),'#ffce75')
 cell('context','CONTEXT',h.context+'%',h.context<25?'#ff775d':'#5cffe5')
 c.fillRect(LAYOUT.context+4,32,(BOX.context-8)*h.context/100,1.5)
 cell('gpus','GPUs',h.gpus+'/'+h.gpusTotal)
 cell('cost','COST','$'+(h.costCents/100).toFixed(2))
 cell('tool',h.toolName,'')
 function crop(x:number,y:number,w:number,height:number){
  c.drawImage(source,x,160+y,w,height,x,y,w,height)
 }
 crop(LAYOUT.face+2,5,32,32)
 crop(LAYOUT.keys+3,6,8,29)
 crop(LAYOUT.tool+4,14,27,20)
 c.restore()
}
