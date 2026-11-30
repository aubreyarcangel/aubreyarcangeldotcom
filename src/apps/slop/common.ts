/**
 * Small helpers shared by the Slop 3D rules modules (rules, actors, tools).
 * Only type imports point back at rules.ts, so there is no runtime cycle.
 */
import type { Game } from './rules.ts'

/** Game tics per second: rules step at this fixed rate. */
export const TIC_RATE = 70

export const DEG = Math.PI / 180
export const TAU = Math.PI * 2

/** How long a status-bar message stays up. */
export const MESSAGE_TICS = 140

/**
 * Every transient status-line message. Fixed ones are strings, the rest
 * take a number. textGuards.test.ts checks each is uppercase, at most 28
 * characters and drawable in the bitmap font, so add new messages here.
 */
export const MSG = {
  needsApproval: 'NEEDS APPROVAL',
  needsApiKey: 'NEEDS AN API KEY',
  /** The approval door opening with its key. */
  approvalDoorOpen: 'LOOKS GOOD TO ME',
  /** The API-key door opening with its key. */
  apiKeyDoorOpen: 'APPROVED',
  gotApproval: 'APPROVAL OBTAINED',
  gotApiKey: 'API KEY OBTAINED',
  compacted: 'COMPACTED. CONTEXT RESTORED',
  contextFull: 'CONTEXT ALREADY FULL',
  skill: 'SKILL.MD LOADED: FASTER',
  sandbox: 'SANDBOX ON: PROTECTED',
  gpu: 'GPU ACQUIRED',
  evals: 'EVAL SUITE INSTALLED',
  verifier: 'FORMAL VERIFIER INSTALLED',
  lowContext: 'LOW CONTEXT',
  outOfTokens: 'OUT OF TOKENS',
  secret: 'UNDOCUMENTED FEATURE FOUND',
  /** The Linter or Unit Test hits a Green PR: it ignores them. */
  checksPass: 'CHECKS PASS. STILL WRONG',
  /** Trash Mountain resolved. */
  backlogCleared: 'BACKLOG CLEARED',
  /** Also the title footer's words and the phone SOUND button's label. */
  soundOn: 'SOUND ON',
  soundOff: 'SOUND OFF',
  tokens: (n: number) => `+${n} TOKENS`,
  context: (n: number) => `CONTEXT +${n}%`,
  floppy: (n: number) => `BACKUP FOUND +${n}`,
}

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
  a = (((a + Math.PI) % TAU) + TAU) % TAU
  return a - Math.PI
}
