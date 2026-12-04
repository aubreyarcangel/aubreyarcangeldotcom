/**
 * Presence: is a problem there, and for what? Each question the rules ask
 * has one answer here, built from the problem's state:
 *
 * - resolving or resolved: no longer in play (`isLive`), but still drawn;
 * - a Green PR still disguised as a resolved file (`isDisguised`);
 * - a Flaky Test in the gone part of its cycle (`isGone`).
 *
 * A new trait that changes whether a problem is there belongs here, so that
 * every question answers for it in one place. Pure: no game state is read
 * beyond the problem itself.
 */
import type { Actor, ProblemKind, ToolId } from './rules.ts'

/** Tools that do nothing to a kind of problem (the hit still costs its token). */
export const IGNORES: Partial<Record<ProblemKind, readonly ToolId[]>> = { greenpr: ['linter', 'unittest'] }

/** A Flaky Test is there for this many tics of its cycle (1.5 s)... */
export const FLAKY_THERE = 105
/** ...then gone for this many (1 s). */
export const FLAKY_GONE = 70
export const FLAKY_CYCLE = FLAKY_THERE + FLAKY_GONE
/** The tell: over the last this many tics before it goes, it is drawn only on alternate steps... */
export const FLAKY_TELL = 21
/** ...of this many tics each. */
export const FLAKY_BLINK = 4

// ---------------------------------------------------------------- states

/** Is this problem still in play (not resolving or resolved)? */
export const isLive = (a: Actor) => a.state !== 'resolving' && a.state !== 'resolved'

/**
 * Is this a Green PR still passing for a resolved file? It stands still,
 * neither sees nor hears, and does not block the player, until the player
 * comes near or a tool that works on it lands.
 */
export const isDisguised = (a: Actor) => a.kind === 'greenpr' && !a.alerted && isLive(a)

/**
 * Is this a Flaky Test in the gone part of its cycle? Gone, it is not drawn,
 * no tool can reach it and its attacks do not happen, and the player and
 * other problems pass through it; it still notices, chases and moves.
 */
export const isGone = (a: Actor) => a.kind === 'flakytest' && isLive(a) && a.flicker >= FLAKY_THERE

// ---------------------------------------------------------------- questions

/** Does it stop the player walking into it? Not when disguised or gone. */
export const blocksPlayer = (a: Actor) => isLive(a) && !isDisguised(a) && !isGone(a)

/** Does it keep other problems off its tile? A disguised Green PR does; a gone Flaky Test does not. */
export const holdsTile = (a: Actor) => isLive(a) && !isGone(a)

/**
 * Is it on its tile for the floor's purposes: holding a door open, or
 * keeping a spawn off it? Even when disguised or gone.
 */
export const occupiesTile = (a: Actor) => isLive(a)

/** Is it there for any tool to land on? Not when gone. */
export const toolReaches = (a: Actor) => isLive(a) && !isGone(a)

/**
 * Does a use of `tool` stop at it, rather than go past to a problem behind?
 * A disguised Green PR is a resolved file to the tools it ignores.
 */
export const toolStopsAt = (a: Actor, tool: ToolId) =>
  toolReaches(a) && !(isDisguised(a) && !!IGNORES[a.kind]?.includes(tool))

/** Is it drawn this tic? Not while gone, nor on alternate FLAKY_BLINK steps of the tell before it goes. */
export function isShown(a: Actor): boolean {
  if (a.kind !== 'flakytest' || !isLive(a)) return true
  const tell = a.flicker - (FLAKY_THERE - FLAKY_TELL)
  return a.flicker < FLAKY_THERE && (tell < 0 || Math.floor(tell / FLAKY_BLINK) % 2 === 0)
}

/** Can it start or land an attack? Not when gone; a disguised Green PR only stands. */
export const canAttack = (a: Actor) => isLive(a) && !isDisguised(a) && !isGone(a)

/** Does it watch and listen for the player? Not when disguised; a gone Flaky Test still does. */
export const sensesPlayer = (a: Actor) => isLive(a) && !isDisguised(a)
