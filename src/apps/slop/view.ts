/**
 * Maps a Slop 3D game to what the renderer draws each frame (`ViewExtras`):
 * world sprites for problems, keys and pickups, the held tool, tint flashes
 * and the status bar. No DOM; the objects and arrays it returns are owned by
 * the `ViewUi` and reused from frame to frame, so nothing is allocated in the
 * steady state.
 *
 * The UI layer keeps a `ViewUi`, feeds it the game's events once per frame
 * (`noteEvents`), decays the pickup flash (`decayFlash`), sets the partner
 * line, and calls `buildExtras`.
 */
import { LOW_CONTEXT, PONDER_FRAME } from './actors.ts'
import { getArt } from './art.ts'
import { isShown } from './presence.ts'
import type { Hud, ViewExtras, WorldSprite } from './render.ts'
import { POWERUP_TICS, RUN_FORWARD } from './rules.ts'
import type { Actor, Game, PickupKind, ToolId } from './rules.ts'
import { getSprites } from './sprites.ts'
import type { PickupKind as SpritePickup, ProblemSprites } from './sprites.ts'
import type { Surface } from './art.ts'
import { TOOL_SLOTS } from './tools.ts'

export const TOOL_NAMES: Record<ToolId, string> = {
  linter: 'LINTER',
  unittest: 'UNIT TEST',
  evals: 'EVALS',
  verifier: 'VERIFIER',
}
/** Tics the face winces after losing context. */
export const HURT_FACE_TICS = 35
/** Tics the face keeps glancing toward where the context went. */
export const GLANCE_HURT_TICS = 140
/** Tics the face smiles after a resolve. */
export const HAPPY_FACE_TICS = 105
/** Share of the floor's problems resolved from which the resting face is pleased, then cheerful. */
export const PLEASED_RATIO = 1 / 3
export const CHEERFUL_RATIO = 2 / 3
/** Tics per glance frame while idle. */
export const GLANCE_TICS = 50
/** Idle glance order: center, left, center, right (indexes into a resting face set). */
const GLANCE = [1, 0, 1, 1, 2, 1] as const
/** Milliseconds for the pickup flash to fade from 1 to 0. */
export const PICKUP_FLASH_MS = 250
/** Hurt tint at full strength for this much damage flash (tics). */
const HURT_FLASH_FULL = 30

/** The rules call the dropped tokens `tokens_drop`; the art calls them `tokens_small`. */
const PICKUP_ART: Record<PickupKind, SpritePickup> = {
  tokens: 'tokens',
  tokens_drop: 'tokens_small',
  context: 'context',
  compaction: 'compaction',
  skill: 'skill',
  sandbox: 'sandbox',
  gpu: 'gpu',
  floppy: 'floppy',
  tool_evals: 'tool_evals',
  tool_verifier: 'tool_verifier',
}

const NEVER = -1e9

export interface ViewUi {
  floor: number
  /** 0..1, set to 1 by a pickup; the caller fades it with `decayFlash`. */
  pickupFlash: number
  /** The partner's line on screen, if any. */
  partnerLine: string | null
  /** game.tic of the last context loss and of the last resolve. */
  lastHurtTic: number
  lastResolvedTic: number
  /** Reused output. */
  readonly extras: ViewExtras & { sprites: WorldSprite[]; toolBob: { x: number; y: number }; hud: Hud }
  readonly pool: WorldSprite[]
}

export function createViewUi(floor = 1): ViewUi {
  const s = getSprites()
  const hud: Hud = {
    floor,
    score: 0,
    tokens: 0,
    context: 100,
    gpus: 0,
    gpusTotal: 0,
    costCents: 0,
    keys: { approval: false, api: false },
    face: s.faces.normal[1],
    toolIcon: s.tools.unittest.icon,
    toolName: TOOL_NAMES.unittest,
    ownedTools: [true, true, false, false],
    activeTool: 1,
    message: null,
    partnerLine: null,
    powerups: { skill: 0, sandbox: 0 },
  }
  return {
    floor,
    pickupFlash: 0,
    partnerLine: null,
    lastHurtTic: NEVER,
    lastResolvedTic: NEVER,
    extras: { sprites: [], toolView: null, toolBob: { x: 0, y: 0 }, hurtFlash: 0, pickupFlash: 0, hud },
    pool: [],
  }
}

/** Forget per-floor memory (after a new game or a restart; game.tic starts again at 0). */
export function resetViewUi(ui: ViewUi): void {
  ui.pickupFlash = 0
  ui.lastHurtTic = NEVER
  ui.lastResolvedTic = NEVER
}

/** Read this frame's game events: pickups flash, hurts and resolves steer the face. */
export function noteEvents(ui: ViewUi, game: Game): void {
  for (const e of game.events) {
    if (e.type === 'pickup' || e.type === 'key') ui.pickupFlash = 1
    else if (e.type === 'hurt') ui.lastHurtTic = game.tic
    else if (e.type === 'resolved') ui.lastResolvedTic = game.tic
  }
}

/** Fade the pickup flash by `dtMs` of real time. */
export function decayFlash(ui: ViewUi, dtMs: number): void {
  if (ui.pickupFlash > 0) ui.pickupFlash = Math.max(0, ui.pickupFlash - dtMs / PICKUP_FLASH_MS)
}

function actorFrame(set: ProblemSprites, a: Actor): Surface {
  const f = a.frame | 0
  switch (a.state) {
    case 'stand':
      return set.stand
    case 'walk':
      // Frames from PONDER_FRAME up are the Overthinker standing still, thinking.
      return f >= PONDER_FRAME && set.ponder ? set.ponder[Math.min(set.ponder.length - 1, f - PONDER_FRAME)] : set.walk[f & 3]
    case 'attack':
      return set.attack[Math.min(set.attack.length - 1, Math.max(0, f))]
    case 'pain':
      return set.pain
    case 'resolving':
      return set.resolving[Math.min(set.resolving.length - 1, Math.max(0, f))]
    case 'resolved':
      return set.resolved
  }
}

/**
 * The resting faces for how clean the floor is: the partner gets happier as
 * more of the floor's problems are resolved.
 */
export function restingFaces(game: Game): readonly Surface[] {
  const faces = getSprites().faces
  const ratio = game.problemsTotal > 0 ? game.resolved / game.problemsTotal : 0
  return ratio >= CHEERFUL_RATIO ? faces.cheerful : ratio >= PLEASED_RATIO ? faces.pleased : faces.normal
}

/** The pair partner's face for this frame: short reactions over the resting face. */
export function chooseFace(game: Game, ui: ViewUi): Surface {
  const faces = getSprites().faces
  const p = game.player
  const t = game.tic
  if (p.context <= 0) return faces.blank
  if (game.phase === 'complete') return faces.happy
  const sinceHurt = t - ui.lastHurtTic
  if (sinceHurt >= 0 && sinceHurt < HURT_FACE_TICS) return faces.hurt
  if (p.context < LOW_CONTEXT) return faces.low
  const sinceResolve = t - ui.lastResolvedTic
  if (sinceResolve >= 0 && sinceResolve < HAPPY_FACE_TICS) return faces.happy
  const rest = restingFaces(game)
  if (sinceHurt >= 0 && sinceHurt < GLANCE_HURT_TICS) return rest[Math.max(-1, Math.min(1, p.hurtSide)) + 1]
  return rest[GLANCE[Math.floor(t / GLANCE_TICS) % GLANCE.length]]
}

/** The pooled sprite at `i`, added (as a placeholder) when the pool is one short. */
function pooled(pool: WorldSprite[], i: number, placeholder: Surface): WorldSprite {
  if (i === pool.length) pool.push({ x: 0, y: 0, surface: placeholder, flash: 0, scale: 1 })
  return pool[i]
}

/** Build this frame's renderer input. The result is reused: read it before the next call. */
export function buildExtras(game: Game, ui: ViewUi): ViewExtras {
  const sp = getSprites()
  const art = getArt()
  const out = ui.extras
  const p = game.player

  // World sprites: every problem (resolved ones stay on the floor; a Flaky Test only while shown) and every active key or pickup.
  let n = 0
  const pool = ui.pool
  for (const a of game.actors) {
    if (!isShown(a)) continue
    const s = pooled(pool, n++, art.keys.api)
    s.x = a.x
    s.y = a.y
    const set = sp.problems[a.kind]
    s.surface = actorFrame(set, a)
    s.scale = a.state === 'resolved' ? 1 : (set.scale ?? 1)
    s.flash = a.state === 'pain' ? 0.6 : 0
  }
  for (const e of game.entities) {
    if (!e.active) continue
    const s = pooled(pool, n++, art.keys.api)
    s.x = e.x
    s.y = e.y
    s.surface = e.kind === 'key' ? art.keys[e.key] : sp.pickups[PICKUP_ART[e.item]]
    s.scale = 1
    s.flash = 0
  }
  const list = out.sprites
  list.length = n
  for (let i = 0; i < n; i++) list[i] = pool[i]

  // The held tool, with a walk bob that grows with speed and a small kick on the effect frame.
  const tool = sp.tools[p.tool]
  const f = p.toolFrame
  out.toolView = f < 0 ? tool.idle : tool.fire[Math.min(tool.fire.length - 1, f)]
  const amp = Math.min(1.5, p.thrust / RUN_FORWARD) * (game.phase === 'playing' ? 1 : 0)
  const phase = game.tic * 0.16
  out.toolBob.x = Math.round(Math.sin(phase) * 7 * amp)
  out.toolBob.y = Math.round(Math.abs(Math.cos(phase)) * 5 * amp) + (f === 1 ? 3 : 0)

  out.hurtFlash = Math.min(1, p.damageFlash / HURT_FLASH_FULL)
  out.pickupFlash = ui.pickupFlash

  const hud = out.hud
  hud.floor = ui.floor
  hud.score = game.score
  hud.tokens = p.tokens
  hud.context = p.context
  hud.gpus = game.gpus
  hud.gpusTotal = game.gpusTotal
  hud.costCents = game.costCents
  hud.keys.approval = p.keys.approval
  hud.keys.api = p.keys.api
  hud.face = chooseFace(game, ui)
  hud.toolIcon = tool.icon
  hud.toolName = TOOL_NAMES[p.tool]
  const owned = hud.ownedTools as boolean[]
  for (let i = 0; i < TOOL_SLOTS.length; i++) owned[i] = p.tools[TOOL_SLOTS[i]]
  hud.activeTool = TOOL_SLOTS.indexOf(p.tool)
  hud.message = game.message || null
  hud.partnerLine = ui.partnerLine
  hud.powerups.skill = p.skillTics / POWERUP_TICS
  hud.powerups.sandbox = p.sandboxTics / POWERUP_TICS
  return out
}

/** The next owned tool after the one in hand (slot order, wrapping), as a 1-based slot. */
export function nextToolSlot(game: Game): 1 | 2 | 3 | 4 {
  const p = game.player
  const at = TOOL_SLOTS.indexOf(p.tool)
  for (let k = 1; k <= TOOL_SLOTS.length; k++) {
    const i = (at + k) % TOOL_SLOTS.length
    if (p.tools[TOOL_SLOTS[i]]) return (i + 1) as 1 | 2 | 3 | 4
  }
  return (at + 1) as 1 | 2 | 3 | 4
}
