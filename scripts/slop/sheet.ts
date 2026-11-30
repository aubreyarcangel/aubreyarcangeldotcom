/**
 * Contact sheets of every sprite in src/apps/slop/sprites.ts: the full sheet,
 * the problems shrunk to 16-32 px over floor and ceiling colors (how they read
 * at a distance), and a 6x close-up of a few frames.
 *
 * Usage: node scripts/slop/sheet.ts [--zoom=hallucination.stand,slop.walk.1,linter.idle]
 */
import { join } from 'node:path'
import { surface, fillRect, pack } from '../../src/apps/slop/art.ts'
import type { Surface } from '../../src/apps/slop/art.ts'
import { getSprites } from '../../src/apps/slop/sprites.ts'
import { cliArgs, draw, label, outDir, rel, writePng } from './lib.ts'

const { flags } = cliArgs(['zoom'])
const OUT = outDir('sprites')
const sp = getSprites()
const written: string[] = []
const save = (s: Surface, name: string, k = 1) => written.push(writePng(s, join(OUT, `${name}.png`), k))

/** Nearest-neighbor downscale of a 64x64 sprite to h x h, like the renderer at a distance. */
function shrink(src: Surface, h: number): Surface {
  const out = surface(h, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < h; x++) out.px[y * h + x] = src.px[Math.floor(((y + 0.5) * src.h) / h) * src.w + Math.floor(((x + 0.5) * src.w) / h)]
  }
  return out
}

// ---- full contact sheet: one labeled row per animation set.
type Item = [string, Surface]
const rows: [string, Item[], number][] = []
for (const [k, p] of Object.entries(sp.problems)) {
  rows.push([k, [['stand', p.stand], ...p.walk.map((s, i): Item => [`walk${i}`, s]), ...(p.ponder ?? []).map((s, i): Item => [`think${i}`, s]), ...p.attack.map((s, i): Item => [`atk${i}`, s]), ['pain', p.pain]], 4])
  rows.push([`${k} res`, [...p.resolving.map((s, i): Item => [`res${i}`, s]), ['resolved', p.resolved]], 4])
}
const pickups = Object.entries(sp.pickups)
rows.push(['pickups', pickups.slice(0, 5), 4])
rows.push(['pickups', pickups.slice(5), 4])
for (const [k, t] of Object.entries(sp.tools)) rows.push([k, [['idle', t.idle], ...t.fire.map((s, i): Item => [`fire${i}`, s])], 2])
rows.push(['icons', Object.entries(sp.tools).map(([k, t]): Item => [k, t.icon]), 4])
for (const rest of ['normal', 'pleased', 'cheerful'] as const) rows.push([rest, sp.faces[rest].map((s, i): Item => [['left', 'ahead', 'right'][i], s]), 4])
rows.push(['faces', [['hurt', sp.faces.hurt], ['low', sp.faces.low], ['happy', sp.faces.happy], ['blank', sp.faces.blank]], 4])

const GAP = 12
const LEFT = 90
const heights = rows.map(([, items, k]) => Math.max(...items.map(([, s]) => s.h)) * k + 14)
const W = Math.max(...rows.map(([, items, k]) => items.reduce((a, [, s]) => a + s.w * k + GAP, LEFT)))
const H = heights.reduce((a, b) => a + b + GAP, GAP)
const sheet = surface(W, H)
fillRect(sheet, 0, 0, W, H, pack('#6a6e76'))
let y = GAP
rows.forEach(([name, items, k], r) => {
  label(sheet, name, 4, y)
  let x = LEFT
  for (const [frame, s] of items) {
    fillRect(sheet, x, y + 8, s.w * k, s.h * k, pack('#5c6068'))
    label(sheet, frame, x, y, '#e0e0e0')
    draw(sheet, s, x, y + 8, k)
    x += s.w * k + GAP
  }
  y += heights[r] + GAP
})
save(sheet, 'contact')

// ---- readability: each problem's stand, walk, attack and pain at 16, 20, 24 and 32 px.
const sizes = [16, 20, 24, 32]
const SW = 430
const problems = Object.values(sp.problems)
const small = surface(SW, problems.length * 44)
problems.forEach((p, row) => {
  const top = row * 44
  fillRect(small, 0, top, SW, 22, pack('#1c2028'))
  fillRect(small, 0, top + 22, SW, 22, pack('#3e444e'))
  let sx = 4
  for (const h of sizes) {
    ;[p.stand, p.walk[1], p.attack[1], p.pain].forEach((s, i) => draw(small, shrink(s, h), sx + i * (h + 2), top + 40 - h))
    sx += 4 * (h + 2) + 6
  }
})
save(small, 'small-1x')
save(small, 'small-3x', 3)

// ---- close-up: problem.state[.frame] or tool.state[.frame].
const picks = (flags.get('zoom') ?? 'hallucination.stand,slop.stand,loop.stand').split(',')
const zs = picks.map((pick) => {
  const [group, state, i] = pick.split('.')
  const sets: Record<string, Record<string, Surface | Surface[]>> = { ...sp.problems, ...sp.tools } as never
  const v = sets[group]?.[state]
  const s = Array.isArray(v) ? v[Number(i ?? 0)] : v
  if (!s) throw new Error(`--zoom: no sprite ${pick}`)
  return s
})
const Z = 6
const zoom = surface(zs.reduce((a, s) => a + s.w * Z + 8, 8), Math.max(...zs.map((s) => s.h)) * Z + 16)
fillRect(zoom, 0, 0, zoom.w, zoom.h, pack('#5c6068'))
let zx = 8
for (const s of zs) {
  draw(zoom, s, zx, 8, Z)
  zx += s.w * Z + 8
}
save(zoom, 'zoom')

console.log(`${written.length} PNGs in ${rel(OUT)}/`)
