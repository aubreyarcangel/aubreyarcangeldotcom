/**
 * Headless Slop 3D pictures through the real painter: game frames (including
 * a secret wall mid-slide), status bar states with the resting partner faces,
 * and the full-screen title / exceeded / paused screens, as PNGs.
 * Also prints the painter's cost per frame with 60 sprites in view.
 *
 * Usage: node scripts/slop/frames.ts [--scale=3]
 */
import { join } from 'node:path'
import { surface, fillRect, pack, SCREEN_W, SCREEN_H } from '../../src/apps/slop/art.ts'
import type { Surface } from '../../src/apps/slop/art.ts'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { LEVEL2 } from '../../src/apps/slop/level2.ts'
import { LEVEL3 } from '../../src/apps/slop/level3.ts'
import { createPainter, blankHud } from '../../src/apps/slop/render.ts'
import type { Hud, ViewExtras, WorldSprite } from '../../src/apps/slop/render.ts'
import { idleInput, newGame, stepTic, PUSH_TICS } from '../../src/apps/slop/rules.ts'
import { drawTitle, drawExceeded, drawPaused } from '../../src/apps/slop/screens.ts'
import { getSprites } from '../../src/apps/slop/sprites.ts'
import { buildExtras, createViewUi } from '../../src/apps/slop/view.ts'
import { cliArgs, outDir, positiveInt, rel, usageError, writePng } from './lib.ts'

const { flags } = cliArgs(['scale'])
let K = 3
try {
  K = positiveInt(flags.get('scale') ?? '3', '--scale')
} catch (e) {
  usageError(e)
}
const OUT = outDir('frames')
const sp = getSprites()
const P = sp.problems
const painter = createPainter()
const frame = surface(SCREEN_W, SCREEN_H)
const games = [newGame(LEVEL1), newGame(LEVEL2), newGame(LEVEL3)]
const game = games[0]
const written: string[] = []
const save = (s: Surface, name: string, k = K) => written.push(writePng(s, join(OUT, `${name}.png`), k))

function hud(o: Partial<Hud> = {}): Hud {
  return {
    ...blankHud(),
    floor: 1, score: 4200, tokens: 120, context: 87, gpus: 1, gpusTotal: 3, costCents: 412,
    keys: { approval: true, api: false }, face: sp.faces.normal[1], toolIcon: sp.tools.unittest.icon, toolName: 'UNIT TEST',
    ownedTools: [true, true, false, false], activeTool: 1,
    ...o,
  }
}

interface View {
  name: string
  /** Player x, y (tiles) and angle (radians). */
  at: [number, number, number]
  sprites?: WorldSprite[]
  extras?: Partial<ViewExtras>
  hud?: Partial<Hud>
  /** Drawn over the finished frame (e.g. the paused panel). */
  over?: (frame: Surface) => void
  /** Door opening, 0 (closed) .. 64 (open), for every door. */
  doors?: number
  /** Floor 2 or 3 instead of floor 1, drawn with its own problems and pickups unless `sprites` is given. */
  floor?: 2 | 3
}
function view(v: View) {
  const g = games[(v.floor ?? 1) - 1]
  ;[g.player.x, g.player.y, g.player.angle] = v.at
  for (const d of g.doors) d.steps = v.doors ?? 0
  const ex: ViewExtras = { sprites: v.sprites ?? (v.floor ? buildExtras(g, createViewUi(v.floor)).sprites : []), toolView: sp.tools.unittest.idle, hurtFlash: 0, pickupFlash: 0, hud: hud(v.hud), ...v.extras }
  painter.paint(frame, g, ex, { kind: 'none' })
  v.over?.(frame)
  save(frame, v.name)
}

// ---- game frames. The cold aisle runs east along rows 47-49 from x = 3.5.
const Y = 48.5
view({
  name: 'view-a-corridor',
  at: [3.5, Y, 0],
  sprites: [
    { x: 5.5, y: Y, surface: P.slop.walk[0] },
    { x: 7.5, y: 47.6, surface: P.hallucination.stand },
    { x: 11.5, y: 49.3, surface: P.loop.walk[1] },
    { x: 9.5, y: 49.4, surface: sp.pickups.tokens },
    { x: 15.5, y: 47.5, surface: P.slop.resolved },
  ],
})
view({
  name: 'view-b-hurt-low-context',
  at: [3.5, Y, 0.1],
  sprites: [{ x: 5.0, y: Y, surface: P.slop.attack[1], flash: 0.6 }, { x: 9.5, y: 47.5, surface: P.loop.attack[0] }],
  extras: { hurtFlash: 1, toolView: sp.tools.linter.fire[1], toolBob: { x: 2, y: 3 } },
  hud: { context: 18, face: sp.faces.low, tokens: 7, toolIcon: sp.tools.linter.icon, toolName: 'LINTER', activeTool: 0, message: 'CONTEXT LOW. FIND COMPACTION', partnerLine: 'I AM SWEATING IN BINARY' },
})
view({
  name: 'view-c-pickup-all-tools',
  at: [3.5, Y, 0],
  sprites: [{ x: 6.5, y: Y, surface: sp.pickups.gpu }, { x: 8.5, y: 48, surface: sp.pickups.skill }],
  extras: { pickupFlash: 1, toolView: sp.tools.verifier.idle },
  hud: {
    score: 123456, tokens: 999, context: 100, gpus: 3, gpusTotal: 3, costCents: 1420, keys: { approval: true, api: true }, face: sp.faces.happy,
    toolIcon: sp.tools.verifier.icon, toolName: 'VERIFIER', ownedTools: [true, true, true, true], activeTool: 3,
    message: 'PICKED UP A GPU. NICE.', partnerLine: 'THAT ONE WAS A REAL GPU, I CHECKED', powerups: { skill: 0.8, sandbox: 0.2 },
  },
})
// A long message with both timers on: the message drops below the timers.
view({
  name: 'view-d-long-message',
  at: [3.5, Y, -0.2],
  extras: { toolView: sp.tools.evals.idle },
  hud: {
    message: 'THIS DOOR NEEDS AN API KEY TO..', partnerLine: 'WHAT IF WE JUST ASKED NICELY?!', powerups: { skill: 0.5, sandbox: 0.9 },
    toolIcon: sp.tools.evals.icon, toolName: 'EVALS', ownedTools: [true, false, true, false], activeTool: 2, costCents: 7, context: 42,
  },
})
// The cold aisle's east door, part open, from three tiles away, sprites beyond and beside it.
const lv = game.level
let eastDoor: number | null = null
for (let x = 0; x < lv.size && eastDoor === null; x++) {
  const d = lv.doorAt[48 * lv.size + x]
  if (d >= 0 && lv.doors[d].vertical) eastDoor = x
}
if (eastDoor === null) console.log('skipped view-e-door: no vertical door on row 48')
else
  view({
    name: 'view-e-door',
    at: [eastDoor - 3.2, 48.2, 0.12],
    doors: 40,
    sprites: [
      { x: eastDoor + 1.5, y: 48.1, surface: P.slop.stand },
      { x: eastDoor + 2.2, y: 49.6, surface: P.hallucination.walk[2] },
      { x: eastDoor + 4.5, y: 47.2, surface: P.loop.stand },
    ],
  })
// Inside the loading bay: a sprite half behind the 2x2 crate pillar.
view({
  name: 'view-f-corner',
  at: [39.5, 51.5, -1.25],
  sprites: [{ x: 41.0, y: 44.7, surface: P.slop.stand }, { x: 39.8, y: 45.4, surface: P.hallucination.stand }, { x: 41.5, y: 49.3, surface: sp.pickups.floppy }],
  extras: { toolView: null },
})
// Esc or focus loss: the live game draws the paused panel over the last frame.
view({ name: 'view-g-paused', at: [3.5, Y, 0], over: drawPaused })
view({ name: 'view-i-overlong-message', at: [3.5, Y, 0], hud: { message: 'A MESSAGE FAR LONGER THAN THE LIMIT', powerups: { skill: 0.3, sandbox: 0 } } })

// ---- floor 2: its walls (pipeline panels, QA lab tiles, conveyors) and the release room.
const DEG = Math.PI / 180
view({ name: 'view-f2-build-hall', floor: 2, at: [33.5, 46.5, 150 * DEG], hud: { floor: 2 } })
view({ name: 'view-f2-qa-lab', floor: 2, at: [33.5, 28.5, -45 * DEG], hud: { floor: 2 } })
view({ name: 'view-f2-assembly', floor: 2, at: [4.5, 47.5, -60 * DEG], hud: { floor: 2 } })
view({ name: 'view-f2-release-room', floor: 2, at: [44.5, 11.5, -60 * DEG], hud: { floor: 2 } })
view({ name: 'view-f2-boss', floor: 2, at: [41.5, 9.5, 10 * DEG], hud: { floor: 2 } })
view({ name: 'view-f2-pack', floor: 2, at: [38.5, 44.5, -90 * DEG], hud: { floor: 2 } })
view({ name: 'view-f2-overthinker', floor: 2, at: [33.5, 22.5, 0], hud: { floor: 2 } })
view({ name: 'view-f2-green-pr', floor: 2, at: [10.5, 20.5, -60 * DEG], hud: { floor: 2 } })
view({ name: 'view-f3-hall', floor: 3, at: [8.5, 47.5, -60 * DEG], hud: { floor: 3 } })
view({ name: 'view-f3-canary', floor: 3, at: [20.5, 27.5, -100 * DEG], hud: { floor: 3 } })
view({ name: 'view-f3-incident', floor: 3, at: [8.5, 12.5, -30 * DEG], hud: { floor: 3 } })
view({ name: 'view-f3-ramp', floor: 3, at: [57.5, 16.5, 90 * DEG], hud: { floor: 3 } })

// ---- the kitchenette's secret wall (20,53), pushed east from (19,53) by the real rules, caught mid-slide.
{
  const g = newGame(LEVEL1)
  Object.assign(g.player, { x: 19.5, y: 53.5, angle: 0 })
  const input = idleInput()
  input.use = true
  stepTic(g, input)
  input.use = false
  while (g.pushwall && g.pushwall.tics < PUSH_TICS * 1.5) stepTic(g, input)
  if (!g.pushwall) console.log('skipped view-j-secret-sliding: the wall did not move')
  else {
    Object.assign(g.player, { x: 16.5, y: 53.4, angle: 0.08 })
    const ex: ViewExtras = { sprites: [], toolView: sp.tools.unittest.idle, hurtFlash: 0, pickupFlash: 0, hud: hud({ message: g.message || null }) }
    painter.paint(frame, g, ex, { kind: 'none' })
    save(frame, 'view-j-secret-sliding')
  }
}

// ---- 60 sprites in the aisle: a picture and the painter's cost per frame.
const many: WorldSprite[] = []
const crowd = [P.slop.walk[0], P.hallucination.walk[1], P.loop.walk[2], sp.pickups.tokens]
for (let i = 0; i < 60; i++) many.push({ x: 5 + (i % 20) * 1.3, y: 47.4 + ((i / 20) | 0), surface: crowd[i % 4], flash: i % 7 === 0 ? 0.5 : 0 })
view({ name: 'view-z-60-sprites', at: [3.5, Y, 0], sprites: many, hud: { message: 'HELLO', partnerLine: 'HI THERE' } })
const timing = (tints: number) => {
  const ex: ViewExtras = { sprites: many, toolView: sp.tools.unittest.idle, hurtFlash: tints, pickupFlash: tints, hud: hud() }
  for (let i = 0; i < 50; i++) painter.paint(frame, game, ex, { kind: 'none' })
  const t0 = performance.now()
  for (let i = 0; i < 1000; i++) {
    game.player.angle = Math.sin(i / 50) * 0.3
    painter.paint(frame, game, ex, { kind: 'none' })
  }
  return ((performance.now() - t0) / 1000).toFixed(3)
}
console.log(`paint, 60 sprites: ${timing(0)} ms/frame; with both tints: ${timing(0.5)} ms/frame`)

// ---- status bar states, cropped from full frames and stacked.
// The first three carry the resting partner faces (normal, pleased, cheerful); the last, low context.
const bars: Partial<Hud>[] = [
  { context: 100, costCents: 0, tokens: 8, score: 0, face: sp.faces.normal[1] },
  { context: 100, costCents: 999, tokens: 99, score: 123456, face: sp.faces.pleased[1] },
  { context: 42, costCents: 1420, tokens: 7, score: 4200, face: sp.faces.cheerful[1] },
  { context: 5, costCents: 7, tokens: 0, score: 100, face: sp.faces.low },
]
const BAR_TOP = SCREEN_H - 41
const stack = surface(SCREEN_W, bars.length * 41)
bars.forEach((b, i) => {
  const h = hud({ gpus: 0, gpusTotal: 5, keys: { approval: false, api: false }, ...b })
  painter.paint(frame, game, { sprites: [], toolView: null, hurtFlash: 0, pickupFlash: 0, hud: h }, { kind: 'none' })
  stack.px.set(frame.px.subarray(BAR_TOP * SCREEN_W), i * 41 * SCREEN_W)
})
save(stack, 'statusbar', 4)

// ---- full-screen screens.
const screens: [string, (s: Surface) => void][] = [
  ['screen-title-desktop', (s) => drawTitle(s, { touch: false, blink: true })],
  ['screen-title-desktop-blink-off', (s) => drawTitle(s, { touch: false, blink: false })],
  ['screen-title-touch', (s) => drawTitle(s, { touch: true, blink: true })],
  ['screen-exceeded-desktop', (s) => drawExceeded(s, { touch: false, blink: true })],
  ['screen-exceeded-touch', (s) => drawExceeded(s, { touch: true, blink: false })],
  ['screen-paused', (s) => { fillRect(s, 0, 0, SCREEN_W, SCREEN_H, pack('#704030')); drawPaused(s) }],
]
for (const [name, paint] of screens) {
  const s = surface(SCREEN_W, SCREEN_H)
  paint(s)
  save(s, name)
}

console.log(`${written.length} PNGs in ${rel(OUT)}/`)
