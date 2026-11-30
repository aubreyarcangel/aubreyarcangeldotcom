/**
 * Shared helpers for the slop:* scripts: the output folder, a dependency-free
 * PNG writer for game surfaces, nearest-neighbor scaling and labels.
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

/** Value of `--name=value` (or `true` for a bare `--name`), else undefined. */
export function flag(name: string): string | undefined {
  for (const a of process.argv.slice(2)) {
    if (a === `--${name}`) return 'true'
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3)
  }
  return undefined
}

/** Positional arguments (anything not starting with --). */
export const positional = () => process.argv.slice(2).filter((a) => !a.startsWith('--'))

/** Write a surface (0xAABBGGRR pixels, as in art.ts) as an RGBA PNG, scaled up `k` times. */
export function writePng(s: Surface, file: string, k = 1): string {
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
