/**
 * What a Slop 3D frame should look like, for browser.ts to compare with the
 * pixels the page really drew. The expectation is the game's own painter
 * (render.ts, headless, as in frames.ts) run on the same game state: the same
 * walls with no sprites, then with the one sprite, tool, tint or message under
 * test, all under the same tint flashes the page had up. Frames are 320x200 `Surface`s (0xAABBGGRR, the byte order of canvas
 * ImageData), so a drawn pixel is compared by equality, not by eye.
 *
 * Every function returns a score between 0 and 1 and what it was made of; the
 * caller sets the threshold. None of this touches the page.
 */
import { pack, SCREEN_H, SCREEN_W, surface } from '../../src/apps/slop/art.ts'
import type { Surface } from '../../src/apps/slop/art.ts'
import { blankHud, createPainter, VIEW_H } from '../../src/apps/slop/render.ts'
import type { Game } from '../../src/apps/slop/rules.ts'
import { buildExtras, createViewUi } from '../../src/apps/slop/view.ts'
import type { Hud, RenderWorld, ViewExtras, WorldSprite } from '../../src/apps/slop/render.ts'
import { getSprites, TOOL_H, TOOL_W } from '../../src/apps/slop/sprites.ts'
import type { ToolKind } from '../../src/apps/slop/sprites.ts'

/**
 * The message and power-up timers sit in the top rows of the view, the partner
 * line above the status bar. The first scene row is below the lowest the top
 * HUD reaches: two timer rows (render.ts: 2 + row * (TIMER_H + 1), TIMER_H = 9)
 * with a wide message beneath them, an 11-px panel. render.ts does not export
 * these, so pixels.test.ts checks the bound against a painted frame.
 */
export const SCENE_TOP = 2 + 2 * (9 + 1) + 11
export const SCENE_BOTTOM = VIEW_H - 16
/** Largest walk bob and recoil of the held tool, in pixels (view.ts: 7 * 1.5 across, 5 * 1.5 + 3 down). */
const BOB_X = 11
const BOB_Y = 11
/** The message line's ink (render.ts drawMessage). */
const MESSAGE_INK = pack('#ffd24a')

/** A frame made from canvas ImageData bytes (RGBA, 320x200). */
export function surfaceOf(rgba: Uint8Array): Surface {
  if (rgba.length !== SCREEN_W * SCREEN_H * 4) throw new Error(`expected ${SCREEN_W}x${SCREEN_H} RGBA bytes, got ${rgba.length}`)
  const px = new Uint32Array(rgba.length / 4)
  new Uint8Array(px.buffer).set(rgba)
  return { w: SCREEN_W, h: SCREEN_H, px }
}

/** The two full-view flashes the painter lays over the view, as the page had them up. */
export interface Tint { hurtFlash: number; pickupFlash: number }
const NO_TINT: Tint = { hurtFlash: 0, pickupFlash: 0 }
/** view.ts HURT_FLASH_FULL (not exported; pixels.test.ts checks `hurtFlashOf` against buildExtras): tics of damage flash that tint fully. */
const HURT_FLASH_FULL = 30
/** The painter's hurt tint strength for a player's `damageFlash`, as view.ts buildExtras computes it. */
export function hurtFlashOf(damageFlash: number): number {
  return Math.min(1, damageFlash / HURT_FLASH_FULL)
}

const painter = createPainter()
const viewUi = createViewUi()

/** Every world sprite the page draws for `game` (problems, pickups, keys), as view.ts builds them. */
export function viewSprites(game: Game): WorldSprite[] {
  return buildExtras(game, viewUi).sprites.map((s) => ({ ...s }))
}

/** The painter's frame for `world`: no sprites, no tool, no tint and no message unless `extras` adds them. */
export function paintLocal(world: RenderWorld, extras: Partial<Omit<ViewExtras, 'hud'>> & { hud?: Partial<Hud> } = {}): Surface {
  const frame = surface(SCREEN_W, SCREEN_H)
  const { hud, ...rest } = extras
  painter.paint(frame, world, { sprites: [], toolView: null, hurtFlash: 0, pickupFlash: 0, ...rest, hud: { ...blankHud(), ...hud } }, { kind: 'none' })
  return frame
}

let toolCover: Uint8Array | null = null
/** Pixels any held-tool frame can cover at any bob offset: every tool's opaque pixels, spread by the bob range. */
function toolCovered(): Uint8Array {
  if (toolCover) return toolCover
  const opaque = new Uint8Array(SCREEN_W * SCREEN_H)
  const x0 = (SCREEN_W - TOOL_W) >> 1
  const y0 = VIEW_H - TOOL_H
  for (const t of Object.values(getSprites().tools)) {
    for (const f of [t.idle, ...t.fire]) {
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) if (f.px[j * f.w + i]) opaque[(y0 + j) * SCREEN_W + x0 + i] = 1
    }
  }
  // Spread along x, then along y (down only: the bob never lifts the tool).
  const wide = new Uint8Array(opaque.length)
  for (let y = 0; y < SCREEN_H; y++) {
    for (let x = 0; x < SCREEN_W; x++) {
      if (!opaque[y * SCREEN_W + x]) continue
      for (let k = Math.max(0, x - BOB_X); k <= Math.min(SCREEN_W - 1, x + BOB_X); k++) wide[y * SCREEN_W + k] = 1
    }
  }
  toolCover = new Uint8Array(opaque.length)
  for (let y = 0; y < SCREEN_H; y++) {
    for (let x = 0; x < SCREEN_W; x++) {
      if (!wide[y * SCREEN_W + x]) continue
      for (let k = y; k <= Math.min(SCREEN_H - 1, y + BOB_Y); k++) toolCover[k * SCREEN_W + x] = 1
    }
  }
  return toolCover
}

/** The part of the view no HUD line or held tool covers: where sprites and tints can be judged. */
function inScene(x: number, y: number): boolean {
  return y >= SCENE_TOP && y < SCENE_BOTTOM && !toolCovered()[y * SCREEN_W + x]
}

export interface SpriteCandidate { label: string; surface: Surface; flash?: number }
export interface SpriteMatch {
  /** Pixels the sprite changes in the scene (what the painter draws with it, minus without it), for the best candidate. */
  pixels: number
  /** Share of those pixels the page has exactly as the painter draws them. */
  score: number
  /** Share of them the page still has as the empty view. */
  empty: number
  label: string
  /** The painter's frame for the best candidate, to see next to the page's. */
  want: Surface
}

/**
 * Compare the page with the view plus one sprite at `at`, trying each
 * candidate frame (the sprite's state picks one); the best candidate counts.
 * Pixels under the HUD lines and the held tool are left out. The painter
 * lays the page's tint flashes (`tint`) over the sprite too.
 */
export function matchSprite(page: Surface, world: RenderWorld, at: { x: number; y: number }, candidates: readonly SpriteCandidate[], tint: Tint = NO_TINT): SpriteMatch {
  const empty = paintLocal(world, tint)
  let best: SpriteMatch = { pixels: 0, score: 0, empty: 1, label: 'none', want: empty }
  for (const c of candidates) {
    const sprite: WorldSprite = { x: at.x, y: at.y, surface: c.surface, flash: c.flash ?? 0 }
    const want = paintLocal(world, { sprites: [sprite], ...tint })
    let pixels = 0
    let same = 0
    let blank = 0
    for (let y = SCENE_TOP; y < SCENE_BOTTOM; y++) {
      for (let x = 0; x < SCREEN_W; x++) {
        const i = y * SCREEN_W + x
        if (want.px[i] === empty.px[i] || !inScene(x, y)) continue
        pixels++
        if (page.px[i] === want.px[i]) same++
        if (page.px[i] === empty.px[i]) blank++
      }
    }
    const m = { pixels, score: pixels ? same / pixels : 0, empty: pixels ? blank / pixels : 1, label: c.label, want }
    if (m.score > best.score || best.pixels === 0) best = m
  }
  return best
}

export interface ToolMatch {
  /** Share of the frame's visible opaque pixels the page has exactly, at the best bob offset. */
  score: number
  dx: number
  dy: number
}

/** The tool frame as the page shows it under `tint`: its opaque pixels as the painter tints them. */
function tintedTool(world: RenderWorld, frame: Surface, tint: Tint): Surface {
  if (!tint.hurtFlash && !tint.pickupFlash) return frame
  const drawn = paintLocal(world, { toolView: frame, ...tint })
  const x0 = (SCREEN_W - frame.w) >> 1
  const y0 = VIEW_H - frame.h
  const out = surface(frame.w, frame.h)
  for (let j = 0; j < frame.h; j++) {
    for (let i = 0; i < frame.w; i++) if (frame.px[j * frame.w + i]) out.px[j * frame.w + i] = drawn.px[(y0 + j) * SCREEN_W + x0 + i]
  }
  return out
}

/**
 * How well the page shows one held-tool frame under the page's tint flashes,
 * trying every bob and recoil offset (view.ts moves the tool by them).
 */
export function matchTool(page: Surface, world: RenderWorld, bare: Surface, tint: Tint = NO_TINT): ToolMatch {
  const frame = tintedTool(world, bare, tint)
  const x0 = (SCREEN_W - frame.w) >> 1
  const y0 = VIEW_H - frame.h
  let best: ToolMatch = { score: 0, dx: 0, dy: 0 }
  for (let dy = 0; dy <= BOB_Y; dy++) {
    for (let dx = -BOB_X; dx <= BOB_X; dx++) {
      let opaque = 0
      let same = 0
      for (let j = 0; j < frame.h; j++) {
        const y = y0 + dy + j
        if (y >= SCENE_BOTTOM) break
        for (let i = 0; i < frame.w; i++) {
          const c = frame.px[j * frame.w + i]
          if (!c) continue
          opaque++
          if (page.px[y * SCREEN_W + x0 + dx + i] === c) same++
        }
      }
      const score = opaque ? same / opaque : 0
      if (score > best.score) best = { score, dx, dy }
    }
  }
  return best
}

/** The held tool's idle and fire frames, for `matchTool`. */
export function toolFrames(tool: ToolKind): { idle: Surface; fire: Surface[] } {
  return getSprites().tools[tool]
}

export interface TintMatch {
  /** Scene pixels the hurt tint changes in the painter's frame. */
  pixels: number
  /** Share of them the page has exactly as the painter draws them tinted. */
  score: number
  /** Share of them the page still has as the painter draws them without the hurt tint. */
  untinted: number
  /** The painter's tinted frame, to save when the check fails. */
  expected: Surface
}

/**
 * Whether the page's view has the hurt tint: the painter's frame of the same
 * state (every sprite the page draws, the pickup flash it had up) with and
 * without the hurt tint at `hurtFlash`. Of the pixels the tint changes, the
 * page must have the tinted ones. The caller makes sure the flash is not yet
 * spent.
 */
export function matchHurtTint(page: Surface, world: Game, hurtFlash: number, pickupFlash = 0): TintMatch {
  const sprites = viewSprites(world)
  const tinted = paintLocal(world, { sprites, hurtFlash, pickupFlash })
  const plain = paintLocal(world, { sprites, pickupFlash })
  let pixels = 0
  let same = 0
  let bare = 0
  for (let y = SCENE_TOP; y < SCENE_BOTTOM; y++) {
    for (let x = 0; x < SCREEN_W; x++) {
      const i = y * SCREEN_W + x
      if (tinted.px[i] === plain.px[i] || !inScene(x, y)) continue
      pixels++
      if (page.px[i] === tinted.px[i]) same++
      if (page.px[i] === plain.px[i]) bare++
    }
  }
  return { pixels, score: pixels ? same / pixels : 0, untinted: pixels ? bare / pixels : 1, expected: tinted }
}

export interface TextMatch {
  /** Pixels of the message's ink in the painter's frame. */
  pixels: number
  /** Share of them that are ink in the page too. */
  score: number
}

/**
 * Whether the status message is drawn: the painter's frame with `message`
 * minus the one without gives the ink pixels, which the page must have in the
 * same places. `powerups` moves the line when timers are up.
 */
export function matchMessage(page: Surface, world: RenderWorld, message: string, powerups: Hud['powerups']): TextMatch {
  const without = paintLocal(world, { hud: { powerups } })
  const withText = paintLocal(world, { hud: { powerups, message } })
  let pixels = 0
  let same = 0
  for (let i = 0; i < VIEW_H * SCREEN_W; i++) {
    if (withText.px[i] !== MESSAGE_INK || without.px[i] === MESSAGE_INK) continue
    pixels++
    if (page.px[i] === MESSAGE_INK) same++
  }
  return { pixels, score: pixels ? same / pixels : 0 }
}
