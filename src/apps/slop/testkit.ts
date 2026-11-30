/**
 * Shared helpers for the Slop 3D rule tests (not used by the app).
 */
import { DEG } from './common.ts'
import { idleInput, newGame, parseLevel, stepTic } from './rules.ts'
import type { Game, NewGameOptions, TicInput } from './rules.ts'

/** A test map: `rows` drawn from the top-left, the rest solid. */
export function mapOf(rows: string[]) {
  const all = Array.from({ length: 64 }, (_, y) => (rows[y] ?? '').padEnd(64, ' '))
  return parseLevel('test', all)
}

export const gameOf = (rows: string[], opts?: NewGameOptions) => newGame(mapOf(rows), opts)

export const input = (patch: Partial<TicInput> = {}): TicInput => ({ ...idleInput(), ...patch })

export function run(g: Game, tics: number, patch: Partial<TicInput> = {}): void {
  for (let i = 0; i < tics; i++) stepTic(g, input(patch))
}

export function at(g: Game, x: number, y: number, angleDeg = 0): void {
  g.player.x = x
  g.player.y = y
  g.player.angle = angleDeg * DEG
  g.player.area = g.areas.of[Math.floor(y) * g.level.size + Math.floor(x)]
}

/** Run until `done` holds (or `limit` tics pass); returns the tics taken, or -1. */
export function runUntil(g: Game, done: () => boolean, limit = 2000, patch: Partial<TicInput> = {}): number {
  for (let i = 0; i < limit; i++) {
    if (done()) return i
    stepTic(g, input(patch))
  }
  return done() ? limit : -1
}

/** Drain and return the events of type `type`. */
export function eventsOf<T extends Game['events'][number]['type']>(g: Game, type: T) {
  return g.events.filter((e): e is Extract<Game['events'][number], { type: T }> => e.type === type)
}

/** Open a door instantly. */
export function openDoor(g: Game, index: number): void {
  const d = g.doors[index]
  d.state = 'open'
  d.steps = 64
  d.held = 0
}
