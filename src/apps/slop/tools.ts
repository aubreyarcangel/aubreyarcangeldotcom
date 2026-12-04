/**
 * Tools: what the player uses to resolve problems. Slot 1 is the linter
 * (close range, free); slots 2-4 spend one token per use. A use runs four
 * 6-tic steps; the effect lands on the second step, and the automatic tools
 * loop back while fire is held. The eval suite works on every problem in
 * the aiming cone at once; the others on the nearest.
 */
import { BODY_HALF_WIDTH, damageProblem, effectOn, IGNORES, isDisguised, isGone, isLive, lineClear } from './actors.ts'
import { MSG, rnd, say, tileGap } from './common.ts'
import type { Actor, Game, ToolId } from './rules.ts'

/** Tools in slot order (slot 1 first). */
export const TOOL_SLOTS: readonly ToolId[] = ['linter', 'unittest', 'evals', 'verifier']
/** Tics per step of a tool's use. */
export const TOOL_STEP_TICS = 6
/** The linter only reaches problems whose center is this close (along the view). */
export const LINTER_RANGE = 1.5
/**
 * Half-angle of the cone a hitscan tool picks its target in: a problem's
 * center within a tenth of the screen width of the crosshair (with the
 * renderer's 0.66 camera plane). `game.aimAssist` widens it.
 */
export const AIM_HALF_ANGLE = Math.atan(0.2 * 0.66)
/** Tokens a tool pickup comes with. */
export const TOOL_PICKUP_TOKENS = 6
export const MAX_TOKENS = 99
/** Cosmetic running cost, in cents per token, by tool. */
export const COST_CENTS: Record<ToolId, number> = { linter: 0, unittest: 2, evals: 3, verifier: 5 }

type Op = 'wait' | 'lint' | 'run' | 'again' | 'runAgain' | 'done'
/**
 * Per step: 'lint' = linter effect, 'run' = token tool effect, 'again' =
 * loop back to the effect step if fire is held, 'runAgain' = effect now and
 * loop back while held, 'done' = back to idle.
 */
const PROGRAM: Record<ToolId, readonly Op[]> = {
  linter: ['wait', 'lint', 'wait', 'done'],
  unittest: ['wait', 'run', 'wait', 'done'],
  evals: ['wait', 'run', 'again', 'done'],
  verifier: ['wait', 'run', 'runAgain', 'done'],
}

export const toolSlot = (t: ToolId) => TOOL_SLOTS.indexOf(t) + 1

interface Aim {
  actor: Actor
  /** Distance along the view. */
  ahead: number
}

/**
 * Every live problem in the aiming cone with a clear line, nearest first
 * (ties in actor order). A gone Flaky Test is not there to aim at: a use
 * goes past it, and the Eval Suite's cone leaves it out.
 */
export function aimTargets(game: Game): Aim[] {
  const p = game.player
  const c = Math.cos(p.angle)
  const s = Math.sin(p.angle)
  const cone = AIM_HALF_ANGLE + Math.max(0, game.aimAssist)
  const found: Aim[] = []
  for (const a of game.actors) {
    if (!isLive(a) || isGone(a)) continue
    const dx = a.x - p.x
    const dy = a.y - p.y
    const ahead = dx * c + dy * s
    if (ahead <= 0) continue
    const side = -dx * s + dy * c
    const body = BODY_HALF_WIDTH[a.kind] ?? 0
    if (Math.abs(Math.atan2(side, ahead)) >= cone && Math.abs(side) > body) continue
    if (!lineClear(game, p.x, p.y, a.x, a.y)) continue
    found.push({ actor: a, ahead })
  }
  return found.sort((a, b) => a.ahead - b.ahead)
}

/** The nearest live problem in the aiming cone with a clear line, and its distance ahead. */
export const aimTarget = (game: Game): Aim | null => aimTargets(game)[0] ?? null

/**
 * What a single-target tool lands on. To a tool that ignores it, a disguised
 * Green PR is a resolved file: the use goes past it to a problem behind, and
 * lands on it only with nothing else in the cone.
 */
function singleTarget(aimed: Aim[], tool: ToolId): Aim | null {
  const passes = (t: Aim) => isDisguised(t.actor) && !!IGNORES[t.actor.kind]?.includes(tool)
  return aimed.find((t) => !passes(t)) ?? aimed[0] ?? null
}

function report(game: Game, target: Actor | null, amount: number, lost = target ? effectOn(target, amount) : 0): void {
  const tool = game.player.tool
  if (!target) {
    game.events.push({ type: 'toolMissed', tool })
    return
  }
  if (IGNORES[target.kind]?.includes(tool)) {
    // The checks pass and nothing changes; it says so once per problem.
    game.events.push({ type: 'toolHit', tool, kind: target.kind, actor: game.actors.indexOf(target), amount: 0 })
    if (!target.checksPassed) {
      target.checksPassed = true
      say(game, MSG.checksPass)
    }
    return
  }
  game.events.push({ type: 'toolHit', tool, kind: target.kind, actor: game.actors.indexOf(target), amount: lost })
  damageProblem(game, target, amount, lost)
}

function lint(game: Game): void {
  game.events.push({ type: 'toolUsed', tool: 'linter' })
  const t = singleTarget(aimTargets(game), 'linter')
  if (!t || t.ahead > LINTER_RANGE) report(game, null, 0)
  else report(game, t.actor, rnd(game) >> 4)
}

function runTool(game: Game): void {
  const p = game.player
  const tool = p.tool
  p.tokens--
  game.costCents += COST_CENTS[tool]
  game.noise = true
  game.events.push({ type: 'toolUsed', tool })
  const aimed = aimTargets(game)
  // Each target rolls its own effect, nearest first, and is judged as it
  // stood before any of them landed (one noticing alerts its pack).
  const hits: { actor: Actor; amount: number; lost: number }[] = []
  const single = singleTarget(aimed, tool)
  for (const { actor: a } of tool === 'evals' ? aimed : single ? [single] : []) {
    const gap = tileGap(a.tx, a.ty, Math.floor(p.x), Math.floor(p.y))
    let amount: number
    if (gap < 2) amount = rnd(game) >> 2
    else if (gap < 4) amount = Math.floor(rnd(game) / 6)
    else if (Math.floor(rnd(game) / 12) < gap) continue
    else amount = Math.floor(rnd(game) / 6)
    hits.push({ actor: a, amount, lost: effectOn(a, amount) })
  }
  if (!hits.length) report(game, null, 0)
  // A hit that resolves Trash Mountain resolves its slop too: skip those later in the list.
  for (const h of hits) if (isLive(h.actor)) report(game, h.actor, h.amount, h.lost)
  if (p.tokens === 0) {
    say(game, MSG.outOfTokens)
    game.events.push({ type: 'outOfTokens' })
  }
}

function setTool(game: Game, tool: ToolId): void {
  if (game.player.tool === tool) return
  game.player.tool = tool
  game.events.push({ type: 'toolChanged', tool })
}

/** Handle tool selection (only between uses, and only with tokens left). */
export function selectTool(game: Game, slot: number): void {
  const p = game.player
  if (p.toolFrame >= 0 || p.tokens === 0) return
  const tool = TOOL_SLOTS[slot - 1]
  if (!tool || !p.tools[tool]) return
  p.chosenTool = tool
  setTool(game, tool)
}

/** Advance the tool for one tic; `fire` is whether the button is down. */
export function updateTool(game: Game, fire: boolean): void {
  const p = game.player
  const pressed = fire && !p.fireHeld
  p.fireHeld = fire
  if (p.toolFrame < 0) {
    if (!pressed) return
    p.toolFrame = 0
    p.toolTics = TOOL_STEP_TICS
    return
  }
  p.toolTics--
  while (p.toolTics <= 0) {
    const op = PROGRAM[p.tool][p.toolFrame]
    if (op === 'done') {
      if (p.tokens === 0) setTool(game, 'linter')
      else setTool(game, p.chosenTool)
      p.toolFrame = -1
      p.toolTics = 0
      return
    }
    if (op === 'lint') lint(game)
    else if (op === 'run' || op === 'runAgain') {
      if (p.tokens > 0) {
        if (op === 'runAgain' && fire) p.toolFrame -= 2
        runTool(game)
      } else if (op === 'run') {
        p.toolFrame++ // nothing to spend: skip ahead to the end
      }
    } else if (op === 'again' && p.tokens > 0 && fire) {
      p.toolFrame -= 2
    }
    p.toolTics += TOOL_STEP_TICS
    p.toolFrame++
  }
}

/** Add tokens (capped). Returns how many were added. */
export function giveTokens(game: Game, n: number): number {
  const p = game.player
  const added = Math.min(n, MAX_TOKENS - p.tokens)
  if (added <= 0) return 0
  // Out of tokens with the linter out: go back to the chosen tool between uses.
  if (p.tokens === 0 && p.toolFrame < 0) setTool(game, p.chosenTool)
  p.tokens += added
  return added
}

/**
 * A tool pickup: install it, add its tokens, and switch to it if it is the
 * best so far. Mid-use, the use in flight finishes as the tool that started
 * it and the switch comes when it ends. Returns false, changing nothing, when
 * the tool is already installed and tokens are full: the pickup is no use.
 */
export function giveTool(game: Game, tool: ToolId): boolean {
  const p = game.player
  if (p.tools[tool] && p.tokens >= MAX_TOKENS) return false
  const best = Math.max(...TOOL_SLOTS.filter((t) => p.tools[t]).map(toolSlot))
  p.tools[tool] = true
  giveTokens(game, TOOL_PICKUP_TOKENS)
  if (toolSlot(tool) > best) {
    p.chosenTool = tool
    if (p.toolFrame < 0) setTool(game, tool)
  }
  return true
}
