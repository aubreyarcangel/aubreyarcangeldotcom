/**
 * Remembers what the paused game picture was drawn from, so a pause that is
 * kicked again (focus, visibility, window events) does not raycast the same
 * still frame once more. The picture is the game at one tic, the partner's
 * caption and the pickup flash; nothing else reaches it while paused (the
 * rules do not step and the flash does not decay). `reset` forgets the
 * picture: call it whenever anything else was painted or the game restarted.
 */
import type { Game } from './rules.ts'

export interface Still {
  /** The picture on screen was drawn from exactly this. */
  fresh(game: Game, partnerLine: string | null, pickupFlash: number): boolean
  /** Note that the picture was just drawn from this. */
  drawn(game: Game, partnerLine: string | null, pickupFlash: number): void
  reset(): void
}

export function createStill(): Still {
  let game: Game | null = null
  let tic = -1
  let phase = ''
  let message = ''
  let line: string | null = null
  let flash = 0
  return {
    fresh: (g, l, f) => game === g && tic === g.tic && phase === g.phase && message === g.message && line === l && flash === f,
    drawn(g, l, f) {
      game = g
      tic = g.tic
      phase = g.phase
      message = g.message
      line = l
      flash = f
    },
    reset() {
      game = null
    },
  }
}
