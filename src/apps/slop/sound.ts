/**
 * Slop 3D sound layer, minus the synthesis: which effect each game event
 * plays and how loud, the on/off switch and its saved setting. Pure apart
 * from the injected player (sfx.ts) and storage, so it runs under node:test.
 */
import type { GameEvent } from './rules.ts'

/** Every effect sfx.ts can play, grouped as on the audition page. */
export const SFX_GROUPS = {
  tools: ['useLinter', 'useUnitTest', 'useEvals', 'useVerifier', 'toolHit', 'toolMiss', 'outOfTokens', 'toolSwitch'],
  problems: ['slopAlert', 'loopAlert', 'slopAttack', 'hallucinationAttack', 'loopAttack', 'problemPain', 'problemResolved'],
  player: ['hurt', 'lowContext', 'powerupEnd', 'contextExceeded'],
  pickups: [
    'pickupTokens', 'pickupContext', 'pickupCompaction', 'pickupSkill', 'pickupSandbox',
    'pickupGpu', 'pickupFloppy', 'pickupTool', 'pickupKey',
  ],
  world: ['doorOpen', 'doorClose', 'doorLocked', 'secretFound', 'wallSlide', 'deploy'],
  screens: ['menuStart', 'floorComplete'],
} as const

export type SfxName = (typeof SFX_GROUPS)[keyof typeof SFX_GROUPS][number]
export const SFX_NAMES: readonly SfxName[] = Object.values(SFX_GROUPS).flat()

/** Options for one play: linear gain 0..1, stereo pan -1..1, start delay in seconds. */
export interface PlayOpts {
  gain?: number
  pan?: number
  delay?: number
}

/** What sound.ts needs from the synthesizer (sfx.ts implements it). */
export interface SfxPlayer {
  play(name: SfxName, opts?: PlayOpts): void
  /** Create or resume audio. Only call from inside a user gesture. */
  unlock(): void
  stopAll(): void
  /** Close the audio context; a later unlock() makes a new one. */
  dispose(): void
}

/** One effect to play this frame. */
export interface Cue extends PlayOpts {
  name: SfxName
}

/** The little of the game the mapper looks at. `Game` fits it. */
export interface Scene {
  player: { x: number; y: number; angle: number; context: number }
  actors: readonly { x: number; y: number }[]
  doors: readonly { x: number; y: number }[]
}

/** Context below this (in %) is low; matches LOW_CONTEXT in actors.ts. */
export const LOW_CONTEXT_SOUND = 25

/** World sounds at most this many tiles away play at full gain. */
const NEAR_TILES = 2
/** Quieter than this after distance and the sound is skipped. */
export const MIN_GAIN = 0.06
/** Pan never goes fully to one side. */
const PAN_WIDTH = 0.7

/** Minimum milliseconds between two plays of the same effect. */
const DEFAULT_GAP_MS = 40
const GAP_MS: Partial<Record<SfxName, number>> = {
  slopAlert: 400,
  loopAlert: 400,
  slopAttack: 150,
  hallucinationAttack: 150,
  loopAttack: 150,
  problemPain: 90,
  problemResolved: 120,
  toolHit: 60,
  toolMiss: 60,
  hurt: 120,
  doorOpen: 150,
  doorClose: 150,
  doorLocked: 400,
  outOfTokens: 250,
  lowContext: 1500,
  wallSlide: 500,
  pickupTokens: 60,
}
/** At most this many effects start in one frame; the loudest win. */
export const MAX_CUES_PER_FRAME = 4

const TOOL_USE: Record<string, SfxName> = {
  linter: 'useLinter',
  unittest: 'useUnitTest',
  evals: 'useEvals',
  verifier: 'useVerifier',
}
const PICKUP: Record<string, SfxName> = {
  tokens: 'pickupTokens',
  tokens_drop: 'pickupTokens',
  context: 'pickupContext',
  compaction: 'pickupCompaction',
  skill: 'pickupSkill',
  sandbox: 'pickupSandbox',
  gpu: 'pickupGpu',
  floppy: 'pickupFloppy',
  tool_evals: 'pickupTool',
  tool_verifier: 'pickupTool',
}
/** A hallucination is silent when it notices you, by design. */
const ALERT: Record<string, SfxName> = { slop: 'slopAlert', loop: 'loopAlert' }
const ATTACK: Record<string, SfxName> = {
  slop: 'slopAttack',
  hallucination: 'hallucinationAttack',
  loop: 'loopAttack',
}
/** The floor-complete jingle starts this long after the DEPLOY switch. */
const JINGLE_DELAY = 0.45

/** Gain and pan for a sound at (x, y) heard by the player. */
export function placeSound(scene: Scene, x: number, y: number): { gain: number; pan: number } {
  const p = scene.player
  const dx = x - p.x
  const dy = y - p.y
  const d = Math.hypot(dx, dy)
  const gain = d <= NEAR_TILES ? 1 : 1 / (1 + (d - NEAR_TILES) * 0.22)
  // Same convention as actors.ts hurtSide: a positive relative angle is to the right.
  const pan = d < 0.5 ? 0 : Math.sin(Math.atan2(dy, dx) - p.angle) * PAN_WIDTH
  return { gain, pan }
}

type AnyEvent = { type: string; [k: string]: unknown }
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * The effects for one event, before rate limits. Unknown event types play
 * nothing, so new events can be added to the rules before they get a sound.
 */
export function cuesFor(event: GameEvent | AnyEvent, scene: Scene): Cue[] {
  const e = event as AnyEvent
  const at = (name: SfxName | undefined, x: unknown, y: unknown, floor = 0): Cue[] => {
    if (!name) return []
    if (!num(x) || !num(y)) return [{ name, gain: 1, pan: 0 }]
    const { gain, pan } = placeSound(scene, x, y)
    return [{ name, gain: Math.max(floor, gain), pan }]
  }
  const own = (name: SfxName | undefined, gain = 1): Cue[] => (name ? [{ name, gain, pan: 0 }] : [])
  const actor = num(e.actor) ? scene.actors[e.actor] : undefined
  const door = num(e.door) ? scene.doors[e.door] : undefined

  switch (e.type) {
    case 'toolUsed':
      return own(TOOL_USE[String(e.tool)])
    // The hit is the player's own feedback: placed, but never faint.
    case 'toolHit':
      return at('toolHit', actor?.x, actor?.y, 0.5)
    case 'toolMissed':
      return own('toolMiss', 0.8)
    case 'toolChanged':
      return own('toolSwitch', 0.8)
    case 'outOfTokens':
      return own('outOfTokens')
    case 'alerted':
      return at(ALERT[String(e.kind)], actor?.x, actor?.y)
    case 'attack':
      return at(ATTACK[String(e.kind)], actor?.x, actor?.y)
    case 'pain':
      return at('problemPain', actor?.x, actor?.y, 0.3)
    case 'resolved':
      return at('problemResolved', actor?.x, actor?.y, 0.6)
    case 'hurt':
      return own('hurt', num(e.amount) ? Math.min(1, 0.6 + e.amount / 25) : 1)
    case 'powerupEnded':
      return own('powerupEnd', 0.7)
    case 'pickup':
      return own(PICKUP[String(e.item)])
    case 'key':
      return own('pickupKey')
    case 'door':
      return at(e.opening ? 'doorOpen' : 'doorClose', door?.x, door?.y)
    case 'locked':
      return own('doorLocked')
    case 'exit':
      return [{ name: 'deploy', gain: 1, pan: 0 }, { name: 'floorComplete', gain: 1, pan: 0, delay: JINGLE_DELAY }]
    case 'exceeded':
      return own('contextExceeded')
    case 'secret':
      return own('secretFound')
    case 'pushwall':
      return at('wallSlide', e.x, e.y, 0.4)
    default:
      return []
  }
}

/** Turns each frame's events into effects, with distance and rate limits. */
export interface SoundMapper {
  /**
   * Effects for one frame. `contextBefore` is the player's context when the
   * frame began (for the low-context warning); `now` is in milliseconds.
   */
  frame(events: readonly (GameEvent | AnyEvent)[], scene: Scene, contextBefore: number, now: number): Cue[]
  reset(): void
}

export function createSoundMapper(): SoundMapper {
  const last = new Map<SfxName, number>()
  return {
    frame(events, scene, contextBefore, now) {
      const best = new Map<SfxName, Cue>()
      const add = (c: Cue) => {
        if ((c.gain ?? 1) < MIN_GAIN) return
        const prev = best.get(c.name)
        if (!prev || (c.gain ?? 1) > (prev.gain ?? 1)) best.set(c.name, c)
      }
      for (const e of events) for (const c of cuesFor(e, scene)) add(c)
      const ctx = scene.player.context
      if (contextBefore >= LOW_CONTEXT_SOUND && ctx < LOW_CONTEXT_SOUND && ctx > 0) add({ name: 'lowContext', gain: 1, pan: 0 })
      const out: Cue[] = []
      for (const c of best.values()) {
        const t = last.get(c.name)
        if (t !== undefined && now - t < (GAP_MS[c.name] ?? DEFAULT_GAP_MS)) continue
        out.push(c)
      }
      out.sort((a, b) => (b.gain ?? 1) - (a.gain ?? 1))
      out.length = Math.min(out.length, MAX_CUES_PER_FRAME)
      for (const c of out) last.set(c.name, now)
      return out
    },
    reset: () => last.clear(),
  }
}

/** Status-line text when M (or the phone's sound button) flips sound. */
export const SOUND_MSG = { on: 'SOUND ON', off: 'SOUND OFF' } as const

/** Saved next to `slop-records`. */
export const SOUND_KEY = 'slop-sound'

type Store = Pick<Storage, 'getItem' | 'setItem'>
const defaultStore = (): Store | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

/** Sound is off unless the player turned it on before. */
export function loadSoundOn(store: Store | undefined = defaultStore()): boolean {
  try {
    return store?.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}

export function saveSoundOn(on: boolean, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    // Private mode or full storage: the choice just won't persist.
  }
}

/** The game's sound switch: what Slop.tsx talks to. */
export interface Sound {
  enabled(): boolean
  /** Flip sound on or off and save it. Call from a user gesture. Returns the new state. */
  toggle(): boolean
  /** Call from every key press and tap: starts audio once allowed. */
  unlock(): void
  play(name: SfxName, opts?: PlayOpts): void
  frame(events: readonly (GameEvent | AnyEvent)[], scene: Scene, contextBefore: number, now: number): void
  stopAll(): void
  dispose(): void
}

export function createSound(player: SfxPlayer, store: Store | undefined = defaultStore()): Sound {
  let on = loadSoundOn(store)
  const mapper = createSoundMapper()
  return {
    enabled: () => on,
    toggle() {
      on = !on
      saveSoundOn(on, store)
      if (on) {
        player.unlock()
        player.play('toolSwitch')
      } else {
        player.stopAll()
      }
      return on
    },
    unlock() {
      if (on) player.unlock()
    },
    play(name, opts) {
      if (on) player.play(name, opts)
    },
    frame(events, scene, contextBefore, now) {
      if (!on) return
      for (const c of mapper.frame(events, scene, contextBefore, now)) player.play(c.name, c)
    },
    stopAll: () => player.stopAll(),
    dispose() {
      mapper.reset()
      player.dispose()
    },
  }
}
