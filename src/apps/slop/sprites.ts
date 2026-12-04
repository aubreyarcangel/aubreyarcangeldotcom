/**
 * Slop 3D slice-2 art: the problems, the pickups, the held tools and
 * the pair-partner faces. Everything is painted by code with art.ts's Pix.
 *
 * Conventions
 * - World sprites (problems, pickups) are 64x64, 0 = transparent, standing on
 *   the bottom rows the same way the key pickups do. Trash Mountain's frames
 *   are drawn bigger than a tile in the world (`ProblemSprites.scale`).
 * - Tool view sprites are TOOL_W x TOOL_H (112x80), transparent, anchored
 *   bottom-center: draw at x = (320 - 112) / 2, y = 160 - 80.
 * - Tool icons are 24x12. Faces are 32x32.
 */
import { F3, F5, Pix, blit, hash, mix, onFloor, pack, surface } from './art.ts'
import type { Surface } from './art.ts'

export type ProblemKind =
  | 'slop'
  | 'hallucination'
  | 'loop'
  | 'greenpr'
  | 'overthinker'
  | 'subagent'
  | 'trashmountain'
  | 'flakytest'
export type PickupKind =
  | 'tokens'
  | 'tokens_small'
  | 'context'
  | 'compaction'
  | 'skill'
  | 'sandbox'
  | 'gpu'
  | 'floppy'
  | 'tool_evals'
  | 'tool_verifier'
export type ToolKind = 'linter' | 'unittest' | 'evals' | 'verifier'

export interface ProblemSprites {
  stand: Surface
  /** 4 frames. */
  walk: Surface[]
  /** The Overthinker only: 3 frames standing still, its thought bubble filling with dots. */
  ponder?: Surface[]
  /** 2 frames: windup, release. */
  attack: Surface[]
  pain: Surface
  /** 3 frames, turning into `resolved`. */
  resolving: Surface[]
  /** A tidy file with a green tick, lying on the floor. */
  resolved: Surface
  /**
   * How many tiles the 64x64 frames span in the world, for every frame but
   * `resolved` (always one tile). Absent: 1, like the walls.
   */
  scale?: number
}
export interface ToolSprites {
  /** TOOL_W x TOOL_H, drawn bottom-center of the view. */
  idle: Surface
  /** 4 frames: raise, flash, follow-through, return. */
  fire: Surface[]
  /** 24x12 status-bar icon. */
  icon: Surface
}
export interface Sprites {
  problems: Record<ProblemKind, ProblemSprites>
  pickups: Record<PickupKind, Surface>
  tools: Record<ToolKind, ToolSprites>
  /** 32x32. normal = glance left, center, right. */
  /**
   * `normal`, `pleased` and `cheerful` are the resting faces as the floor gets
   * cleaner, each looking left, ahead and right; `hurt`, `low` and `happy`
   * (just resolved something) are short reactions; `blank` is context gone.
   */
  faces: {
    normal: Surface[]
    pleased: Surface[]
    cheerful: Surface[]
    hurt: Surface
    low: Surface
    happy: Surface
    blank: Surface
  }
}

export const TOOL_W = 112
export const TOOL_H = 80

type Pt = [number, number]
const CREAM = '#f2ecd8'
const SPARK = '#fff8c0'
const TICK = '#2fa84f'
const INK = '#1a1238'

// ---------------------------------------------------------------- surface helpers

const copy = (s: Surface): Surface => ({ w: s.w, h: s.h, px: s.px.slice() })

function stack(...layers: Surface[]): Surface {
  const out = surface(layers[0].w, layers[0].h)
  for (const l of layers) blit(out, l, 0, 0)
  return out
}

/** Nearest-neighbor rescale about an anchor (default: bottom center). */
function rescale(src: Surface, kx: number, ky: number, ax = src.w / 2, ay = src.h): Surface {
  const out = surface(src.w, src.h)
  for (let y = 0; y < src.h; y++) {
    const sy = Math.floor(ay + (y + 0.5 - ay) / ky)
    if (sy < 0 || sy >= src.h) continue
    for (let x = 0; x < src.w; x++) {
      const sx = Math.floor(ax + (x + 0.5 - ax) / kx)
      if (sx >= 0 && sx < src.w) out.px[y * src.w + x] = src.px[sy * src.w + sx]
    }
  }
  return out
}

/** Blend every opaque pixel toward `hex` by t (0..1). */
function tint(src: Surface, hex: string, t: number): Surface {
  const out = copy(src)
  const q = pack(hex)
  const k = Math.round(t * 256)
  const ch = (c: number, q: number, sh: number) => {
    const a = (c >>> sh) & 0xff
    return (a + ((((q >>> sh) & 0xff) - a) * k >> 8)) << sh
  }
  for (let i = 0; i < out.px.length; i++) {
    const c = out.px[i]
    if (c) out.px[i] = (0xff000000 | ch(c, q, 16) | ch(c, q, 8) | ch(c, q, 0)) >>> 0
  }
  return out
}

/** Knock a dither pattern out of the outer `depth` pixels of the silhouette. */
function fray(src: Surface, depth: number, phase: number): Surface {
  const { w, h } = src
  const d = new Uint8Array(w * h).fill(255)
  for (let i = 0; i < w * h; i++) if (!src.px[i]) d[i] = 0
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x])
  for (let k = 1; k <= depth; k++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (d[i] === 255 && (at(x - 1, y) === k - 1 || at(x + 1, y) === k - 1 || at(x, y - 1) === k - 1 || at(x, y + 1) === k - 1))
          d[i] = k
      }
  const out = copy(src)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = d[y * w + x]
      if (k === 1 ? (x + y + phase) & 1 : k === 2 && (x + 2 * y + phase) % 4 === 0) out.px[y * w + x] = 0
    }
  return out
}

/** Slide rows y0..y1 sideways by dx, with a cyan and magenta fringe: a scanline glitch. */
function glitch(s: Surface, y0: number, y1: number, dx: number): void {
  const w = s.w
  for (let y = Math.max(0, y0); y <= Math.min(s.h - 1, y1); y++) {
    const row = s.px.slice(y * w, y * w + w)
    s.px.fill(0, y * w, y * w + w)
    let first = -1
    let last = -1
    for (let x = 0; x < w; x++) {
      const nx = x + dx
      if (!row[x] || nx < 0 || nx >= w) continue
      s.px[y * w + nx] = row[x]
      if (first < 0) first = nx
      last = nx
    }
    if (first > 0) s.px[y * w + first - 1] = pack('#5ff0f0')
    if (last >= 0 && last < w - 1) s.px[y * w + last + 1] = pack('#ff6ad8')
  }
}

function put(s: Surface, x: number, y: number, hex: string): void {
  x = Math.round(x)
  y = Math.round(y)
  if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.px[y * s.w + x] = pack(hex)
}

function sline(s: Surface, x0: number, y0: number, x1: number, y1: number, hex: string): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
  for (let k = 0; k <= n; k++) put(s, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, hex)
}

function sparkle(s: Surface, x: number, y: number, r = 2, hex = SPARK): void {
  for (let k = -r; k <= r; k++) {
    put(s, x + k, y, hex)
    put(s, x, y + k, hex)
  }
}

/** Eight short rays around a center: a flash. */
function burst(s: Surface, cx: number, cy: number, r0: number, r1: number, hex = SPARK): void {
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4
    const c = Math.cos(a)
    const n = Math.sin(a)
    sline(s, cx + c * r0, cy + n * r0 * 0.7, cx + c * r1, cy + n * r1 * 0.7, hex)
  }
}

/** A check mark: short arm down-right from (x, y), long arm up-right. Spans x..x+3s, y-s..y+s. */
function tick(p: Pix, x: number, y: number, s: number, col: string, w = 2): Pix {
  return p.line(x, y, x + s, y + s, col, w).line(x + s, y + s, x + 3 * s, y - s, col, w)
}

/** Every other pixel along a polygon's edges, straight onto a surface. */
function dotted(s: Surface, pts: Pt[], hex: string): void {
  let n = 0
  for (let a = 0; a < pts.length; a++) {
    const [x0, y0] = pts[a]
    const [x1, y1] = pts[(a + 1) % pts.length]
    const len = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let k = 0; k < len; k++) if (n++ % 2 === 0) put(s, x0 + ((x1 - x0) * k) / len, y0 + ((y1 - y0) * k) / len, hex)
  }
}

// ---------------------------------------------------------------- resolved: the tidy file

/**
 * A document lying flat on the floor, seen in perspective. `backwards`
 * mirrors the tick: the one tell of a Green PR in disguise.
 */
function tidyFile(withTick: boolean, backwards = false): Surface {
  const p = new Pix(64, 64)
  p.poly([[20, 48], [36, 48], [42, 53], [47, 62], [13, 62]], '#ebe6d6')
  p.poly([[36, 48], [36, 53], [42, 53]], '#c4bea8')
  p.rect(20, 50, 12, 1, '!#5a8ad0')
  for (const [y, w, c] of [[53, 20, '#8a94a8'], [56, 15, '#8a94a8'], [59, 24, '#9aa4b4']] as const) {
    const left = 20 - Math.round(((y - 48) * 7) / 14) + 3
    p.rect(left, y, w, 1, '!' + c)
  }
  if (withTick) {
    p.ell(46, 51, 6.5, 5.5, TICK)
    // Mirrored about the badge's center: pixel column x and 91 - x swap.
    const x = (v: number) => (backwards ? 91 - v : v)
    p.line(x(43), 51, x(45), 53, '!#ffffff').line(x(45), 53, x(49), 48, '!#ffffff')
    p.line(x(44), 51, x(45), 52, '!#ffffff').line(x(45), 52, x(48), 48, '!#ffffff')
  }
  return p.bake()
}

/** Three frames from the problem to the tidy file: paper flecks, a collapse, a settled page. */
function resolvingFrames(stand: Surface, hue: string): Surface[] {
  const papery = (s: Surface, keep: number) => {
    const out = copy(s)
    for (let i = 0; i < out.px.length; i++)
      if (out.px[i] && hash(i, 7) % 100 >= keep) out.px[i] = pack((i >> 1) & 1 ? CREAM : '#ffffff')
    return out
  }
  const bare = tidyFile(false)
  const f0 = papery(rescale(stand, 1, 0.82), 72)
  sparkle(f0, 10, 18, 2, hue)
  sparkle(f0, 54, 24)
  sparkle(f0, 30, 6, 1)
  const f1 = stack(fray(bare, 2, 0), papery(rescale(stand, 0.78, 0.45), 35))
  sparkle(f1, 12, 30)
  sparkle(f1, 52, 34, 2, hue)
  const f2 = tint(bare, '#ffffff', 0.25)
  sparkle(f2, 46, 44, 3)
  sparkle(f2, 14, 42, 1, hue)
  sparkle(f2, 54, 56, 1)
  return [f0, f1, f2]
}

function problem(
  stand: Surface,
  walk: Surface[],
  attack: Surface[],
  pain: Surface,
  hue: string,
  resolved: Surface,
): ProblemSprites {
  return { stand, walk, attack, pain, resolving: resolvingFrames(stand, hue), resolved }
}

// ---------------------------------------------------------------- Slop

const SLOP = '#a69c80'
const SLOP_DK = '#867c62'
const SLOP_INK = '#4a4234'

interface SlopPose {
  sway: number
  bob: number
  arm: 'droop' | 'raise' | 'fling'
  eyes: 'sleepy' | 'squeeze'
  squash: number
  z: number
}

/** A slumped heap of generated filler with sleepy eyes and stray text stuck in it. */
function slop(o: SlopPose): Surface {
  const p = new Pix(64, 64)
  const s = o.sway
  const sq = o.squash
  const b = o.bob + sq * 2
  const hs = Math.round(s / 2)
  p.ell(32, 59.5, 24 + sq * 2, 4, SLOP_DK)
  for (const [x, w] of [[15, 5], [29, 4], [42, 4]]) p.rect(x + hs, 49, w, 11, SLOP)
  p.ell(32 + s / 2, 45 + b / 2, 20 + sq * 2, 13 - sq, SLOP)
  p.ell(27 + s, 31 + b, 12 + sq, 11 - sq, SLOP)
  p.ell(40 + s, 35 + b, 9, 8, SLOP)
  p.ell(11 + s / 2, 45 + b / 2, 4, 7, SLOP)
  p.ell(10 + s / 2, 53, 2.5, 2, SLOP_DK)
  if (o.arm === 'droop') p.ell(53 + s / 2, 42 + b / 2, 4, 7, SLOP)
  else if (o.arm === 'raise') p.line(48 + s, 38 + b, 54 + s, 24 + b, SLOP, 6).ell(55 + s, 18 + b, 6.5, 6, SLOP)
  else p.line(48 + s, 38 + b, 58 + s, 32 + b, SLOP, 5).ell(59 + s, 31 + b, 3, 3, SLOP)
  if (o.arm === 'raise') p.rect(51 + s, 17 + b, 6, 1, '!#9fb4bc').rect(53 + s, 20 + b, 5, 1, '!#d8c27a')

  // Stray text: a smear of "lorem" and some code-colored lines.
  p.txt('LOREM', 19 + hs, 39 + Math.round(b / 2), '!' + SLOP_INK, F3)
  const bars: [number, number, number, string][] = [
    [17, 46, 8, '#d8c27a'], [27, 46, 6, '#9fb4bc'], [35, 46, 3, '#cfc6a8'],
    [20, 50, 11, '#c8a8a0'], [33, 50, 6, '#b8c49a'], [23, 54, 9, '#cfc6a8'],
  ]
  for (const [x, y, w, c] of bars) p.rect(x + hs, y + Math.round(b / 2), w, 1, '!' + c)

  // Sleepy eyes: heavy lids over the top half.
  const eye = (cx: number, cy: number, rx: number, ry: number) => {
    const W = '!#f0ead8'
    if (o.eyes === 'squeeze') {
      const dir = cx < 30 ? 1 : -1
      p.line(cx - 2 * dir, cy - 2, cx + dir, cy, '!' + SLOP_INK).line(cx + dir, cy, cx - 2 * dir, cy + 2, '!' + SLOP_INK)
      return
    }
    p.ell(cx, cy, rx, ry, W)
    p.rect(cx - 1, cy, 3, 2, '!#1a1410')
    for (let y = Math.floor(cy - ry - 1); y < cy; y++)
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) if (p.get(x, y) === W) p.set(x, y, '!#bdb396')
    p.rect(cx - rx + 1, Math.floor(cy) - 1, rx * 2 - 1, 1, '!' + SLOP_INK)
  }
  eye(23 + s, 27 + b, 5, 4.5)
  eye(35 + s, 29 + b, 4, 3.5)
  for (let x = 24; x <= 35; x++) p.set(x + s, 34 + b + ((x >> 1) & 1), '!' + SLOP_INK)
  if (o.eyes === 'sleepy') p.rect(33 + s, 36 + b, 1, 2, '!#c8dce4')

  const out = p.bake()
  // Drifting "z" glyphs: it is very tired of being generated.
  const z = new Pix(64, 64)
  if (o.z >= 0) z.txt('Z', 41 + o.z, 15 - o.z, '!#e8e2cc', F3).txt('Z', 47 + o.z, 8 - o.z, '!#d0c8b0', F3)
  if (o.arm === 'fling') {
    z.ell(46, 13, 7, 6, SLOP).rect(42, 11, 7, 1, '!#d8c27a').rect(44, 14, 6, 1, '!#9fb4bc').txt('A', 46, 9, '!' + SLOP_INK, F3)
    z.line(53, 20, 58, 26, '!#e8e2cc').line(51, 21, 55, 27, '!#e8e2cc')
  }
  return stack(out, z.bake())
}

function slopSprites(resolved: Surface): ProblemSprites {
  const base: SlopPose = { sway: 0, bob: 0, arm: 'droop', eyes: 'sleepy', squash: 0, z: 0 }
  const walk = [
    { sway: -2, bob: 0, z: 1 },
    { sway: 0, bob: 1, z: 2 },
    { sway: 2, bob: 0, z: 3 },
    { sway: 0, bob: 1, z: 0 },
  ].map((w) => slop({ ...base, ...w }))
  const attack = [
    slop({ ...base, arm: 'raise', sway: -1, z: -1 }),
    slop({ ...base, arm: 'fling', sway: 1, z: -1 }),
  ]
  const pain = tint(slop({ ...base, eyes: 'squeeze', squash: 2, z: -1 }), '#ffffff', 0.3)
  return problem(slop(base), walk, attack, pain, '#d8c27a', resolved)
}

// ---------------------------------------------------------------- Hallucination

const HAL = '#7486e8'
const HAL_HI = '#9fe8f4'

interface HalPose {
  bob: number
  phase: number
  card: 'hold' | 'back' | 'present'
  mouth: 'grin' | 'oh'
}

/** The citation card. Crisp on purpose: it is the most convincing part. */
function citation(p: Pix, x: number, y: number, w: number, h: number): void {
  p.rect(x, y, w, h, '#f4f0e2').rect(x + 1, y + 1, w - 2, 2, '!#5a6ad0')
  const cx = Math.round(x + w / 2)
  const ty = y + Math.round((h - 5) / 2) + 1
  p.rect(cx - 5, ty, 1, 5, '!' + INK).set(cx - 4, ty, '!' + INK).set(cx - 4, ty + 4, '!' + INK)
  p.txt('1', cx - 2, ty, '!' + INK, F3)
  p.rect(cx + 3, ty, 1, 5, '!' + INK).set(cx + 2, ty, '!' + INK).set(cx + 2, ty + 4, '!' + INK)
}

/** A shimmering, smiling figure that is not quite there, holding a reference to nothing. */
function hallucination(o: HalPose): Surface {
  const p = new Pix(64, 64)
  const y = o.bob
  p.poly([[24, 22 + y], [40, 22 + y], [47, 55 + y], [17, 55 + y]], HAL)
  for (let k = 0; k < 3; k++) {
    const x = 17 + k * 10
    const sw = (o.phase + k) & 1 ? 1.5 : -1.5
    p.poly([[x, 54 + y], [x + 10, 54 + y], [x + 5 + sw, 62]], HAL)
  }
  p.ell(32, 13 + y, 10.5, 10.5, HAL)
  p.line(24, 26 + y, 16, 41 + y, HAL, 4)
  // Happy closed eyes and a smile from ear to ear.
  for (const ex of [27, 38]) {
    p.line(ex - 2, 10 + y, ex, 8 + y, '!' + INK).line(ex, 8 + y, ex + 2, 10 + y, '!' + INK)
    p.line(ex - 2, 11 + y, ex, 9 + y, '!' + INK).line(ex, 9 + y, ex + 2, 11 + y, '!' + INK)
  }
  if (o.mouth === 'grin')
    for (let x = 24; x <= 40; x++) {
      const d = (x + 0.5 - 32.5) / 8.5
      const e = Math.max(0, 1 - d * d)
      const top = 13 + Math.round(2 * e)
      const bottom = 13 + Math.round(7 * Math.sqrt(e))
      for (let j = top; j <= bottom; j++) p.set(x, j + y, j === top && bottom - top > 1 ? '!#ffffff' : '!#2a1a4a')
    }
  else p.ell(32.5, 18 + y, 2.5, 3, '!#2a1a4a')
  // Shimmer streaks.
  for (let k = 0; k < 5; k++) {
    const sy = 26 + ((k * 7 + o.phase * 3) % 26)
    p.rect(20 + ((k * 5 + o.phase) % 6), sy + y, 2, 1, '!' + HAL_HI)
  }
  p.set(27, 5 + y, '!' + HAL_HI).set(28, 4 + y, '!' + HAL_HI)
  let fig = fray(p.bake(), 2, o.phase)
  glitch(fig, 30 + ((o.phase * 9) % 20), 31 + ((o.phase * 9) % 20), o.phase & 1 ? 2 : -2)

  // The arm and card stay solid.
  const c = new Pix(64, 64)
  if (o.card === 'hold') {
    c.line(40, 26 + y, 46, 34 + y, HAL, 4)
    citation(c, 43, 29 + y, 15, 11)
  } else if (o.card === 'back') {
    c.line(40, 26 + y, 47, 14 + y, HAL, 4)
    citation(c, 44, 4 + y, 13, 10)
  } else {
    c.line(40, 26 + y, 36, 34 + y, HAL, 4)
    citation(c, 19, 25 + y, 26, 17)
  }
  const card = c.bake()
  if (o.card === 'hold') {
    // A pointer that leads nowhere.
    for (let k = 0; k < 6; k++) if (k % 2 === 0) put(card, 59 + k / 2, 28 + y - k, '#f4f0e2')
    put(card, 62, 21 + y, '#c8c0f0')
  }
  if (o.card === 'present') {
    burst(card, 32, 33 + y, 17, 23)
    sparkle(card, 12, 22, 2)
    sparkle(card, 52, 20, 2)
    fig = tint(fig, '#ffffff', 0.15)
  }
  return stack(fig, card)
}

function halSprites(resolved: Surface): ProblemSprites {
  const base: HalPose = { bob: 0, phase: 0, card: 'hold', mouth: 'grin' }
  const walk = [0, -1, -2, -1].map((bob, phase) => hallucination({ ...base, bob, phase }))
  const attack = [
    hallucination({ ...base, bob: -1, phase: 1, card: 'back' }),
    hallucination({ ...base, bob: -1, phase: 2, card: 'present' }),
  ]
  const hurt = tint(hallucination({ ...base, phase: 3, mouth: 'oh' }), '#ff6ad8', 0.3)
  glitch(hurt, 8, 10, 3)
  glitch(hurt, 22, 25, -3)
  glitch(hurt, 44, 46, 2)
  return problem(hallucination(base), walk, attack, hurt, HAL_HI, resolved)
}

// ---------------------------------------------------------------- Runaway Loop

const LOOP = '#f0902a'
const LOOP_DK = '#b8601a'

interface LoopPose {
  rot: number
  step: number
  eyes: 'look' | 'dizzy' | 'fierce'
}

/** A circular arrow on little legs, forever going around again. */
function loopBody(o: LoopPose): Surface {
  const p = new Pix(64, 64)
  const cx = 32
  const cy = 39
  const r0 = 9
  const r1 = 15
  const lift = [[0, 2], [1, 1], [2, 0], [1, 1]][o.step & 3]
  for (const [i, lx] of [[0, 25], [1, 36]]) {
    const up = lift[i]
    p.rect(lx, 52, 3, 8 - up, LOOP_DK).rect(lx - 2 + i * 2, 59 - up, 5, 3, LOOP_DK)
  }
  for (let j = cy - r1 - 1; j <= cy + r1 + 1; j++)
    for (let i = cx - r1 - 1; i <= cx + r1 + 1; i++) {
      const dx = i + 0.5 - cx
      const dy = j + 0.5 - cy
      const r = Math.hypot(dx, dy)
      if (r < r0 || r > r1) continue
      const t = ((((Math.atan2(dy, dx) - o.rot) % Math.PI) + Math.PI) % Math.PI) / Math.PI
      if (t < 0.66) p.set(i, j, LOOP)
    }
  const at = (r: number, a: number): Pt => [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
  for (let k = 0; k < 2; k++) {
    const a = o.rot + k * Math.PI + 0.66 * Math.PI
    p.poly([at(r1 + 4.5, a - 0.05), at(r0 - 4.5, a - 0.05), at((r0 + r1) / 2, a + 0.55)], LOOP)
  }
  const W = '!#fffaf0'
  if (o.eyes === 'dizzy')
    for (const ex of [28, 36]) {
      p.ell(ex, 38, 3, 3, W).set(ex, 38, '!' + INK).set(ex - 1, 37, '!' + INK).set(ex + 1, 39, '!' + INK)
    }
  else {
    p.ell(28, 38, 3, 3.5, W).ell(36, 38, 3, 3.5, W)
    p.rect(29, 38, 2, 2, '!' + INK).rect(37, 38, 2, 2, '!' + INK)
    if (o.eyes === 'fierce') p.line(25, 34, 29, 35, '!' + INK).line(39, 34, 35, 35, '!' + INK)
  }
  p.line(30, 43, 34, 43, '!#5a2a08')
  return p.bake()
}

/** Speed lines trailing off the left side. */
function streaks(s: Surface, seed: number, hex = '#ffd8a8'): Surface {
  const out = copy(s)
  for (let k = 0; k < 4; k++) {
    const y = 28 + ((k * 7 + seed * 5) % 24)
    const len = 3 + ((k + seed) % 3) * 2
    sline(out, 1 + ((k * 3) % 5), y, 1 + ((k * 3) % 5) + len, y, hex)
  }
  return out
}

function loopSprites(resolved: Surface): ProblemSprites {
  const q = Math.PI / 4
  const walk = [0, 1, 2, 3].map((f) => streaks(loopBody({ rot: f * q, step: f, eyes: 'look' }), f))
  const windup = streaks(rescale(loopBody({ rot: 0.5, step: 1, eyes: 'fierce' }), 1.18, 0.84), 1)
  const lunge = streaks(rescale(loopBody({ rot: 1.2, step: 0, eyes: 'fierce' }), 1.38, 1.3, 30, 64), 2)
  const pain = tint(loopBody({ rot: 0.3, step: 1, eyes: 'dizzy' }), '#fff0a0', 0.3)
  sparkle(pain, 24, 18, 1, '#ffe060')
  sparkle(pain, 40, 16, 1, '#ffe060')
  sparkle(pain, 32, 13, 1)
  return problem(loopBody({ rot: 0, step: 1, eyes: 'look' }), walk, [windup, lunge], pain, LOOP, resolved)
}

// ---------------------------------------------------------------- Green PR

const PR_PAGE = '#eef0e4'
const PR_FOLD = '#c8ccbc'
const PR_LEG = '#5a6a5c'

interface PrPose {
  bob: number
  step: number
  lean: number
  badge: 'worn' | 'raise' | 'fling'
  eyes: 'smug' | 'squeeze'
}

/**
 * A pull request on stubby legs: a page of diff with an approving tick on
 * its chest. The added lines are green; one removed line is red and spreading.
 */
function greenPr(o: PrPose): Surface {
  const p = new Pix(64, 64)
  const y = o.bob
  const l = o.lean
  const lift = [[0, 2], [1, 1], [2, 0], [1, 1]][o.step & 3]
  for (const [i, lx] of [[0, 25], [1, 36]]) {
    const up = lift[i]
    p.rect(lx, 53, 3, 8 - up, PR_LEG).rect(lx - 1, 60 - up, 5, 2, PR_LEG)
  }
  // The page, its top leaning with `lean`, and a folded corner.
  p.poly([[19 + l, 10 + y], [40 + l, 10 + y], [46 + l, 16 + y], [45, 54], [19, 54]], PR_PAGE)
  p.poly([[40 + l, 10 + y], [40 + l, 16 + y], [46 + l, 16 + y]], PR_FOLD)
  p.rect(21 + l, 12 + y, 14, 2, '!#5a8ad0')
  // The diff: green additions, gray context and one red removal with a crack.
  const rows: [number, number, string][] = [
    [33, 18, '#4fae5c'], [36, 12, '#4fae5c'], [39, 20, '#9aa4b4'], [42, 15, '#4fae5c'],
    [45, 19, '#d0483c'], [48, 10, '#4fae5c'], [51, 16, '#9aa4b4'],
  ]
  for (const [ry, w, c] of rows) {
    const sh = Math.round((l * (54 - ry)) / 44)
    p.rect(22 + sh, ry + (ry < 44 ? y : 0), w, 1, '!' + c)
  }
  p.line(39, 45, 42, 41 + y, '!#d0483c').line(42, 41 + y, 41, 38 + y, '!#d0483c')
  // Smug eyes: half-lidded and pleased with itself.
  const ey = 22 + y
  for (const ex of [26 + l, 35 + l]) {
    if (o.eyes === 'squeeze') {
      p.line(ex - 2, ey - 1, ex + 2, ey + 1, '!' + INK).line(ex - 2, ey + 1, ex + 2, ey - 1, '!' + INK)
      continue
    }
    p.ell(ex, ey, 3, 2.5, '!#ffffff')
    p.rect(ex - 3, ey - 2, 6, 1, '!' + INK)
    p.rect(ex - 1, ey, 2, 2, '!' + INK)
  }
  for (let x = 27; x <= 35; x++) p.set(x + l, 28 + y - (x === 27 || x === 35 ? 1 : 0), '!' + INK)
  const body = p.bake()

  // The approving badge: worn on the chest, raised, or flung.
  const b = new Pix(64, 64)
  if (o.badge === 'worn') {
    b.ell(15 + l, 30 + y, 6, 6, TICK)
    tick(b, 12 + l, 30 + y, 2, '!#ffffff', 1)
  } else if (o.badge === 'raise') {
    b.line(19 + l, 28 + y, 12 + l, 16 + y, PR_PAGE, 3)
    b.ell(11 + l, 11 + y, 7, 7, TICK)
    tick(b, 7 + l, 11 + y, 3, '!#ffffff', 1)
  } else {
    b.line(19 + l, 28 + y, 8 + l, 30 + y, PR_PAGE, 3)
    b.ell(32, 33, 9, 8, TICK)
    tick(b, 27, 33, 3, '!#ffffff', 2)
  }
  const badge = b.bake()
  if (o.badge === 'fling') burst(badge, 32, 33, 11, 16, '#b8f0c0')
  return stack(body, badge)
}

function greenPrSprites(resolved: Surface): ProblemSprites {
  const base: PrPose = { bob: 0, step: 1, lean: 0, badge: 'worn', eyes: 'smug' }
  const walk = [
    { bob: 0, step: 0, lean: -1 },
    { bob: -1, step: 1, lean: 0 },
    { bob: 0, step: 2, lean: 1 },
    { bob: -1, step: 3, lean: 0 },
  ].map((w) => greenPr({ ...base, ...w }))
  const attack = [greenPr({ ...base, lean: -2, badge: 'raise' }), greenPr({ ...base, lean: 2, badge: 'fling' })]
  const pain = tint(greenPr({ ...base, eyes: 'squeeze', lean: -1 }), '#ff8a7a', 0.3)
  const set = problem(greenPr(base), walk, attack, pain, TICK, resolved)
  // It stands as a resolved file with its tick on backwards, until it is found out.
  return { ...set, stand: tidyFile(true, true) }
}

// ---------------------------------------------------------------- Overthinker

const OT = '#6f7d92'
const OT_DK = '#4e5a6c'
const OT_SCREEN = '#2e2210'
const OT_GLOW = '#ffc060'
const OT_AMBER = '#f0b030'

interface OtPose {
  bob: number
  step: number
  /** Rotation of the tape reels, in eighths of a turn. */
  reel: number
  arms: 'down' | 'raise' | 'slam'
  eyes: 'look' | 'up' | 'strain' | 'wince'
  /** Dots in the thought bubble, or -1 for no bubble. */
  dots: number
}

/** A fan-fold printout seen edge on: cream sheets with the folds marked. */
function printout(p: Pix, x: number, y: number, w: number, h: number): void {
  p.rect(x, y, w, h, CREAM)
  for (let j = y + 1; j < y + h; j += 2) p.rect(x + 1, j, w - 2, 1, '!' + (j & 2 ? '#d8d0b8' : '#e8e2cc'))
  for (let j = y; j < y + h; j += 4) p.set(x, j, '!#9aa4b4').set(x + w - 1, j + 2, '!#9aa4b4')
}

/**
 * A big hunched mainframe on stubby feet, its screen-face frowning in thought,
 * tape reels turning slowly, a thought bubble when it stops to think.
 */
function overthinker(o: OtPose): Surface {
  const p = new Pix(64, 64)
  const crouch = o.arms === 'raise' ? 6 : o.arms === 'slam' ? 3 : 0
  const y = o.bob + crouch
  const lift = [[0, 2], [1, 1], [2, 0], [1, 1]][o.step & 3]
  p.rect(13, 57 - lift[0], 11, 5, OT_DK).rect(38, 57 - lift[1], 11, 5, OT_DK)
  // The cabinet, wider at the base, and the screen-head hunched forward on top.
  p.poly([[10, 26 + y], [52, 22 + y], [56, 59], [6, 59]], OT)
  p.poly([[6, 10 + y], [42, 6 + y], [46, 27 + y], [9, 29 + y]], OT_DK)
  p.rect(11, 12 + y, 30, 13, '!' + OT_SCREEN)
  // Tape reels.
  for (const cx of [20, 40]) {
    p.ell(cx, 38 + y / 2, 6.5, 6.5, '#c8ccd4').ell(cx, 38 + y / 2, 2, 2, '!#2a2f3a')
    for (let k = 0; k < 3; k++) {
      const a = ((o.reel + (cx > 30 ? 1 : 0)) * Math.PI) / 4 + (k * 2 * Math.PI) / 3
      p.line(cx + Math.cos(a) * 2.5, 38 + y / 2 + Math.sin(a) * 2.5, cx + Math.cos(a) * 5, 38 + y / 2 + Math.sin(a) * 5, '!#3a404c')
    }
  }
  // Status lights: amber while it works something out, all red on the wind-up.
  for (let k = 0; k < 7; k++) {
    const on = o.arms === 'raise' ? '!#e85040' : (k + o.reel) % 3 === 0 ? '!' + OT_AMBER : '!#3a404c'
    p.rect(13 + k * 6, 48 + Math.round(y / 3), 3, 2, on)
  }
  for (const vy of [52, 54]) p.rect(12, vy + Math.round(y / 4), 40, 1, '!' + OT_DK)

  // The face on the screen.
  const g = '!' + OT_GLOW
  const ey = 17 + y
  if (o.eyes === 'wince') {
    for (const ex of [19, 32]) p.line(ex - 2, ey - 2, ex + 2, ey, g).line(ex + 2, ey, ex - 2, ey + 2, g)
  } else if (o.eyes === 'strain') {
    for (const ex of [19, 32]) p.rect(ex - 3, ey, 7, 2, g)
    p.line(15, ey - 4, 22, ey - 1, g).line(36, ey - 4, 29, ey - 1, g)
  } else {
    const up = o.eyes === 'up'
    for (const ex of [19, 32]) {
      p.rect(ex - 2, ey - 1, 5, 4, g).rect(ex + (up ? 1 : 0), ey + (up ? -1 : 0), 2, 2, '!' + OT_SCREEN)
    }
    // A furrowed brow, heavier on one side: considering it.
    p.line(15, ey - 4, 22, ey - 3, g).line(29, ey - 3, 36, ey - 5, g)
  }
  p.rect(22, ey + 5, 7, 1, g)

  // Cable arms.
  if (o.arms === 'down') {
    p.line(9, 30 + y, 4, 48 + y, OT_DK, 4).ell(4, 50 + y, 3.5, 3, OT)
    p.line(53, 27 + y, 59, 46 + y, OT_DK, 4).ell(59, 48 + y, 3.5, 3, OT)
  } else if (o.arms === 'raise') {
    p.line(9, 30 + y, 6, 8, OT_DK, 4).ell(7, 6, 3.5, 3, OT)
    p.line(53, 27 + y, 56, 8, OT_DK, 4).ell(56, 6, 3.5, 3, OT)
  } else {
    p.line(9, 30 + y, 14, 42, OT_DK, 4).line(53, 27 + y, 48, 42, OT_DK, 4)
  }
  const body = p.bake()

  const top = new Pix(64, 64)
  if (o.arms === 'raise') printout(top, 8, 0, 48, 9)
  if (o.arms === 'slam') {
    // The whole reasoning trace at once, unfolding toward the viewer.
    top.poly([[16, 40], [48, 40], [62, 63], [2, 63]], CREAM)
    for (let j = 43; j < 63; j += 3) {
      const half = 16 + ((j - 40) * 14) / 23
      top.rect(Math.round(32 - half) + 2, j, Math.round(half * 2) - 4, 1, '!' + (j & 1 ? '#9aa4b4' : '#c8c2b0'))
    }
    top.ell(14, 42, 3.5, 3, OT).ell(49, 42, 3.5, 3, OT)
  }
  const out = stack(body, top.bake())
  if (o.arms === 'slam') burst(out, 32, 50, 20, 27)
  if (o.dots >= 0) {
    // The thought bubble, top right, with a trail of puffs down to the head.
    const b = new Pix(64, 64)
    b.ell(52, 7, 11, 6.5, '#ffffff').ell(41, 15, 2, 2, '#ffffff').ell(38, 19 + y, 1.5, 1.5, '#ffffff')
    for (let k = 0; k < o.dots; k++) b.rect(45 + k * 5, 7, 3, 3, '!' + INK)
    return stack(out, b.bake())
  }
  return out
}

function overthinkerSprites(resolved: Surface): ProblemSprites {
  const base: OtPose = { bob: 0, step: 1, reel: 0, arms: 'down', eyes: 'look', dots: -1 }
  const walk = [0, 1, 2, 3].map((f) => overthinker({ ...base, bob: f & 1, step: f, reel: f }))
  const ponder = [1, 2, 3].map((dots) => overthinker({ ...base, eyes: 'up', dots }))
  const attack = [
    overthinker({ ...base, arms: 'raise', eyes: 'strain' }),
    overthinker({ ...base, arms: 'slam', eyes: 'strain', step: 0 }),
  ]
  const pain = tint(overthinker({ ...base, eyes: 'wince' }), '#ffffff', 0.3)
  const set = problem(overthinker({ ...base, eyes: 'up', dots: 3 }), walk, attack, pain, OT_GLOW, resolved)
  return { ...set, ponder }
}

// ---------------------------------------------------------------- Sub-agent

const SUB = '#7cc4a4'
const SUB_DK = '#4f8f74'
const SUB_SCREEN = '#14302a'
const SUB_GLOW = '#b8ffd8'
const TAG_STRING = '#d04a4a'

interface SubPose {
  /** Which leg is up: 0 none, 1 left, 2 right. */
  step: 0 | 1 | 2
  bob: number
  face: 'eager' | 'busy' | 'beam' | 'dazed'
  /** The task tag swings: -1 left, 0 hanging, 1 right. */
  swing: number
}

/** The task tag: a little card with an empty checkbox and two lines, on a string. */
function taskTag(p: Pix, x: number, y: number, swing: number): void {
  const tx = x + 4 + swing * 2
  const ty = y + 3
  p.line(x, y, tx + 2, ty, '!' + TAG_STRING)
  p.poly([[tx, ty + 1], [tx + 2, ty - 1], [tx + 9, ty - 1], [tx + 9, ty + 8], [tx, ty + 8]], '#f4ecd0')
  p.set(tx + 2, ty + 1, '!' + TAG_STRING)
  p.rect(tx + 2, ty + 3, 3, 3, '!' + INK).rect(tx + 3, ty + 4, 1, 1, '!#f4ecd0')
  p.rect(tx + 6, ty + 3, 2, 1, '!#8a94a8').rect(tx + 6, ty + 5, 2, 1, '!#8a94a8')
}

/** A little terminal on legs with a task tag on its antenna: delegated, and keen about it. */
function subagent(o: SubPose): Surface {
  const p = new Pix(64, 64)
  const y = o.bob
  // Legs and feet.
  for (const [i, lx] of [[1, 26], [2, 35]] as const) {
    const up = o.step === i ? 2 : 0
    p.rect(lx, 50 + y, 3, 10 - up - y, SUB_DK).rect(lx - 1, 59 - up, 5, 3, SUB_DK)
  }
  // The case, a keyboard ledge and the screen.
  p.rect(20, 30 + y, 24, 20, SUB)
  p.rect(18, 46 + y, 28, 4, SUB_DK)
  for (let x = 20; x < 44; x += 3) p.set(x, 47 + y, '!#a8dcc4')
  p.rect(23, 33 + y, 18, 11, SUB_SCREEN)
  const g = '!' + SUB_GLOW
  if (o.face === 'eager') {
    p.rect(27, 36 + y, 2, 2, g).rect(35, 36 + y, 2, 2, g).rect(30, 41 + y, 4, 1, g)
  } else if (o.face === 'busy') {
    // Eyes up at the next task, cursor blinking.
    p.rect(27, 35 + y, 2, 2, g).rect(35, 35 + y, 2, 2, g).rect(30, 41 + y, 2, 1, g)
  } else if (o.face === 'beam') {
    for (const ex of [26, 34]) p.line(ex, 37 + y, ex + 1, 36 + y, g).line(ex + 2, 36 + y, ex + 3, 37 + y, g)
    p.rect(29, 40 + y, 6, 1, g).rect(30, 41 + y, 4, 1, g)
  } else {
    for (const ex of [26, 35]) p.line(ex, 35 + y, ex + 2, 37 + y, g).line(ex + 2, 35 + y, ex, 37 + y, g)
    p.rect(30, 41 + y, 4, 1, g)
  }
  // Antenna with the task tag on it.
  p.rect(31, 19 + y, 2, 11, SUB_DK).ell(32, 18 + y, 2, 2, '#e8d070')
  taskTag(p, 33, 18 + y, o.swing)
  return p.bake()
}

function subSprites(resolved: Surface): ProblemSprites {
  const base: SubPose = { step: 0, bob: 0, face: 'eager', swing: 0 }
  const walk = (
    [
      { step: 1, bob: 0, swing: -1 },
      { step: 0, bob: -1, swing: 0 },
      { step: 2, bob: 0, swing: 1 },
      { step: 0, bob: -1, swing: 0 },
    ] as const
  ).map((w) => subagent({ ...base, ...w }))
  const windup = subagent({ ...base, face: 'busy', bob: -1, swing: -1 })
  sparkle(windup, 32, 14, 1, '#fff2a0')
  const send = subagent({ ...base, face: 'beam', swing: 1 })
  // The task, delegated onward: a flash off the antenna.
  burst(send, 32, 18, 4, 8, '#fff2a0')
  sparkle(send, 32, 6, 2)
  const pain = tint(subagent({ ...base, face: 'dazed', bob: 1, swing: 1 }), '#ffffff', 0.3)
  sparkle(pain, 22, 22, 1, '#fff2a0')
  sparkle(pain, 44, 28, 1)
  return problem(subagent(base), walk, [windup, send], pain, SUB_GLOW, resolved)
}

// ---------------------------------------------------------------- Trash Mountain

/** World size of Trash Mountain's frames: 64 texels span this many tiles. */
export const TRASH_SCALE = 1.75

const PAPER = ['#f2ecd8', '#f8f6ee', '#dfe6ee', '#e6dcbc', '#d9b86a', '#d4e4c8', '#ece0d0']
const HEAP_SHADE = '#6e6a5c'
const HEAP_INK = '#5a6070'

interface TrashPose {
  /** 0..3: which way the loose sheets on top have settled. */
  shift: number
  arms: 'rest' | 'lift' | 'throw'
  eyes: 'look' | 'glare'
}

/** One sheet of generated paper: a slightly skewed page with a few lines of text on it. */
function sheet(p: Pix, x: number, y: number, w: number, h: number, skew: number, k: number): void {
  const base = PAPER[hash(k, 3) % PAPER.length]
  const col = mix(base, '#ffffff', (hash(k, 5) % 5) / 40)
  p.poly([[x + skew, y], [x + w + skew, y], [x + w, y + h], [x, y + h]], col)
  const lines = Math.min(3, (h - 1) >> 1)
  for (let j = 0; j < lines; j++) {
    const lw = Math.max(2, w - 3 - (hash(k, 11 + j) % 4))
    p.rect(Math.round(x + 1 + skew / 2), y + 1 + j * 2, lw, 1, '!' + (base === '#d9b86a' ? '#8a6a2a' : '#9aa0ae'))
  }
}

/** Continuous-feed printout folding down the side, with its row of sprocket holes. */
function feedPrintout(p: Pix, x: number, y0: number, y1: number, w: number): void {
  for (let y = y0, k = 0; y < y1; y += 5, k++) {
    const dx = k & 1 ? 2 : 0
    p.poly([[x + dx, y], [x + w + dx, y], [x + w + 2 - dx, y + 5], [x + 2 - dx, y + 5]], k & 1 ? '#e2ecd8' : '#eef4e6')
    p.rect(x + dx + 1, y + 2, 1, 1, '!#9aa49a').rect(x + w + dx - 2, y + 2, 1, 1, '!#9aa49a')
    p.rect(x + dx + 3, y + 2, w - 6, 1, '!#8fb48a')
  }
}

/** A mountain of unreviewed generated files with a pair of eyes somewhere in the middle. */
function trashHeap(o: TrashPose): Surface {
  const p = new Pix(64, 64)
  // The pile: lumpy, wide at the base, narrowing to a peak.
  const edge: Pt[] = []
  for (let y = 60; y >= 7; y -= 3) edge.push([31 - (3 + ((y - 6) * 26) / 54) - (hash(y, 1) % 3), y])
  edge.push([29, 5], [34, 5])
  for (let y = 7; y <= 60; y += 3) edge.push([33 + 3 + ((y - 6) * 26) / 54 + (hash(y, 2) % 3), y])
  p.ell(32, 60, 29, 3.5, '#565246')
  p.poly(edge, HEAP_SHADE)

  // Sheets, back to front: lower rows first, so the top of the pile sits on them.
  let k = 0
  for (let y = 54; y >= 8; y -= 4) {
    const half = 3 + ((y - 6) * 24) / 54
    const n = Math.max(1, Math.ceil((2 * half) / 9))
    for (let i = 0; i < n; i++, k++) {
      const w = 8 + (hash(k, 7) % 5)
      const h = 5 + (hash(k, 9) % 3)
      const x = Math.round(32 - half + (2 * half * (i + 0.5)) / n - w / 2 + (hash(k, 13) % 3) - 1)
      // The loose sheets near the top shuffle from frame to frame.
      const loose = y < 22 ? ((o.shift + i) & 1 ? 1 : -1) : 0
      sheet(p, x + loose, y - (hash(k, 17) % 2), w, h, (hash(k, 19) % 5) - 2, k)
    }
  }
  feedPrintout(p, 9, 30, 58, 7)

  // A few labels nobody will read.
  p.rect(36, 44, 13, 7, '#d9b86a').txt('TODO', 37, 45, '!#5a3a10', F3)
  p.rect(13, 22 + (o.shift & 1), 16, 7, '#f8f6ee').txt('FINAL', 14, 23 + (o.shift & 1), '!' + HEAP_INK, F3)
  p.rect(41, 26, 9, 7, '#dfe6ee').txt('V2', 42, 27, '!' + HEAP_INK, F3)

  // Eyes in a gap between the sheets.
  p.ell(30, 36, 9, 4.5, '!#2a2620')
  const W = '!#f4f0e2'
  for (const ex of [26, 34]) {
    p.ell(ex, 36, 2.6, 2.6, W)
    p.rect(ex, 36, 2, 2, '!#141210')
    if (o.eyes === 'glare') p.line(ex - 3, ex < 30 ? 32 : 34, ex + 2, ex < 30 ? 34 : 32, '!#2a2620')
    else p.rect(ex - 2, 33, 5, 1, '!#2a2620')
  }

  // Arms of folded printout: resting on the pile, gathering an armful, flinging it.
  if (o.arms === 'rest') {
    p.line(12, 42, 6, 52, '#e2ecd8', 3).line(52, 42, 58, 52, '#e2ecd8', 3)
  } else if (o.arms === 'lift') {
    p.line(14, 38, 12, 22, '#e2ecd8', 3).line(12, 22, 16, 12, '#e2ecd8', 3)
    p.line(50, 38, 52, 22, '#e2ecd8', 3).line(52, 22, 48, 12, '#e2ecd8', 3)
    for (let j = 0; j < 4; j++) sheet(p, 14 + j * 2, 4 + j * 2, 34 - j * 4, 5, j - 1, 90 + j)
  } else {
    p.line(14, 36, 6, 30, '#e2ecd8', 3).line(50, 36, 58, 30, '#e2ecd8', 3)
  }
  const heap = p.bake()
  if (o.arms !== 'throw') return heap

  // The armful on its way: pages spread toward the viewer.
  const t = new Pix(64, 64)
  const flying: [number, number, number][] = [[4, 10, -2], [20, 4, 1], [38, 8, -1], [50, 16, 2], [8, 24, 1], [44, 28, -2]]
  flying.forEach(([x, y, sk], i) => sheet(t, x, y, 11, 7, sk, 70 + i))
  const pages = t.bake()
  burst(pages, 32, 22, 8, 13)
  return stack(heap, pages)
}

function trashSprites(resolved: Surface): ProblemSprites {
  const base: TrashPose = { shift: 0, arms: 'rest', eyes: 'look' }
  const stand = trashHeap(base)
  const walk = [0, 1, 2, 3].map((shift) => trashHeap({ ...base, shift }))
  const attack = [trashHeap({ ...base, arms: 'lift', eyes: 'glare' }), trashHeap({ ...base, arms: 'throw', eyes: 'glare' })]
  const pain = tint(trashHeap({ ...base, eyes: 'glare' }), '#ffffff', 0.3)
  const set = problem(stand, walk, attack, pain, '#d9b86a', resolved)
  // The pile is drawn big; as it settles into the tidy file it shrinks back to one tile.
  const k = 1 / TRASH_SCALE
  set.resolving = set.resolving.map((f, i) => (i === 0 ? f : rescale(f, k, k)))
  set.scale = TRASH_SCALE
  return set
}

// ---------------------------------------------------------------- Flaky Test

const FT_BOARD = '#a8784a'
const FT_PAPER = '#f4f2e6'
const FT_CLIP = '#b8c0cc'
const FT_LEG = '#6a5440'
const FT_CROSS = '#d0483c'

interface FtPose {
  bob: number
  step: number
  lean: number
  /** Which rows pass: the results swap from frame to frame. */
  flip: number
  /** How far the loose flakes have drifted (0..3). */
  drift: number
  arm: 'down' | 'raise' | 'fling'
  eyes: 'shifty' | 'squeeze'
}

/** An X of two short strokes centered on (x, y), r pixels out. */
function cross(p: Pix, x: number, y: number, r: number, col: string, w = 1): Pix {
  return p.line(x - r, y - r, x + r, y + r, col, w).line(x - r, y + r, x + r, y - r, col, w)
}

/**
 * A test report on a clipboard, on stubby legs: rows of results that cannot
 * make up their minds, green ticks and red crosses trading places, and flakes
 * chipping off its edges. Its eyes dart about, unsure whether it passed.
 */
function flakyTest(o: FtPose): Surface {
  const p = new Pix(64, 64)
  const y = o.bob
  const l = o.lean
  const lift = [[0, 2], [1, 1], [2, 0], [1, 1]][o.step & 3]
  for (const [i, lx] of [[0, 24], [1, 36]]) {
    const up = lift[i]
    p.rect(lx, 52, 3, 9 - up, FT_LEG).rect(lx - 1, 60 - up, 5, 2, FT_LEG)
  }
  // The board, its top leaning with `lean`, the paper and the clip.
  p.poly([[16 + l, 12 + y], [47 + l, 12 + y], [48, 54], [15, 54]], FT_BOARD)
  p.poly([[19 + l, 16 + y], [44 + l, 16 + y], [45, 51], [18, 51]], FT_PAPER)
  p.rect(25 + l, 8 + y, 14, 7, FT_CLIP).rect(29 + l, 6 + y, 6, 3, FT_CLIP).rect(30 + l, 7 + y, 4, 1, '!#5a6070')
  // Chips missing from its edges.
  for (const [cx, cy] of [[16, 20], [47, 30], [15, 44], [48, 47], [41, 54]]) {
    const sh = Math.round((l * (54 - cy)) / 44)
    const cyy = cy + (cy < 44 ? y : 0)
    p.set(cx + sh, cyy, null).set(cx + sh, cyy + 1, null)
  }
  // Thin arms, one holding up or flinging a failed result.
  p.line(15 + l, 30 + y, 11 + l, 40 + y, FT_LEG, 2)
  if (o.arm === 'down') p.line(48 + l, 30 + y, 52 + l, 40 + y, FT_LEG, 2)
  else if (o.arm === 'raise') p.line(48 + l, 28 + y, 53 + l, 16 + y, FT_LEG, 2)
  else p.line(48 + l, 30 + y, 56 + l, 32 + y, FT_LEG, 2)
  const body = p.bake()

  // The report, flat on the paper: a header rule, the face and the results.
  const q = new Pix(64, 64)
  q.rect(21 + l, 17 + y, 21, 1, '!#5a8ad0')
  // Worried, darting eyes under brows raised in the middle.
  const ey = 22 + y
  const look = o.flip & 1 ? 1 : -1
  for (const [k, ex] of [[0, 27 + l], [1, 36 + l]]) {
    if (o.eyes === 'squeeze') {
      const d = k ? -1 : 1
      q.line(ex - 2 * d, ey - 2, ex + d, ey, '!' + INK).line(ex + d, ey, ex - 2 * d, ey + 2, '!' + INK)
      continue
    }
    q.ell(ex, ey, 3.6, 3.1, '!#a8a498').ell(ex, ey, 3, 2.5, '!#ffffff')
    q.rect(ex - 1 + look, ey - 1, 2, 2, '!' + INK)
    if (k) q.line(ex - 2, ey - 4, ex + 2, ey - 5, '!' + INK)
    else q.line(ex - 2, ey - 5, ex + 2, ey - 4, '!' + INK)
  }
  for (let x = 29; x <= 35; x++) q.set(x + l, 27 + y + ((x >> 1) & 1), '!' + INK)
  // The results: alternate rows pass and fail, and swap with `flip`.
  for (let r = 0; r < 4; r++) {
    const ry = 32 + r * 5
    const sh = Math.round((l * (54 - ry)) / 44)
    const yy = ry + (ry < 44 ? y : 0)
    if ((r + o.flip) & 1) cross(q, 23 + sh, yy, 1.5, '!' + FT_CROSS)
    else tick(q, 21 + sh, yy, 1, '!' + TICK, 1)
    q.rect(28 + sh, yy, [12, 9, 14, 10][r], 1, '!#9aa4b4')
  }
  const report = q.bake({ outline: null, shade: false })

  // Loose flakes drifting away, and the failed result it throws.
  const f = new Pix(64, 64)
  const d = o.drift
  for (const [fx, fy, c] of [[11, 18, FT_PAPER], [51, 24, FT_BOARD], [9, 48, FT_BOARD], [54, 44, FT_PAPER]] as const)
    f.rect(fx + (fx < 32 ? -d : d), fy + d * 2, 2, 2, c)
  if (o.arm === 'raise') cross(f.ell(54 + l, 11 + y, 6, 6, FT_PAPER), 54 + l, 11 + y, 3, '!' + FT_CROSS, 2)
  if (o.arm === 'fling') cross(f.ell(32, 34, 8, 7, FT_PAPER), 32, 34, 4, '!' + FT_CROSS, 2)
  const flakes = f.bake()
  if (o.arm === 'fling') burst(flakes, 32, 34, 10, 15, '#ffb0a8')
  return stack(body, report, flakes)
}

function flakySprites(resolved: Surface): ProblemSprites {
  const base: FtPose = { bob: 0, step: 1, lean: 0, flip: 0, drift: 0, arm: 'down', eyes: 'shifty' }
  const walk = [
    { bob: 0, step: 0, lean: -1, flip: 0, drift: 0 },
    { bob: -1, step: 1, lean: 0, flip: 1, drift: 1 },
    { bob: 0, step: 2, lean: 1, flip: 0, drift: 2 },
    { bob: -1, step: 3, lean: 0, flip: 1, drift: 3 },
  ].map((w) => flakyTest({ ...base, ...w }))
  const attack = [flakyTest({ ...base, lean: -2, arm: 'raise', flip: 1 }), flakyTest({ ...base, lean: 2, arm: 'fling' })]
  const pain = tint(flakyTest({ ...base, eyes: 'squeeze', lean: -1, drift: 2 }), '#ff8a7a', 0.3)
  return problem(flakyTest(base), walk, attack, pain, TICK, resolved)
}

// ---------------------------------------------------------------- pickups (32x32, placed on the floor)

function chips(p: Pix, x: number, base: number, n: number, col: string, mark = false): void {
  for (let i = 0; i < n; i++) {
    const y = base - i * 3
    p.rect(x - 6, y, 13, 3, col)
    for (const dx of [-4, 0, 4]) p.set(x + dx, y + 1, '!' + CREAM)
  }
  const top = base - (n - 1) * 3
  p.ell(x + 0.5, top, 6.5, 2.5, mix(col, '#ffffff', 0.25))
  if (mark) p.rect(x - 1, top - 1, 3, 1, '!' + CREAM).rect(x, top, 1, 1, '!' + CREAM)
}

function pkTokens(): Surface {
  const p = new Pix(32, 32)
  chips(p, 19, 22, 5, '#2fa89a', true)
  chips(p, 11, 26, 3, '#2fa89a', true)
  chips(p, 24, 28, 1, '#2fa89a')
  return p.bake({ deep: false })
}

function pkTokensSmall(): Surface {
  const p = new Pix(32, 32)
  chips(p, 14, 27, 2, '#2fa89a', true)
  chips(p, 21, 28, 1, '#2fa89a')
  return p.bake({ deep: false })
}

function pkContext(): Surface {
  const p = new Pix(32, 32)
  p.rect(3, 14, 26, 10, '#2f8a4a')
  for (const x of [5, 12, 19]) p.rect(x, 16, 5, 5, '!#20242c')
  for (let x = 4; x < 28; x += 2) p.rect(x, 24, 1, 3, '!#e8b830')
  p.set(15, 24, null).set(15, 25, null).set(15, 26, null)
  p.ell(25, 10, 5.5, 5.5, CREAM)
  p.rect(24, 7, 2, 7, '!#2fbf5a').rect(22, 9, 6, 2, '!#2fbf5a')
  return p.bake({ deep: false })
}

function pkCompaction(): Surface {
  const p = new Pix(32, 32)
  p.rect(2, 27, 28, 3, '#5a6270')
  p.rect(3, 9, 6, 18, '#7a828e').rect(23, 9, 6, 18, '#7a828e')
  p.rect(29, 15, 2, 4, '#5a6270').rect(31, 11, 1, 12, '!#c8ccd4')
  p.rect(9, 8, 5, 2, '#e8c460').rect(9, 10, 14, 17, '#e8c460')
  for (let y = 11; y < 26; y++) p.set(15, y, y & 1 ? '!#5a5a5a' : '!#c8c8c8').set(16, y, y & 1 ? '!#c8c8c8' : '!#5a5a5a')
  p.rect(14, 12, 4, 3, '!#e0e4ea')
  for (const x of [1, 30]) p.set(x, 5, '!#ffd24a')
  p.line(1, 3, 3, 5, '!#ffd24a').line(1, 7, 3, 5, '!#ffd24a').line(30, 3, 28, 5, '!#ffd24a').line(30, 7, 28, 5, '!#ffd24a')
  return p.bake()
}

function pkSkill(): Surface {
  const p = new Pix(32, 32)
  p.poly([[5, 3], [22, 3], [27, 8], [27, 30], [5, 30]], '#f4f0e2')
  p.poly([[22, 3], [27, 8], [22, 8]], '#c8c2b0')
  p.txt('SKILL', 7, 9, '!#7a3aa8', F3).txt('.MD', 7, 15, '!#7a3aa8', F3)
  for (const [y, w] of [[22, 16], [25, 12], [28, 18]]) p.rect(8, y, w, 1, '!#9aa4b4')
  const out = p.bake()
  sparkle(out, 2, 6, 1)
  sparkle(out, 29, 18, 1)
  return out
}

function pkSandbox(): Surface {
  const p = new Pix(32, 32)
  p.poly([[7, 15], [25, 15], [23, 23], [9, 23]], '#a8723c')
  p.ell(16, 15, 9, 2.5, '#e2c27e')
  for (const [x, y] of [[12, 14], [16, 16], [19, 14]]) p.set(x, y, '!#b89448')
  p.ell(12, 13, 2, 1.5, '#e2c27e').rect(11, 11, 2, 2, '#e2c27e')
  p.line(22, 7, 20, 13, '!#6a4a2a').rect(19, 13, 3, 2, '!#c0c8d0')
  const out = p.bake()
  dotted(out, [[3, 3], [28, 3], [28, 16], [16, 29], [3, 16]], '#4fb6ff')
  return out
}

function pkGpu(): Surface {
  const p = new Pix(32, 32)
  p.rect(1, 9, 3, 16, '#b8bcc4')
  p.rect(4, 10, 26, 14, '#2a7a4a').rect(5, 11, 24, 10, '#3a3f48')
  for (const cx of [11, 23]) {
    p.ell(cx, 16, 4.5, 4.5, '#1c2026')
    p.line(cx - 3, 14, cx + 3, 18, '!#6a7282').line(cx - 3, 18, cx + 3, 14, '!#6a7282').set(cx, 16, '!#c8ccd4')
  }
  for (let x = 7; x < 27; x += 2) p.rect(x, 24, 1, 3, '!#e8b830')
  return p.bake()
}

function pkFloppy(): Surface {
  const p = new Pix(32, 32)
  p.poly([[5, 4], [26, 4], [28, 6], [28, 28], [5, 28]], '#2c3e8c')
  p.rect(11, 4, 12, 9, '#b8bcc6').rect(18, 6, 3, 5, '!#2c3e8c')
  p.rect(8, 16, 17, 11, '#f0ece0').rect(10, 19, 13, 1, '!#c04848').rect(10, 22, 9, 1, '!#8a94a8')
  p.rect(6, 25, 1, 2, '!#14204a')
  return p.bake()
}

function pkToolEvals(): Surface {
  const p = new Pix(32, 32)
  p.rect(6, 5, 20, 26, '#a8692e')
  p.rect(8, 8, 16, 21, '#f4f0e4')
  p.rect(12, 3, 8, 4, '#b8bcc6')
  for (let k = 0; k < 3; k++) {
    const y = 10 + k * 4
    p.rect(10, y, 3, 3, '!#5a5a5a').set(11, y + 1, '!#2fbf5a')
    p.rect(14, y + 1, 8 - k * 2, 1, '!#9aa4b4')
  }
  for (const [x, h, c] of [[10, 3, '#4fb6ff'], [13, 5, '#2fbf5a'], [16, 4, '#ffc23a'], [19, 6, '#2fbf5a']] as const)
    p.rect(x, 27 - h, 2, h, '!' + c)
  return p.bake()
}

function pkToolVerifier(): Surface {
  const p = new Pix(32, 32)
  p.rect(5, 22, 23, 7, CREAM).ell(5, 25.5, 2, 3.5, '#d8d0b4').ell(28, 25.5, 2, 3.5, '#d8d0b4')
  p.rect(18, 23, 1, 5, '!#b83030').rect(18, 25, 6, 1, '!#b83030')
  p.ell(12, 4, 4, 3, '#8a4a24').rect(10, 6, 4, 6, '#8a4a24')
  p.rect(5, 12, 14, 8, '#c89a3c').rect(4, 19, 16, 2, '#a87c2c')
  p.rect(9, 13, 2, 6, '!#5a3a10').rect(9, 15, 7, 2, '!#5a3a10')
  return p.bake()
}

// ---------------------------------------------------------------- tools in first person

const GLOVE = '#8cc0e4'

function glove(p: Pix, x: number, y: number): void {
  p.rect(x - 11, y + 7, 22, TOOL_H - y - 7, '#2e3c60').rect(x - 11, y + 7, 22, 3, '#45578a')
  p.ell(x, y + 2, 12, 8.5, GLOVE)
  for (let k = 0; k < 4; k++) p.ell(x - 7.5 + k * 5, y - 5, 3, 3.3, k & 1 ? '#80b6dc' : GLOVE)
  p.ell(x - 12, y + 1, 3.5, 6, '#9ccdee')
}

/** fx: 0 none, 1 fading, 2 full flash. */
type ToolDraw = (r: number, fx: number) => Surface

const linter: ToolDraw = (r, fx) => {
  const p = new Pix(TOOL_W, TOOL_H)
  const y = r + 6
  p.rect(53, 34 + y, 6, 26, '#3a8a8a')
  p.rect(37, 28 + y, 3, 8, '#7a828e').rect(72, 28 + y, 3, 8, '#7a828e').rect(37, 34 + y, 38, 3, '#7a828e')
  p.rect(38, 15 + y, 36, 14, '#ece6d2')
  p.poly([[66, 15 + y], [74, 15 + y], [74, 9 + y]], '#f8f4ea')
  p.rect(34, 16 + y, 4, 12, '#5a6272').rect(74, 16 + y, 4, 12, '#5a6272')
  for (let x = 40; x < 72; x++) p.set(x, 23 + y + ((x >> 1) & 1), '!#e03838')
  for (const [x, yy] of [[44, 18], [61, 26], [67, 19]]) p.set(x, yy + y, '!#8a8a9a')
  glove(p, 56, 58 + y)
  const out = p.bake()
  if (fx) {
    const top = fx === 2 ? 2 : 0
    for (let k = 0; k < 3; k++) {
      const x0 = 34 + k * 14
      if (fx === 1 && k === 1) continue
      for (let x = 0; x < 14; x++) {
        const wy = top + k * 3 + ((x >> 1) & 1)
        put(out, x0 + x, wy, '#ff5050')
        put(out, x0 + x, wy + 1, '#b82828')
      }
    }
    for (const [x, yy] of [[30, 12], [80, 8], [56, 2], [44, 10], [70, 13]]) put(out, x, yy - (fx === 1 ? 4 : 0), '#c8ccd4')
    if (fx === 2) {
      sparkle(out, 28, 6)
      sparkle(out, 84, 10)
    }
  }
  return out
}

const unittest: ToolDraw = (r, fx) => {
  const p = new Pix(TOOL_W, TOOL_H)
  const y = r
  p.rect(52, 14 + y + (fx === 2 ? 3 : 0), 8, 9, '#d04a3a')
  p.rect(42, 22 + y, 28, 26, '#4c5564')
  p.rect(46, 26 + y, 20, 12, fx === 2 ? '!#3cf070' : '!#0b2a18')
  tick(p, 51, 32 + y, 2, fx === 2 ? '!#ffffff' : '!#4ff07a', 1)
  p.txt('TEST', 49, 41 + y, '!#c8d0da', F3)
  glove(p, 56, 58 + y)
  const out = p.bake()
  if (fx) {
    const t = new Pix(TOOL_W, TOOL_H)
    if (fx === 2) tick(t, 45, 10, 6, TICK, 4)
    else tick(t, 49, 5, 4, TICK, 3)
    let ts = t.bake()
    if (fx === 1) ts = fray(ts, 1, 0)
    else burst(out, 56, 9, 14, 20)
    blit(out, ts, 0, 0)
  }
  return out
}

const EMITTERS = ['#ff6a5a', '#ffc23a', '#4ff07a', '#4fb6ff', '#c88aff']

const evals: ToolDraw = (r, fx) => {
  const p = new Pix(TOOL_W, TOOL_H)
  const y = r
  EMITTERS.forEach((c, i) => {
    const ex = 30 + i * 13
    p.rect(ex - 2, 22 + y, 5, 7, '#c8ccd4').ell(ex + 0.5, 22 + y, 3, 2.5, fx === 2 ? '#ffffff' : c)
  })
  p.rect(20, 28 + y, 72, 18, '#5a6272')
  p.rect(26, 32 + y, 22, 9, '!#081810').txt('EVAL', 29, 34 + y, '!#6dff9a', F3)
  for (let i = 0; i < 6; i++) p.rect(54 + i * 5, 35 + y, 3, 3, i < 4 || fx ? '!#4ff07a' : '!#2a3a30')
  p.rect(50, 46 + y, 12, 10, '#3a3f48')
  glove(p, 56, 60 + y)
  const out = p.bake()
  if (fx) {
    const t = new Pix(TOOL_W, TOOL_H)
    EMITTERS.forEach((_, i) => {
      const ex = 30 + i * 13
      if (fx === 2) tick(t.rect(ex - 5, 4, 12, 11, '#0b2a18'), ex - 3, 9, 2, '!#4ff07a', 2)
      else tick(t, ex - 2, 3, 1, '!#4ff07a', 1)
    })
    let ts = t.bake()
    if (fx === 1) ts = fray(ts, 1, 1)
    blit(out, ts, 0, 0)
  }
  return out
}

const BRASS = '#c89a3c'

const verifier: ToolDraw = (r, fx) => {
  const p = new Pix(TOOL_W, TOOL_H)
  const y = r
  p.rect(16, 30 + y, 8, 22, '#7a5a24').rect(88, 30 + y, 8, 22, '#7a5a24')
  p.rect(28, 14 + y, 56, 5, '#a87c2c')
  p.rect(24, 18 + y, 64, 36, BRASS)
  for (const [x, yy] of [[27, 21], [84, 21], [27, 50], [84, 50]]) p.rect(x, yy + y, 2, 2, '!#f0d890')
  p.rect(40, 23 + y, 32, 24, '!#2a1e10')
  const lit = fx === 2 ? '!#fff8c0' : '!#f0e0b0'
  p.rect(48, 27 + y, 3, 16, lit).rect(48, 34 + y, 16, 3, lit)
  p.rect(30, 26 + y, 5, 5, fx ? '!#4ff07a' : '!#1f5a32').rect(30, 34 + y, 5, 5, '!#ffc23a')
  glove(p, 30, 62 + y)
  glove(p, 82, 62 + y)
  const out = p.bake()
  if (fx) {
    const q = new Pix(TOOL_W, TOOL_H)
    const qy = fx === 2 ? 1 : 0
    q.rect(35, qy, 42, 13, '#f4f0e2').txt('QED', 40, qy + 3, '!#1a1a1a', F5).rect(64, qy + 3, 7, 7, '!#1a1a1a')
    let qs = q.bake()
    if (fx === 1) qs = fray(qs, 2, 0)
    else burst(out, 56, 7, 24, 30)
    blit(out, qs, 0, 0)
  }
  return out
}

function toolIcon(kind: ToolKind): Surface {
  const p = new Pix(24, 12)
  if (kind === 'linter') {
    p.rect(4, 1, 16, 5, '#ece6d2').rect(2, 1, 2, 5, '#5a6272').rect(20, 1, 2, 5, '#5a6272')
    p.rect(5, 4, 14, 1, '!#e03838').rect(11, 6, 2, 5, '#3a8a8a')
  } else if (kind === 'unittest') {
    p.rect(10, 0, 4, 2, '#d04a3a').rect(6, 2, 12, 9, '#4c5564').rect(8, 4, 8, 5, '!#0b2a18')
    p.line(9, 6, 10, 7, '!#4ff07a').line(10, 7, 14, 4, '!#4ff07a')
  } else if (kind === 'evals') {
    for (let i = 0; i < 5; i++) p.set(3 + i * 4, 2, '!' + EMITTERS[i]).set(3 + i * 4, 3, '#c8ccd4')
    p.rect(1, 4, 22, 5, '#5a6272').rect(3, 6, 8, 1, '!#6dff9a')
  } else {
    p.rect(3, 1, 18, 10, BRASS).rect(7, 3, 10, 6, '!#2a1e10')
    p.rect(9, 4, 1, 4, '!#f0e0b0').rect(9, 5, 5, 1, '!#f0e0b0')
  }
  return p.bake({ deep: false })
}

function toolSprites(kind: ToolKind, draw: ToolDraw): ToolSprites {
  return { idle: draw(0, 0), fire: [draw(-4, 0), draw(-6, 2), draw(3, 1), draw(1, 0)], icon: toolIcon(kind) }
}

// ---------------------------------------------------------------- pair-partner faces

type Eyes = 'dot' | 'happy' | 'wince' | 'wide' | 'off'
type Mouth = 'smile' | 'grin' | 'wobble' | 'none'

/** The CRT pair partner. */
function face(eyes: Eyes, mouth: Mouth, look = 0, warm = false, sweat = false): Surface {
  const p = new Pix(32, 32)
  const C = '#d8d0b8'
  p.rect(2, 2, 28, 22, C)
  for (const [x, y] of [[2, 2], [29, 2], [2, 23], [29, 23]]) p.set(x, y, null)
  p.rect(12, 24, 8, 3, '#b8b098').rect(7, 27, 18, 3, C)
  const off = eyes === 'off'
  p.rect(25, 21, 2, 1, '!' + (off ? '#6a665a' : warm ? '#ffb03a' : '#3cf060'))
  if (off) {
    p.rect(5, 5, 22, 15, '!#1a1d22')
    p.line(8, 7, 11, 7, '!#2e333c').line(8, 8, 9, 8, '!#2e333c').set(16, 12, '!#4a505c')
    return p.bake({ deep: false })
  }
  const bg = warm ? '#2a1408' : '#0a2a1c'
  p.rect(5, 5, 22, 15, '!' + bg)
  for (let y = 6; y < 20; y += 2) p.rect(5, y, 22, 1, '!' + (warm ? '#241005' : '#07231a'))
  const f = '!' + (warm ? '#ff9a4a' : '#62f29a')
  const sx = 5 + look * 2
  const sy = 5
  const eye = (ex: number, ey: number, left: boolean) => {
    if (eyes === 'happy') p.set(ex - 1, ey + 1, f).set(ex, ey, f).set(ex + 1, ey, f).set(ex + 2, ey + 1, f)
    else if (eyes === 'wide') p.rect(ex - 1, ey - 1, 4, 4, f).rect(ex, ey, 2, 2, '!' + bg)
    else if (eyes === 'wince') {
      const d = left ? 1 : -1
      p.set(ex + 0.5 - d, ey - 1, f).set(ex + 0.5, ey, f).set(ex + 0.5 + d, ey + 1, f).set(ex + 0.5, ey + 2, f).set(ex + 0.5 - d, ey + 3, f)
    } else p.rect(ex, ey, 2, 3, f)
  }
  eye(sx + 5, sy + 4, true)
  eye(sx + 14, sy + 4, false)
  if (eyes === 'wide' || eyes === 'wince')
    p.set(sx + 4, sy + 1, f).set(sx + 5, sy + 1, f).set(sx + 6, sy, f).set(sx + 15, sy, f).set(sx + 16, sy + 1, f).set(sx + 17, sy + 1, f)
  const mx = 5
  const my = sy + 10
  if (mouth === 'grin')
    p.set(mx + 5, my - 1, f).set(mx + 16, my - 1, f).rect(mx + 6, my, 10, 1, f).rect(mx + 7, my + 1, 8, 1, f).rect(mx + 9, my + 2, 4, 1, f)
  if (mouth === 'smile') p.set(mx + 6, my - 1, f).set(mx + 15, my - 1, f).rect(mx + 7, my, 8, 1, f)
  if (mouth === 'wobble') for (let x = mx + 6; x <= mx + 15; x++) p.set(x, my + ((x >> 1) & 1), f)
  if (eyes === 'happy') p.rect(mx + 1, sy + 7, 2, 1, '!#2f8a58').rect(mx + 19, sy + 7, 2, 1, '!#2f8a58')
  if (sweat) p.ell(30, 9, 1.6, 2.4, '!#6ec8ff').set(30, 6, '!#6ec8ff')
  return p.bake({ deep: false })
}

// ---------------------------------------------------------------- build and cache

let sprites: Sprites | null = null

/** Builds every slice-2 sprite on first use (a few ms), then caches. */
export function getSprites(): Sprites {
  if (sprites) return sprites
  const resolved = tidyFile(true)
  sprites = {
    problems: {
      slop: slopSprites(resolved),
      hallucination: halSprites(resolved),
      loop: loopSprites(resolved),
      greenpr: greenPrSprites(resolved),
      overthinker: overthinkerSprites(resolved),
      subagent: subSprites(resolved),
      trashmountain: trashSprites(resolved),
      flakytest: flakySprites(resolved),
    },
    pickups: {
      tokens: onFloor(pkTokens()),
      tokens_small: onFloor(pkTokensSmall()),
      context: onFloor(pkContext()),
      compaction: onFloor(pkCompaction()),
      skill: onFloor(pkSkill()),
      sandbox: onFloor(pkSandbox()),
      gpu: onFloor(pkGpu()),
      floppy: onFloor(pkFloppy()),
      tool_evals: onFloor(pkToolEvals()),
      tool_verifier: onFloor(pkToolVerifier()),
    },
    tools: {
      linter: toolSprites('linter', linter),
      unittest: toolSprites('unittest', unittest),
      evals: toolSprites('evals', evals),
      verifier: toolSprites('verifier', verifier),
    },
    faces: {
      normal: [-1, 0, 1].map((look) => face('dot', 'smile', look)),
      pleased: [-1, 0, 1].map((look) => face('dot', 'grin', look)),
      cheerful: [-1, 0, 1].map((look) => face('happy', 'smile', look)),
      hurt: face('wince', 'wobble', 0, true),
      low: face('wide', 'wobble', 0, true, true),
      happy: face('happy', 'grin'),
      blank: face('off', 'none'),
    },
  }
  return sprites
}
