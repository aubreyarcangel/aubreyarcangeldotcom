import {floorIndex} from './universe.ts'
/**
 * Slop 3D sound layer, minus the synthesis: which effect each game event
 * plays and how loud, the on/off switch and its saved setting. Pure apart
 * from the injected player (sfx.ts) and storage, so it runs under node:test.
 */
import { crossedLowContext } from './actors.ts'
import type { AlertingKind } from './actors.ts'
import type { GameEvent, PickupKind, ProblemKind, ToolId } from './rules.ts'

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
  /**
   * Create or resume audio. Call from every user gesture until audio runs;
   * outside a gesture it does nothing but keep `then`. `then` runs once the
   * clock runs: right away if it already does, else as it starts, if that is
   * within about a second (else it is dropped). Only the latest `then` waits;
   * stopAll() leaves it, dispose() drops it.
   */
  score?(events:readonly GameEvent[],health:number,floor:number,tic:number):void
  unlock(then?: () => void): void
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
  level?: {name:string}
  tic?: number
  player: { x: number; y: number; angle: number; context: number }
  actors: readonly { x: number; y: number }[]
  /** Door tiles (x, y are tile indexes, as in `Level.doors`). */
  doors: readonly { x: number; y: number }[]
}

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

// Typed against the rules' kinds: a new tool, pickup or problem without a sound is a type error.
const TOOL_USE: Record<ToolId, SfxName> = {
  linter: 'useLinter',
  unittest: 'useUnitTest',
  evals: 'useEvals',
  verifier: 'useVerifier',
}
const PICKUP: Record<PickupKind, SfxName> = {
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
/** Only kinds that raise an alert have one; a hallucination is silent, by design. Sub-agents share the loop's beeps. */
const ALERT: Record<AlertingKind, SfxName> = {
  slop: 'slopAlert',
  loop: 'loopAlert',
  // A Green PR dropping its disguise borrows the slop's groan.
  greenpr: 'slopAlert',
  overthinker: 'slopAlert',
  subagent: 'loopAlert',
  trashmountain: 'slopAlert',
  flakytest: 'slopAlert',
}
const ATTACK: Record<ProblemKind, SfxName> = {
  slop: 'slopAttack',
  hallucination: 'hallucinationAttack',
  loop: 'loopAttack',
  greenpr: 'slopAttack',
  overthinker: 'slopAttack',
  subagent: 'loopAttack',
  // Trash Mountain flings files the way slop does, only more of them.
  trashmountain: 'slopAttack',
  flakytest: 'slopAttack',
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

/**
 * The effects for one event, before rate limits. Every GameEvent type has a
 * case, so a new event without a sound is a type error until it gets one
 * (or an explicit `return []` to keep it silent).
 */
export function cuesFor(e: GameEvent, scene: Scene): Cue[] {
  /** Placed at (x, y), never fainter than `floor`; unplaced if the position is unknown. */
  const at = (name: SfxName, x: number | undefined, y: number | undefined, floor = 0): Cue[] => {
    if (x === undefined || y === undefined) return [{ name, gain: 1, pan: 0 }]
    const { gain, pan } = placeSound(scene, x, y)
    return [{ name, gain: Math.max(floor, gain), pan }]
  }
  const atActor = (name: SfxName, i: number, floor = 0) => at(name, scene.actors[i]?.x, scene.actors[i]?.y, floor)
  const own = (name: SfxName, gain = 1): Cue[] => [{ name, gain, pan: 0 }]

  switch (e.type) {
    case 'toolUsed':
      return own(TOOL_USE[e.tool])
    // The hit is the player's own feedback: placed, but never faint.
    case 'toolHit':
      return atActor('toolHit', e.actor, 0.5)
    case 'toolMissed':
      return own('toolMiss', 0.8)
    case 'toolChanged':
      return own('toolSwitch', 0.8)
    case 'outOfTokens':
      return own('outOfTokens')
    case 'alerted':
      return atActor(ALERT[e.kind], e.actor)
    case 'attack':
      return atActor(ATTACK[e.kind], e.actor)
    case 'pain':
      return atActor('problemPain', e.actor, 0.3)
    case 'resolved':
      return atActor('problemResolved', e.actor, 0.6)
    // Trash Mountain below half: it shudders, never faint.
    case 'bossHalf':
      return atActor('problemPain', e.actor, 0.6)
    case 'hurt':
      return own('hurt', Math.min(1, 0.6 + e.amount / 25))
    case 'powerupEnded':
      return own('powerupEnd', 0.7)
    case 'pickup':
      return own(PICKUP[e.item])
    case 'key':
      return own('pickupKey')
    // Doors and push walls give their tile; the sound comes from its center.
    case 'door': {
      const d = scene.doors[e.door]
      return at(e.opening ? 'doorOpen' : 'doorClose', d && d.x + 0.5, d && d.y + 0.5)
    }
    case 'locked':
      return own('doorLocked')
    case 'exit':
      return [{ name: 'deploy', gain: 1, pan: 0 }, { name: 'floorComplete', gain: 1, pan: 0, delay: JINGLE_DELAY }]
    case 'exceeded':
      return own('contextExceeded')
    case 'secret':
      return own('secretFound')
    case 'pushwall':
      return at('wallSlide', e.x + 0.5, e.y + 0.5, 0.4)
    default: {
      const unhandled: never = e
      return unhandled
    }
  }
}

/** Turns each frame's events into effects, with distance and rate limits. */
export interface SoundMapper {
  /**
   * Effects for one frame. `contextBefore` is the player's context when the
   * frame began (for the low-context warning); `now` is in milliseconds.
   * A quiet frame allocates nothing and returns the same empty list.
   */
  frame(events: readonly GameEvent[], scene: Scene, contextBefore: number, now: number): readonly Cue[]
  reset(): void
}

const NO_CUES: readonly Cue[] = Object.freeze([])

export function createSoundMapper(): SoundMapper {
  const last = new Map<SfxName, number>()
  return {
    frame(events, scene, contextBefore, now) {
      const lowContext = crossedLowContext(contextBefore, scene.player.context)
      if (!events.length && !lowContext) return NO_CUES
      const best = new Map<SfxName, Cue>()
      const add = (c: Cue) => {
        if ((c.gain ?? 1) < MIN_GAIN) return
        const prev = best.get(c.name)
        if (!prev || (c.gain ?? 1) > (prev.gain ?? 1)) best.set(c.name, c)
      }
      for (const e of events) for (const c of cuesFor(e, scene)) add(c)
      if (lowContext) add({ name: 'lowContext', gain: 1, pan: 0 })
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

/** Saved next to `slop-records`. */
export const SOUND_KEY = 'slop-modern-sound'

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
  /**
   * Play from a gesture that may be the one starting audio: waits briefly for
   * the clock to run instead of skipping, as play() does.
   */
  playWhenReady(name: SfxName): void
  frame(events: readonly GameEvent[], scene: Scene, contextBefore: number, now: number): void
  stopAll(): void
  dispose(): void
}

export function createSound(player: SfxPlayer, store: Store | undefined = defaultStore(), firstRun=false): Sound {
  let on = loadSoundOn(store)
  try {if(firstRun&&store?.getItem(SOUND_KEY)==null)on=true}catch{ /* keep preference */ }
  const mapper = createSoundMapper()
  return {
    enabled: () => on,
    toggle() {
      on = !on
      saveSoundOn(on, store)
      if (on) {
        // The blip that says sound is on: the clock starts a moment after this
        // tap on most browsers, so it plays as soon as it does.
        player.unlock(() => {
          if (on) player.play('toolSwitch')
        })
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
    playWhenReady(name) {
      if (!on) return
      player.unlock(() => {
        if (on) player.play(name)
      })
    },
    frame(events, scene, contextBefore, now) {
      if (!on) return
      player.score?.(events,scene.player.context,floorIndex(scene.level?.name??""),scene.tic??0)
      for (const c of mapper.frame(events, scene, contextBefore, now)) player.play(c.name, c)
    },
    stopAll: () => player.stopAll(),
    dispose() {
      mapper.reset()
      player.dispose()
    },
  }
}
