/**
 * Shared helpers for the slop:* scripts: the output folder, a dependency-free
 * PNG writer for game surfaces, nearest-neighbor scaling, labels, argument
 * parsing and the preview port.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { deflateSync, crc32 } from 'node:zlib'
import { surface, text, F3 } from '../../src/apps/slop/art.ts'
import type { Surface } from '../../src/apps/slop/art.ts'

export const ROOT = join(import.meta.dirname, '..', '..')

/** `.artifacts/slop/<name>/` (git-ignored), created if missing. */
export function outDir(name: string): string {
  const dir = join(ROOT, '.artifacts', 'slop', name)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** A path relative to the repo root, for printing. */
export const rel = (path: string) => relative(ROOT, path) || '.'

/**
 * The site a served production build answers on: `npx vite preview --port
 * 4173 --strictPort`, the `site-production` config in .claude/launch.json.
 * `browser.ts --serve` (and so slop:smoke and the PR check) serves on it too;
 * lib.test.ts keeps them in step.
 */
export const PREVIEW_PORT = 4173
export const PREVIEW_URL = `http://localhost:${PREVIEW_PORT}/`
export const SERVE_HINT = `npm run build && npx vite preview --port ${PREVIEW_PORT} --strictPort`

export interface Args {
  /** `--name=value`, or `'true'` for a bare `--name`. */
  flags: Map<string, string>
  positional: string[]
}

/**
 * Split `argv` into flags and positional arguments. A flag not in `valid`,
 * or more positional arguments than `maxPositional`, throws an error that
 * lists what is accepted.
 */
export function parseArgs(argv: readonly string[], valid: readonly string[], maxPositional = 0): Args {
  const flags = new Map<string, string>()
  const positional: string[] = []
  const accepted = valid.length ? valid.map((v) => `--${v}`).join(', ') : 'none'
  for (const a of argv) {
    if (!a.startsWith('--')) {
      positional.push(a)
      continue
    }
    const eq = a.indexOf('=')
    const name = eq < 0 ? a.slice(2) : a.slice(2, eq)
    if (!valid.includes(name)) throw new Error(`unknown flag ${a.split('=')[0]}; valid flags: ${accepted}`)
    flags.set(name, eq < 0 ? 'true' : a.slice(eq + 1))
  }
  if (positional.length > maxPositional) {
    throw new Error(`unexpected argument ${positional[maxPositional]}; this script takes ${maxPositional || 'no'} positional argument${maxPositional === 1 ? '' : 's'}`)
  }
  return { flags, positional }
}

/** parseArgs on this process's arguments; a usage error ends the script with exit code 2. */
export function cliArgs(valid: readonly string[], maxPositional = 0): Args {
  try {
    return parseArgs(process.argv.slice(2), valid, maxPositional)
  } catch (e) {
    usageError(e)
  }
}

/** A whole number of at least 1, or an error naming `what`. */
export function positiveInt(value: string, what: string): number {
  if (!/^\d+$/.test(value) || Number(value) < 1) throw new Error(`${what} must be a whole number of at least 1, not "${value}"`)
  return Number(value)
}

/** Print a usage error and exit with code 2. */
export function usageError(e: unknown): never {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(2)
}

/** Write a surface (0xAABBGGRR pixels, as in art.ts) as an RGBA PNG, scaled up `k` times. */
export function writePng(s: Surface, file: string, k = 1): string {
  positiveInt(String(k), 'PNG scale')
  const src = k === 1 ? s : scale(s, k)
  const stride = src.w * 4 + 1
  const raw = Buffer.alloc(stride * src.h)
  const bytes = new Uint8Array(src.px.buffer, src.px.byteOffset, src.px.byteLength)
  for (let y = 0; y < src.h; y++) raw.set(bytes.subarray(y * src.w * 4, (y + 1) * src.w * 4), y * stride + 1)
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(src.w, 0)
  ihdr.writeUInt32BE(src.h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  writeFileSync(file, Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
  return file
}

/** Nearest-neighbor upscale by an integer factor. */
export function scale(src: Surface, k: number): Surface {
  positiveInt(String(k), 'scale')
  const out = surface(src.w * k, src.h * k)
  for (let y = 0; y < out.h; y++) {
    const row = ((y / k) | 0) * src.w
    for (let x = 0; x < out.w; x++) out.px[y * out.w + x] = src.px[row + ((x / k) | 0)]
  }
  return out
}

/** Copy `src` into `dst` at (x, y), scaled `k` times; fully transparent pixels are skipped. */
export function draw(dst: Surface, src: Surface, x: number, y: number, k = 1): void {
  for (let j = 0; j < src.h * k; j++) {
    for (let i = 0; i < src.w * k; i++) {
      const c = src.px[((j / k) | 0) * src.w + ((i / k) | 0)]
      const dx = x + i
      const dy = y + j
      if (c && dx >= 0 && dy >= 0 && dx < dst.w && dy < dst.h) dst.px[dy * dst.w + dx] = c
    }
  }
}

/** A small caption in the game's 3x5 font. */
export const label = (dst: Surface, str: string, x: number, y: number, color = '#ffffff') =>
  text(dst, str, x, y, color, { font: F3 })

/** The `--seed` of the browser checks: a whole number for a fixed seed, or `null` for `random` (the page keeps its own Math.random). */
export function parseSeed(value: string): number | null {
  if (value === 'random') return null
  if (!/^\d{1,10}$/.test(value) || Number(value) > 0xffffffff) throw new Error(`--seed must be a whole number up to 4294967295, or "random", not "${value}"`)
  return Number(value)
}

/**
 * A script that replaces the page's Math.random with a seeded generator
 * (mulberry32), run before the page's own scripts. The game picks its seed and
 * the partner's from Math.random (session.ts), so a fixed one makes runs repeat.
 */
export const seededRandomScript = (seed: number): string =>
  `(() => { let a = ${seed} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } })()`
