/**
 * Slop 3D art: bitmap fonts, textures and sprites, all drawn by code.
 *
 * Everything is baked once into a `Surface`: packed little-endian RGBA
 * pixels (0 = transparent) that the renderer copies straight into the frame.
 */

/** The game's pixel size: every frame, screen and the canvas are this big. */
export const SCREEN_W = 320
export const SCREEN_H = 200

export interface Surface {
  w: number
  h: number
  px: Uint32Array
}

export const surface = (w: number, h: number): Surface => ({ w, h, px: new Uint32Array(w * h) })

// ---------------------------------------------------------------- color

const packCache = new Map<string, number>()
/** '#rrggbb' to a packed opaque pixel. */
export function pack(hex: string): number {
  let v = packCache.get(hex)
  if (v === undefined) {
    const n = parseInt(hex.slice(1), 16)
    v = (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0
    packCache.set(hex, v)
  }
  return v
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** Blend two '#rrggbb' colors; t = 0 gives a, 1 gives b. */
export const mix = (a: string, b: string, t: number) => {
  const p = rgb(a)
  const q = rgb(b)
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
const memoPx = (f: (c: string) => number) => {
  const m = new Map<string, number>()
  return (c: string) => {
    let v = m.get(c)
    if (v === undefined) m.set(c, (v = f(c)))
    return v
  }
}
const LT_PX = memoPx((c) => pack(mix(c, '#fff6d8', 0.38)))
const DK_PX = memoPx((c) => pack(mix(c, '#1d1538', 0.42)))
const FLAT_PX = memoPx((c) => pack(c.slice(1)))
const OUTLINE = '#16111e'

// ---------------------------------------------------------------- fonts

export interface Font {
  h: number
  g: Record<string, string[]>
}
const mkFont = (h: number, src: Record<string, string>): Font => {
  const g: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(src)) g[k] = v.split('|')
  return { h, g }
}

/** 5x7 font. */
export const F5 = mkFont(7, {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.', D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###', J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|#...#|##..#|#.#.#|#..##|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|#.#.#|.#.#.', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####', 3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.', 5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '.': '.|.|.|.|.|.|#', ':': '.|.|#|.|.|#|.', '%': '##..#|##..#|...#.|..#..|.#...|#..##|#..##',
  $: '..#..|.####|#.#..|.###.|..#.#|####.|..#..', '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '(': '..#|.#.|#..|#..|#..|.#.|..#', ')': '#..|.#.|..#|..#|..#|.#.|#..',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....', '-': '....|....|....|####|....|....|....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....', '!': '#|#|#|#|#|.|#', ',': '..|..|..|..|..|.#|#.',
  "'": '#|#|.|.|.|.|.', ' ': '...|...|...|...|...|...|...', _: '.....|.....|.....|.....|.....|.....|#####',
  '{': '..##|.#..|.#..|#...|.#..|.#..|..##', '}': '##..|..#.|..#.|...#|..#.|..#.|##..',
})

/** 3x5 font. */
export const F3 = mkFont(5, {
  A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '.##|#..|#..|#..|.##', D: '##.|#.#|#.#|#.#|##.',
  E: '###|#..|##.|#..|###', F: '###|#..|##.|#..|#..', G: '.##|#..|#.#|#.#|.##', H: '#.#|#.#|###|#.#|#.#',
  I: '###|.#.|.#.|.#.|###', J: '..#|..#|..#|#.#|.#.', K: '#.#|#.#|##.|#.#|#.#', L: '#..|#..|#..|#..|###',
  M: '#.#|###|###|#.#|#.#', N: '##.|#.#|#.#|#.#|#.#', O: '.#.|#.#|#.#|#.#|.#.', P: '##.|#.#|##.|#..|#..',
  Q: '.#.|#.#|#.#|##.|.##', R: '##.|#.#|##.|#.#|#.#', S: '.##|#..|.#.|..#|##.', T: '###|.#.|.#.|.#.|.#.',
  U: '#.#|#.#|#.#|#.#|###', V: '#.#|#.#|#.#|#.#|.#.', W: '#.#|#.#|###|###|#.#', X: '#.#|#.#|.#.|#.#|#.#',
  Y: '#.#|#.#|.#.|.#.|.#.', Z: '###|..#|.#.|#..|###',
  0: '###|#.#|#.#|#.#|###', 1: '.#.|##.|.#.|.#.|###', 2: '##.|..#|.#.|#..|###', 3: '##.|..#|.#.|..#|##.',
  4: '#.#|#.#|###|..#|..#', 5: '###|#..|##.|..#|##.', 6: '.##|#..|###|#.#|###', 7: '###|..#|.#.|.#.|.#.',
  8: '###|#.#|###|#.#|###', 9: '###|#.#|###|..#|##.', '.': '.|.|.|.|#', ':': '.|#|.|#|.',
  '%': '#.#|..#|.#.|#..|#.#', '/': '..#|..#|.#.|#..|#..', '-': '...|...|###|...|...', ' ': '..|..|..|..|..',
  '?': '##.|..#|.#.|...|.#.', $: '.##|##.|.#.|.##|##.', '+': '...|.#.|###|.#.|...', '{': '.##|.#.|#..|.#.|.##',
  '}': '##.|.#.|..#|.#.|##.', '!': '#|#|#|.|#',
})

/**
 * The glyph for the character at `k` of `str`, one per UTF-16 code unit. The
 * fonts are ASCII capitals: a-z fold to A-Z by code (no upper-cased copy of
 * the string), and anything else without a glyph draws as '?'. Measuring and
 * every drawing path go through here, so they always agree on the width.
 */
export function glyphAt(font: Font, str: string, k: number): string[] {
  const c = str.charCodeAt(k)
  return font.g[String.fromCharCode(c >= 97 && c <= 122 ? c - 32 : c)] ?? font.g['?']
}

/** Width in pixels of `str` drawn at `scale` with `gap` pixels between glyphs. */
export function measure(str: string, font: Font = F5, scale = 1, gap = scale): number {
  let w = 0
  for (let k = 0; k < str.length; k++) w += glyphAt(font, str, k)[0].length * scale + gap
  return Math.max(0, w - gap)
}

/** Calls `dot` for every lit pixel of `str` (unscaled), returns the width. */
function textPixels(str: string, font: Font, gap: number, dot: (x: number, y: number) => void): number {
  let x = 0
  for (let k = 0; k < str.length; k++) {
    const gl = glyphAt(font, str, k)
    gl.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') dot(x + i, j)
    })
    x += gl[0].length + gap
  }
  return x - gap
}

// ---------------------------------------------------------------- surface drawing

export function fillRect(s: Surface, x: number, y: number, w: number, h: number, color: number): void {
  const x0 = Math.max(0, x)
  const y0 = Math.max(0, y)
  const x1 = Math.min(s.w, x + w)
  const y1 = Math.min(s.h, y + h)
  for (let j = y0; j < y1; j++) s.px.fill(color, j * s.w + x0, j * s.w + x1)
}

/** Copy `src` onto `dst` at (x, y), skipping transparent pixels. */
export function blit(dst: Surface, src: Surface, x: number, y: number): void {
  for (let j = 0; j < src.h; j++) {
    const dy = y + j
    if (dy < 0 || dy >= dst.h) continue
    for (let i = 0; i < src.w; i++) {
      const dx = x + i
      const c = src.px[j * src.w + i]
      if (c && dx >= 0 && dx < dst.w) dst.px[dy * dst.w + dx] = c
    }
  }
}

export interface TextOpts {
  font?: Font
  scale?: number
  gap?: number
}

export function text(s: Surface, str: string, x: number, y: number, color: string, o: TextOpts = {}): void {
  const font = o.font ?? F5
  const sc = o.scale ?? 1
  const gap = o.gap ?? sc
  const c = pack(color)
  let cx = x
  for (let k = 0; k < str.length; k++) {
    const gl = glyphAt(font, str, k)
    gl.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') fillRect(s, cx + i * sc, y + j * sc, sc, sc, c)
    })
    cx += gl[0].length * sc + gap
  }
}

export function textCentered(s: Surface, str: string, cx: number, y: number, color: string, o: TextOpts = {}): void {
  const sc = o.scale ?? 1
  text(s, str, Math.round(cx - measure(str, o.font ?? F5, sc, o.gap ?? sc) / 2), y, color, o)
}

/** Win95 raised bevel. */
export function raised(s: Surface, x: number, y: number, w: number, h: number): void {
  fillRect(s, x, y, w, h, pack('#c0c0c0'))
  fillRect(s, x, y, w - 1, 1, pack('#ffffff'))
  fillRect(s, x, y, 1, h - 1, pack('#ffffff'))
  fillRect(s, x, y + h - 1, w, 1, pack('#404040'))
  fillRect(s, x + w - 1, y, 1, h, pack('#404040'))
  fillRect(s, x + 1, y + h - 2, w - 2, 1, pack('#808080'))
  fillRect(s, x + w - 2, y + 1, 1, h - 2, pack('#808080'))
}

/** Win95 sunken well. */
export function sunken(s: Surface, x: number, y: number, w: number, h: number, fill: string): void {
  fillRect(s, x, y, w, h, pack(fill))
  fillRect(s, x, y, w, 1, pack('#808080'))
  fillRect(s, x, y, 1, h, pack('#808080'))
  fillRect(s, x, y + h - 1, w, 1, pack('#ffffff'))
  fillRect(s, x + w - 1, y, 1, h, pack('#ffffff'))
}

// ---------------------------------------------------------------- pixel-art canvas

export const hash = (a: number, b: number) => {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

interface BakeOpts {
  /** Outline color around shapes, or null for none. */
  outline?: string | null
  /** Flat colors, no light/dark edges. */
  shade?: boolean
  /** Two-pixel dark edge on the bottom-right. */
  deep?: boolean
}

/**
 * A small paint buffer of '#rrggbb' cells. `bake` lights the top-left edge of
 * each color region and darkens the bottom-right, then outlines the shape.
 * A color written as '!#rrggbb' stays flat.
 */
export class Pix {
  w: number
  h: number
  c: (string | null)[]
  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.c = new Array<string | null>(w * h).fill(null)
  }
  get(x: number, y: number): string | null {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.c[y * this.w + x]
  }
  set(x: number, y: number, col: string | null): this {
    x = Math.floor(x)
    y = Math.floor(y)
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = col
    return this
  }
  rect(x: number, y: number, w: number, h: number, col: string): this {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, col)
    return this
  }
  ell(cx: number, cy: number, rx: number, ry: number, col: string): this {
    for (let j = Math.floor(cy - ry - 1); j <= cy + ry + 1; j++)
      for (let i = Math.floor(cx - rx - 1); i <= cx + rx + 1; i++) {
        const dx = (i + 0.5 - cx) / rx
        const dy = (j + 0.5 - cy) / ry
        if (dx * dx + dy * dy <= 1) this.set(i, j, col)
      }
    return this
  }
  line(x0: number, y0: number, x1: number, y1: number, col: string, w = 1): this {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n)
      const y = Math.round(y0 + ((y1 - y0) * k) / n)
      this.rect(x - (w >> 1), y - (w >> 1), w, w, col)
    }
    return this
  }
  /** Fill a polygon (even-odd rule, sampled at pixel centers). */
  poly(pts: [number, number][], col: string): this {
    const ys = pts.map((q) => q[1])
    const y1 = Math.max(...ys)
    const cross: number[] = []
    for (let j = Math.floor(Math.min(...ys)); j <= y1; j++) {
      const py = j + 0.5
      cross.length = 0
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        const xa = pts[a][0]
        const ya = pts[a][1]
        const xb = pts[b][0]
        const yb = pts[b][1]
        if (ya > py !== yb > py) cross.push(((xb - xa) * (py - ya)) / (yb - ya) + xa)
      }
      cross.sort((p, q) => p - q)
      for (let k = 0; k + 1 < cross.length; k += 2)
        for (let i = Math.ceil(cross[k] - 0.5); i < Math.ceil(cross[k + 1] - 0.5); i++) this.set(i, j, col)
    }
    return this
  }
  txt(s: string, x: number, y: number, col: string, font: Font = F5, gap = 1): this {
    textPixels(s, font, gap, (i, j) => this.set(x + i, y + j, col))
    return this
  }
  bake(o: BakeOpts = {}): Surface {
    const { w, h } = this
    const src = this.c
    const s = surface(w, h)
    const out = s.px
    const outline = o.outline === undefined ? OUTLINE : o.outline
    const g = (a: number, b: number) => (a < 0 || b < 0 || a >= w || b >= h ? null : src[b * w + a])
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = src[y * w + x]
        if (!c) continue
        if (c[0] === '!') out[y * w + x] = FLAT_PX(c)
        else if (o.shade === false) out[y * w + x] = pack(c)
        else if (g(x, y - 1) !== c || g(x - 1, y) !== c) out[y * w + x] = LT_PX(c)
        else if (
          g(x, y + 1) !== c ||
          g(x + 1, y) !== c ||
          (o.deep !== false && (g(x + 1, y + 2) !== c || g(x + 2, y + 1) !== c))
        )
          out[y * w + x] = DK_PX(c)
        else out[y * w + x] = pack(c)
      }
    if (outline) {
      const ol = pack(outline)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (src[y * w + x]) continue
          if (g(x - 1, y) || g(x + 1, y) || g(x, y - 1) || g(x, y + 1)) out[y * w + x] = ol
        }
    }
    return s
  }
}

const flat = { outline: null, deep: false } as const

// ---------------------------------------------------------------- wall textures (64x64)

function texRack(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#3b4350').rect(5, 2, 54, 60, '!#0f1216')
  for (const x of [1, 60]) for (let y = 4; y < 62; y += 6) p.rect(x + 1, y, 2, 2, '!#1f242c')
  const leds = ['!#47f07a', '!#47f07a', '!#ffc23a', '!#47f07a', '!#4fb6ff', '!#ff5a4a', '!#1f5a32']
  let y = 3
  let u = 0
  while (y < 60) {
    const tall = u === 2 || u === 5 ? 2 : 1
    const hgt = 8 * tall - 1
    if (y + hgt > 62) break
    p.rect(6, y, 52, hgt, u % 3 === 1 ? '#525c6b' : '#485160')
    for (let k = 0; k < 3; k++) p.rect(9 + k * 4, y + 3, 2, 2, leds[hash(u, k) % leds.length])
    p.rect(22, y + 2, 10, hgt - 4, '#2c323c')
    for (let vx = 35; vx < 55; vx += 3) p.rect(vx, y + 2, 2, hgt - 4, '!#1c2028')
    if (tall === 2) p.rect(9, y + 9, 10, 3, '!#2a6aa8').set(10, y + 10, '!#9fd6ff')
    y += hgt + 1
    u++
  }
  return p.bake(flat)
}

function texPanel(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#5a6474').rect(0, 4, 64, 9, '!#262b33')
  const cab = ['!#e0a83a', '!#3b82d0', '!#d0503c', '!#57b36a']
  for (let k = 0; k < 4; k++) for (let x = 0; x < 64; x++) p.set(x, 6 + k * 2 + (Math.sin(x / 5 + k) > 0.6 ? 1 : 0), cab[k])
  p.rect(0, 13, 64, 1, '!#1a1e24')
  p.rect(0, 14, 31, 50, '#5a6474').rect(33, 14, 31, 50, '#5a6474').rect(31, 14, 2, 50, '!#3a424e')
  p.rect(8, 22, 16, 12, '#4a5363')
  for (let j = 24; j < 33; j += 2) p.rect(9, j, 14, 1, '!#2c323c')
  p.rect(40, 24, 16, 6, '#e8d24a').txt('C', 41, 24, '!#2a2a2a', F3).txt('-3', 46, 24, '!#2a2a2a', F3)
  p.rect(0, 56, 64, 8, '#474f5d')
  for (const [x, y] of [[3, 17], [27, 17], [36, 17], [60, 17], [3, 52], [27, 52], [36, 52], [60, 52]]) p.set(x, y, '!#c8d0da')
  return p.bake(flat)
}

function texCrate(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#a8692e')
  for (let y = 4; y < 60; y += 7) p.rect(4, y, 56, 6, (y / 7) % 2 ? '#b8783a' : '#ae7034')
  p.rect(0, 0, 64, 4, '#7c4a1e').rect(0, 60, 64, 4, '#7c4a1e').rect(0, 0, 4, 64, '#7c4a1e').rect(60, 0, 4, 64, '#7c4a1e')
  p.line(6, 57, 57, 6, '#7c4a1e', 4)
  p.rect(18, 22, 28, 13, '#e8dcc0').txt('SHIP', 21, 25, '!#2a6a3a', F5)
  for (const [x, y] of [[1, 1], [61, 1], [1, 61], [61, 61]]) p.rect(x, y, 2, 2, '!#d8c8a0')
  return p.bake(flat)
}

function texConveyor(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#6a5442')
  for (const by of [10, 38]) {
    p.rect(0, by, 64, 5, '!#24201e')
    for (let x = by === 10 ? 0 : 3; x < 64; x += 6) p.rect(x, by, 3, 1, '!#3c3632')
    for (let x = 3; x < 64; x += 8) p.ell(x + 0.5, by + 7, 2.5, 2.5, '#8a8e96')
    p.rect(0, by + 10, 64, 2, '#e08a2a')
    for (let x = 0; x < 64; x += 4) p.rect(x, by + 10, 2, 2, '!#2a2420')
  }
  p.rect(6, 3, 12, 7, '#c08848').rect(30, 4, 9, 6, '#c08848').rect(48, 2, 12, 8, '#c08848')
  p.rect(10, 31, 10, 7, '#c08848').rect(40, 30, 14, 8, '#c08848')
  p.set(11, 5, '!#3cbc5a').set(52, 4, '!#3cbc5a').set(45, 33, '!#3cbc5a')
  for (let y = 52; y < 64; y += 3) p.rect(0, y, 64, 1, '!#574536')
  return p.bake(flat)
}

function texBay(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#c46e2a')
  for (let x = 0; x < 64; x += 8) p.rect(x + 2, 0, 3, 64, '#d8843a').rect(x + 6, 0, 1, 64, '!#8a4618')
  p.rect(0, 30, 64, 3, '!#6e3a16')
  p.rect(0, 0, 64, 3, '#5a5048').rect(0, 61, 64, 3, '#5a5048')
  p.rect(20, 40, 24, 12, '#f0e8d8').txt('BAY', 21, 41, '!#8a3a12', F3).txt('2', 37, 41, '!#8a3a12', F3)
  p.rect(21, 47, 22, 2, '!#3cbc5a')
  return p.bake(flat)
}

/** Build pipeline: a stage board (BUILD, TEST, SHIP) over a run of pipe. */
function texPipeline(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#46505e').rect(0, 0, 64, 2, '!#2c333d')
  p.rect(2, 6, 60, 22, '!#14181e')
  const stages: [string, number, string][] = [['BLD', 4, '!#47f07a'], ['TST', 24, '!#47f07a'], ['SHP', 44, '!#ffc23a']]
  for (const [label, x, led] of stages) {
    p.rect(x, 9, 16, 15, '#2c333d').txt(label, x + 2, 11, '!#cfe6ff', F3).rect(x + 6, 19, 4, 3, led)
  }
  for (const x of [20, 40]) p.rect(x, 16, 4, 1, '!#8a96a8').set(x + 3, 15, '!#8a96a8').set(x + 3, 17, '!#8a96a8')
  p.rect(0, 38, 64, 10, '#3a8aa0').rect(0, 39, 64, 2, '!#7fd0e0').rect(0, 46, 64, 2, '!#24606e')
  for (const x of [10, 42]) p.rect(x, 36, 6, 14, '#5a6474').rect(x + 1, 37, 4, 1, '!#9aa4b2')
  p.rect(0, 56, 64, 8, '#3c4450')
  for (let x = 2; x < 64; x += 8) p.rect(x, 58, 3, 3, '!#2a3038')
  return p.bake(flat)
}

/** QA lab: white tiles and a results board, all ticks but one. */
function texLab(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#c9ced6')
  for (let y = 0; y < 64; y += 8) p.rect(0, y, 64, 1, '!#a7aeb9')
  for (let y = 0; y < 64; y += 8) for (let x = (y >> 3) & 1 ? 4 : 0; x < 64; x += 8) p.rect(x, y, 1, 8, '!#a7aeb9')
  p.rect(12, 10, 40, 30, '#2c333d').rect(14, 12, 36, 26, '!#f2f4f7')
  for (let k = 0; k < 4; k++) {
    const y = 15 + k * 6
    p.rect(17, y, 3, 3, k === 2 ? '!#d0402c' : '!#2fa84f').rect(23, y + 1, 22 - (k % 2) * 6, 1, '!#8a8a9a')
  }
  p.rect(0, 52, 64, 3, '#3a8aa0')
  return p.bake(flat)
}

/** Production hall: dark block wall, a lit PROD sign, cable tray and a hazard stripe. */
function texHall(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#2a3140')
  for (let y = 0; y < 48; y += 8) {
    p.rect(0, y, 64, 1, '!#20262f')
    for (let x = (y >> 3) & 1 ? 8 : 0; x < 64; x += 16) p.rect(x, y, 1, 8, '!#20262f')
  }
  p.rect(0, 4, 64, 3, '#5a6474').rect(0, 5, 64, 1, '!#3c4450')
  for (let x = 2; x < 64; x += 5) p.rect(x, 7, 1, 2, '!#ffc23a')
  p.rect(16, 16, 32, 13, '!#14181e').rect(17, 17, 30, 11, '!#3a1010').txt('PROD', 20, 19, '!#ff5a4a', F5)
  for (const x of [8, 54]) p.rect(x, 20, 2, 2, '!#47f07a')
  p.rect(0, 48, 64, 8, '#d8a830')
  for (let x = -8; x < 64; x += 8) p.poly([[x, 56], [x + 4, 48], [x + 8, 48], [x + 4, 56]], '!#1c1c1c')
  p.rect(0, 56, 64, 8, '#20262f')
  return p.bake(flat)
}

/** Incident room: a monitor wall, one graph spiking, the others flat and green. */
function texNoc(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#1c2028')
  const screens: [number, number][] = [[3, 4], [33, 4], [3, 30], [33, 30]]
  for (const [i, [x, y]] of screens.entries()) {
    p.rect(x, y, 28, 22, '#3c4450').rect(x + 2, y + 2, 24, 18, '!#0b1410')
    for (let gx = x + 2; gx < x + 26; gx += 6) p.rect(gx, y + 2, 1, 18, '!#13241a')
    const spike = i === 1
    let py = y + 14
    for (let k = 0; k < 24; k++) {
      const ny = spike ? (k >= 12 && k < 16 ? y + 4 : y + 14 - (k % 3 === 0 ? 1 : 0)) : y + 14 - (hash(i, k) % 3)
      p.line(x + 2 + k, py, x + 3 + k, ny, spike && k >= 11 && k < 16 ? '!#ff5a4a' : '!#47f07a')
      py = ny
    }
  }
  p.rect(0, 56, 64, 8, '#2c333d')
  for (let x = 4; x < 64; x += 12) p.rect(x, 58, 6, 2, '!#4fb6ff')
  return p.bake(flat)
}

/** Approvals office: beige wall, dado rail, a pinned review checklist. */
function texOffice(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#b3a88c')
  for (let y = 0; y < 40; y += 4) for (let x = (y >> 2) & 1; x < 64; x += 2) p.set(x, y + 1, '!#ab9f83')
  p.rect(0, 40, 64, 2, '#6e6450').rect(0, 42, 64, 22, '#8c7f62')
  for (let x = 0; x < 64; x += 16) p.rect(x, 42, 1, 22, '!#6e6450')
  p.rect(18, 8, 28, 26, '#ece6d2').rect(18, 8, 28, 2, '!#3a6ab0')
  for (let k = 0; k < 4; k++) {
    const y = 13 + k * 5
    p.rect(21, y, 3, 3, '!#5a5a5a').rect(22, y + 1, 1, 1, k < 3 ? '!#2fa84f' : '!#ece6d2')
    p.rect(26, y + 1, 16 - k * 3, 1, '!#8a8a9a')
  }
  p.set(31, 7, '!#d04040').set(32, 7, '!#d04040')
  return p.bake(flat)
}

/** Key vault: riveted steel plates and a keypad. */
function texVault(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#4a525e')
  for (const [x, y] of [[0, 0], [32, 0], [0, 32], [32, 32]]) {
    p.rect(x + 1, y + 1, 30, 30, '#6c7682')
    for (const [rx, ry] of [[3, 3], [28, 3], [3, 28], [28, 28], [15, 3], [15, 28]]) p.rect(x + rx, y + ry, 2, 2, '!#a4adb8')
  }
  p.rect(40, 10, 16, 20, '#2c323c').rect(42, 12, 12, 4, '!#0b1f14').rect(43, 13, 5, 2, '!#47f07a')
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) p.rect(42 + c * 4, 18 + r * 4, 3, 3, '#8a929e')
  return p.bake(flat)
}

/** The exit: a DEPLOY panel with a big button, off (red) or flipped (green). */
function texDeploy(on: boolean): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#5a6474').rect(0, 56, 64, 8, '#474f5d')
  p.rect(6, 6, 52, 46, '#3a404c').rect(8, 8, 48, 12, '!#081810')
  p.txt('DEPLOY', 15, 10, on ? '!#6dff9a' : '!#ffd24a', F5)
  p.ell(32, 35, 11, 11, '#22262e').ell(32, 35, 8.5, 8.5, on ? '#2fbf5a' : '#d0402c')
  p.ell(29.5, 32.5, 2.5, 2, on ? '!#a8ffc0' : '!#ff9a80')
  for (let y = 48; y < 52; y++) for (let x = 8; x < 56; x++) p.set(x, y, ((x + y) >> 1) & 1 ? '!#e8c22a' : '!#22201c')
  p.rect(50, 24, 3, 3, on ? '!#47f07a' : '!#3a1a14')
  return p.bake(flat)
}

/** A plain sliding door: ribbed panel, a narrow window, a green status light. */
function texDoorPlain(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#4c5462').rect(3, 2, 58, 62, '#7d8796')
  for (let y = 36; y < 60; y += 4) p.rect(6, y, 52, 2, '#6c7584')
  p.rect(26, 8, 12, 20, '#2a313c').rect(28, 10, 8, 16, '!#4a7a9a').rect(29, 11, 2, 6, '!#9fd6ff')
  p.rect(48, 14, 4, 4, '#2c323c').rect(49, 15, 2, 2, '!#47f07a')
  return p.bake(flat)
}

/** The Approval door: "APPROVE? (Y/N)" on a green terminal. */
function texDoorApproval(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#4c5462').rect(3, 2, 58, 62, '#7d8796')
  p.rect(31, 36, 2, 16, '!#383e48')
  p.rect(6, 10, 52, 23, '#2a313c').rect(8, 12, 48, 19, '!#081810')
  for (let j = 12; j < 31; j += 2) p.rect(8, j, 48, 1, '!#0b1f15')
  p.txt('APPROVE?', 9, 13, '!#6dff9a', F5).txt('(Y/N)', 20, 22, '!#6dff9a', F5)
  p.rect(53, 23, 2, 2, '!#ff5a4a')
  p.rect(10, 37, 18, 10, '#6c7584').rect(36, 37, 18, 10, '#6c7584')
  for (let y = 52; y < 64; y++) for (let x = 3; x < 61; x++) p.set(x, y, ((x + y) >> 2) & 1 ? '!#e8c22a' : '!#22201c')
  p.rect(3, 51, 58, 1, '!#2a2a2a')
  return p.bake(flat)
}

/** The API-key door: a purple service hatch with a key slot. */
function texDoorApi(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#4c5462').rect(3, 2, 58, 62, '#7d8796')
  p.rect(3, 2, 58, 5, '#7a4aa8')
  p.rect(10, 12, 44, 20, '#2a1440').rect(12, 14, 40, 16, '!#1a0c2a')
  p.txt('{}', 15, 19, '!#e0c4ff', F5).txt('API', 31, 19, '!#e0c4ff', F5)
  p.rect(26, 40, 12, 12, '#3a3f48').rect(31, 42, 2, 8, '!#120a1c')
  p.rect(30, 54, 4, 2, '!#a466d8')
  for (let y = 58; y < 64; y++) for (let x = 3; x < 61; x++) p.set(x, y, ((x + y) >> 2) & 1 ? '!#a466d8' : '!#22201c')
  return p.bake(flat)
}

/** The recessed frame beside a door. */
function texJamb(): Surface {
  const p = new Pix(64, 64)
  p.rect(0, 0, 64, 64, '#3a404c')
  for (let x = 4; x < 64; x += 12) p.rect(x, 0, 6, 64, '#4c5462')
  for (let y = 4; y < 64; y += 10) for (let x = 6; x < 64; x += 12) p.rect(x, y, 2, 2, '!#8a929e')
  return p.bake(flat)
}

// ---------------------------------------------------------------- pickups and status parts

function pkKey(col: string, kind: 'approval' | 'api'): Surface {
  const p = new Pix(32, 32)
  p.rect(14, 14, 15, 4, col).rect(24, 18, 3, 4, col).rect(19, 18, 3, 3, col)
  if (kind === 'approval') {
    p.ell(9, 16, 7.5, 7.5, col).ell(9, 16, 4, 4, '!#1a3a22')
    for (const [x, y] of [[7, 16], [8, 17], [9, 16], [10, 15], [11, 14]]) p.set(x, y, '!#4ff07a')
  } else {
    p.rect(2, 9, 14, 14, col).rect(4, 11, 10, 10, '!#2a1440').txt('{}', 5, 13, '!#f0d8ff', F3)
  }
  return p.bake()
}

/** A 32x32 pickup placed on the floor of a 64x64 sprite cell. */
export function onFloor(icon: Surface): Surface {
  const s = surface(64, 64)
  blit(s, icon, 16, 32)
  return s
}

function miniKey(col: string, approval: boolean): Surface {
  const p = new Pix(10, 12)
  const hole = '!' + (approval ? '#1a3a22' : '#2a1440')
  p.ell(5, 3.5, 3.2, 3.2, col).set(4, 3, hole).set(5, 3, hole)
  p.rect(4, 6, 2, 6, col).rect(6, 8, 2, 1, col).rect(6, 10, 2, 1, col)
  return p.bake({ deep: false })
}

export const KEY_COLORS = { approval: '#e8b830', api: '#a466d8' } as const

export interface Art {
  /** Indexed by wall id (rules.WALL); 0 unused. */
  walls: Surface[]
  deployOn: Surface
  doors: { plain: Surface; approval: Surface; api: Surface }
  jamb: Surface
  keys: { approval: Surface; api: Surface }
  miniKeys: { approval: Surface; api: Surface }
}

let art: Art | null = null

/** Builds every texture and sprite on first use (a few ms), then caches. */
export function getArt(): Art {
  if (art) return art
  const panel = texPanel()
  art = {
    walls: [panel, panel, texRack(), texCrate(), texBay(), texConveyor(), texOffice(), texVault(), texDeploy(false), texPipeline(), texLab(), texHall(), texNoc()],
    deployOn: texDeploy(true),
    doors: { plain: texDoorPlain(), approval: texDoorApproval(), api: texDoorApi() },
    jamb: texJamb(),
    keys: { approval: onFloor(pkKey(KEY_COLORS.approval, 'approval')), api: onFloor(pkKey(KEY_COLORS.api, 'api')) },
    miniKeys: { approval: miniKey(KEY_COLORS.approval, true), api: miniKey(KEY_COLORS.api, false) },
  }
  return art
}
