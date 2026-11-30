/**
 * Small helpers shared by the Slop 3D rules modules (rules, actors, tools).
 * Only type imports point back at rules.ts, so there is no runtime cycle.
 */
import type { Game } from './rules.ts'

/** How long a status-bar message stays up. */
export const MESSAGE_TICS = 140

/** Show a status-line message. */
export function say(game: Game, text: string): void {
  game.message = text
  game.messageUntil = game.tic + MESSAGE_TICS
}

/**
 * The game's only source of chance: a seeded 32-bit generator kept in
 * `game.rng`, returning an integer 0..255 per call.
 */
export function rnd(game: Game): number {
  let t = (game.rng = (game.rng + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return (t ^ (t >>> 14)) >>> 24
}

/** Largest of the x and y tile gaps between two tiles. */
export const tileGap = (ax: number, ay: number, bx: number, by: number) =>
  Math.max(Math.abs(ax - bx), Math.abs(ay - by))

/** Wrap an angle into -PI..PI. */
export function wrapAngle(a: number): number {
  const TAU = Math.PI * 2
  a = (((a + Math.PI) % TAU) + TAU) % TAU
  return a - Math.PI
}
