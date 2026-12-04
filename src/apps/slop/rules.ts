import {
  areaAt,
  buildAreas,
  hurtPlayer,
  linkAreas,
  MIN_ACTOR_DIST,
  rebuildAreas,
  spawnProblems,
  startFlickers,
  updateProblems,
} from './actors.ts'
import type { AlertingKind, Areas } from './actors.ts'
import { DEG, MESSAGE_TICS, MSG, say, TAU, TIC_RATE } from './common.ts'
import { blocksPlayer, occupiesTile } from './presence.ts'
import { giveTokens, giveTool, selectTool, updateTool } from './tools.ts'

export { MESSAGE_TICS }

/**
 * Slop 3D game rules: pure, DOM-free, stepped at a fixed 70 Hz tic.
 *
 * World units are tiles; x grows east, y grows south, and angle 0 faces
 * east with positive angles turning clockwise on the map (toward +y).
 * Everything here mutates the `Game` it is given so the hot path never
 * allocates; tests drive it tic by tic.
 *
 * Kept to erasable TypeScript (no enums, namespaces or parameter
 * properties) so Node's type stripping can run the tests directly.
 */

export const MAP_SIZE = 64
/** Most tics simulated for one rendered frame; the rest of a long stall is dropped. */
export const MAX_CATCHUP_TICS = 10

/** Half the side of the player's collision box (0x5800 / 0x10000). */
export const PLAYER_RADIUS = 0x5800 / 0x10000
/** Tiles per tic. Forward and strafe use scale 150, backward scale 100. */
export const WALK_FORWARD = (35 * 150) / 65536
export const RUN_FORWARD = (70 * 150) / 65536
export const WALK_BACK = (35 * 100) / 65536
export const RUN_BACK = (70 * 100) / 65536
/** Degrees per tic. */
export const WALK_TURN_DEG = 35 / 20
export const RUN_TURN_DEG = 70 / 20

/** A door moves 1/64 of its width per tic. */
export const DOOR_STEPS = 64
/** Tics a fully open door waits before it tries to close. */
export const DOOR_HOLD_TICS = 300
/**
 * Tics a push wall takes to slide one tile: about 1.3 s per tile, so the
 * usual two-tile slide takes about 2.6 s, slow enough to watch it go.
 */
export const PUSH_TICS = 90
/** Tiles a push wall slides when there is room for it. */
export const PUSH_DIST = 2
/** Seconds of par time for the floor tally, unless a level sets its own (Floor 1 uses this). */
export const PAR_SECONDS = 180
/** Tally bonus per whole second under par. */
export const PAR_BONUS_PER_SECOND = 500
/** Tally bonus for each ratio (resolved, GPUs, secrets) at 100%. */
export const RATIO_BONUS = 10000
/** Context and token levels at the start of a floor. */
export const START_CONTEXT = 100
export const START_TOKENS = 8
/** A floor reached by Next Floor starts with at least this much context. */
export const CARRY_MIN_CONTEXT = 50
/** Pickup amounts. */
export const TOKENS_PICKUP = 8
export const TOKENS_DROP = 4
export const CONTEXT_PICKUP = 20
export const GPU_POINTS = 100
export const FLOPPY_POINTS = 500
/** Timed power-ups last 30 seconds. */
export const POWERUP_TICS = 30 * TIC_RATE
/** SKILL.md movement multiplier. */
export const SKILL_SPEED = 1.3

/** Wall texture ids; 0 is open floor. Doors are not walls (see `doorAt`). */
export const WALL = {
  panel: 1,
  rack: 2,
  crate: 3,
  bay: 4,
  conveyor: 5,
  office: 6,
  vault: 7,
  deploy: 8,
  pipeline: 9,
  lab: 10,
  hall: 11,
  noc: 12,
} as const
export type WallId = (typeof WALL)[keyof typeof WALL]

export type KeyId = 'approval' | 'api'
export type Lock = KeyId | null
export type SpawnType =
  | 'slop'
  | 'hallucination'
  | 'loop'
  | 'greenpr'
  | 'overthinker'
  | 'subagent'
  | 'trashmountain'
  | 'flakytest'
/** The kinds of problem; same as the spawn types. */
export type ProblemKind = SpawnType
export type ToolId = 'linter' | 'unittest' | 'evals' | 'verifier'
export type PickupKind =
  | 'tokens'
  | 'tokens_drop'
  | 'context'
  | 'compaction'
  | 'skill'
  | 'sandbox'
  | 'gpu'
  | 'floppy'
  | 'tool_evals'
  | 'tool_verifier'
export type DoorState = 'closed' | 'opening' | 'open' | 'closing'

/**
 * Map legend, one character per tile:
 *   ' '  solid filler (unused area)     '.'  floor
 *   '#'  panel wall    'R' rack         'C'  crate stack   'B' bay wall
 *   'K'  conveyor      'O' office       'V'  vault         'E' DEPLOY switch (exit)
 *   'P'  pipeline panel                 'Q'  QA lab tiles
 *   'H'  production hall                'N'  incident room monitors
 *   '*'  secret push wall: looks like the walls beside it; Use slides it away 2 tiles
 *   'D'  door          'Y' Approval door   'I' API-key door
 *        (vertical if the tiles north and south are walls, horizontal if east and west are)
 *   'a'  Approval key  'k' API key
 *   's' / 'h' / 'l'  slop / hallucination / loop problem, standing on floor
 *   'w'  Green PR problem, disguised as a resolved file until the player is near
 *   'o'  overthinker problem, standing on floor
 *   'n'  sub-agent; sub-agents near each other form a pack (actors.ts packsOf)
 *   'x'  Trash Mountain (the boss): stays put, piles out more slop
 *   'u'  Flaky Test: flickers in and out of the floor on a cycle of its own
 *   't' +8 tokens     'c' context +20%   'z' compaction (context to 100%)
 *   'm' SKILL.md (faster for 30 s)       'b' sandbox (half damage for 30 s)
 *   'g' GPU (treasure) 'f' floppy backup (+500 points)
 *   'e' eval suite (tool 3)              'r' formal verifier (tool 4)
 *   '^' '>' 'v' '<'  player start, facing north / east / south / west
 */
const WALL_CHARS: Record<string, WallId> = {
  ' ': WALL.panel,
  '#': WALL.panel,
  R: WALL.rack,
  C: WALL.crate,
  B: WALL.bay,
  K: WALL.conveyor,
  O: WALL.office,
  V: WALL.vault,
  E: WALL.deploy,
  P: WALL.pipeline,
  Q: WALL.lab,
  H: WALL.hall,
  N: WALL.noc,
}
const DOOR_CHARS: Record<string, Lock> = { D: null, Y: 'approval', I: 'api' }
const KEY_CHARS: Record<string, KeyId> = { a: 'approval', k: 'api' }
const SPAWN_CHARS: Record<string, SpawnType> = { s: 'slop', h: 'hallucination', l: 'loop', w: 'greenpr', o: 'overthinker', n: 'subagent', x: 'trashmountain', u: 'flakytest' }
const PICKUP_CHARS: Record<string, PickupKind> = {
  t: 'tokens',
  c: 'context',
  z: 'compaction',
  m: 'skill',
  b: 'sandbox',
  g: 'gpu',
  f: 'floppy',
  e: 'tool_evals',
  r: 'tool_verifier',
}
const START_CHARS: Record<string, number> = { '>': 0, v: 90, '<': 180, '^': 270 }

export interface Point {
  x: number
  y: number
}
export interface DoorSpec extends Point {
  /** Door plane runs north-south (walls north and south of it). */
  vertical: boolean
  lock: Lock
}

/** Static, parsed level data; never mutated during play. */
export interface Level {
  name: string
  /** The tally's par time for this floor. */
  parSeconds: number
  size: number
  /** Wall id per tile (y * size + x); 0 = open (floor or door). */
  walls: Uint8Array
  /** Index into `doors` per tile, or -1. */
  doorAt: Int16Array
  doors: DoorSpec[]
  /** Center of the start tile and the facing angle in radians. */
  start: Point & { angle: number }
  keys: (Point & { key: KeyId })[]
  spawns: (Point & { type: SpawnType })[]
  pickups: (Point & { item: PickupKind })[]
  /** Secret push walls ('*'): wall tiles with their neighbors' texture. */
  secrets: Point[]
  exit: Point
}

export function parseLevel(name: string, rows: readonly string[], parSeconds = PAR_SECONDS): Level {
  const size = MAP_SIZE
  if (rows.length !== size) throw new Error(`${name}: ${rows.length} rows, expected ${size}`)
  const walls = new Uint8Array(size * size)
  const doorAt = new Int16Array(size * size).fill(-1)
  const doors: DoorSpec[] = []
  const keys: Level['keys'] = []
  const spawns: Level['spawns'] = []
  const pickups: Level['pickups'] = []
  const secrets: Point[] = []
  let start: Level['start'] | null = null
  let exit: Point | null = null

  rows.forEach((row, y) => {
    if (row.length !== size) throw new Error(`${name}: row ${y} is ${row.length} wide`)
    for (let x = 0; x < size; x++) {
      const c = row[x]
      const i = y * size + x
      const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1
      if (c in WALL_CHARS) {
        walls[i] = WALL_CHARS[c]
        if (c === 'E') exit = { x, y }
      } else if (edge) {
        throw new Error(`${name}: open tile on the map edge at ${x},${y}`)
      } else if (c === '*') {
        secrets.push({ x, y })
      } else if (c in DOOR_CHARS) {
        doorAt[i] = doors.length
        doors.push({ x, y, vertical: false, lock: DOOR_CHARS[c] })
      } else if (c in KEY_CHARS) {
        keys.push({ x: x + 0.5, y: y + 0.5, key: KEY_CHARS[c] })
      } else if (c in SPAWN_CHARS) {
        spawns.push({ x: x + 0.5, y: y + 0.5, type: SPAWN_CHARS[c] })
      } else if (c in PICKUP_CHARS) {
        pickups.push({ x: x + 0.5, y: y + 0.5, item: PICKUP_CHARS[c] })
      } else if (c in START_CHARS) {
        if (start) throw new Error(`${name}: two starts`)
        start = { x: x + 0.5, y: y + 0.5, angle: START_CHARS[c] * DEG }
      } else if (c !== '.') {
        throw new Error(`${name}: unknown tile '${c}' at ${x},${y}`)
      }
    }
  })

  const wallAt = (x: number, y: number) => walls[y * size + x] !== 0
  for (const d of doors) {
    const ns = wallAt(d.x, d.y - 1) && wallAt(d.x, d.y + 1)
    const ew = wallAt(d.x - 1, d.y) && wallAt(d.x + 1, d.y)
    if (ns === ew) throw new Error(`${name}: door at ${d.x},${d.y} needs walls on exactly one axis`)
    d.vertical = ns
  }
  // A secret takes the look of the walls around it so it doesn't stand out.
  for (const s of secrets) {
    const counts = new Map<number, number>()
    for (const [dx, dy] of DIRS) {
      const w = walls[(s.y + dy) * size + s.x + dx]
      if (w) counts.set(w, (counts.get(w) ?? 0) + 1)
    }
    let best: number = WALL.panel
    let n = 0
    for (const [w, c] of counts) if (c > n) [best, n] = [w, c]
    walls[s.y * size + s.x] = best
  }
  if (!start) throw new Error(`${name}: no start`)
  if (!exit) throw new Error(`${name}: no exit switch`)
  return { name, parSeconds, size, walls, doorAt, doors, start, keys, spawns, pickups, secrets, exit }
}

/** East, south, west, north: the four use directions, in angle order. */
export const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

// ---------------------------------------------------------------- state

export interface Door extends DoorSpec {
  state: DoorState
  /** 0 (closed) to DOOR_STEPS (fully open). */
  steps: number
  /** Tics spent fully open. */
  held: number
}

/** A key lying in the world. */
export interface KeyEntity extends Point {
  kind: 'key'
  key: KeyId
  active: boolean
  /** Stops the player (and keeps doors open) when true. */
  blocks: boolean
}

/** A pickup lying in the world; taken by walking onto its tile (when it is any use). */
export interface PickupEntity extends Point {
  kind: 'pickup'
  item: PickupKind
  active: boolean
  blocks: boolean
}

/** Keys and pickups. Problems live in `Game.actors`. */
export type Entity = KeyEntity | PickupEntity

/**
 * What a problem is doing. The renderer maps (state, frame) to sprites:
 * stand, walk[0..3], attack[0..1], pain, resolving[0..2], resolved. The
 * Overthinker's walk also has frames 4..6: standing still, thinking (ponder[0..2]).
 */
export type ActorState = 'stand' | 'walk' | 'attack' | 'pain' | 'resolving' | 'resolved'

/** A problem. Blocks and can be targeted until it starts resolving. */
export interface Actor extends Point {
  kind: ProblemKind
  /** Radians, same convention as the player's angle. */
  facing: number
  state: ActorState
  /** Sprite frame within the state (see ActorState). */
  frame: number
  hp: number
  /** Has noticed the player and is working toward them. */
  alerted: boolean
  /** May turn straight around on its next zig-zag choice (just noticed the player). */
  firstMove: boolean
  /** Tics left before reacting to having noticed the player; 0 = nothing noticed. */
  reaction: number
  /** Index into the current state's steps, and tics left in that step. */
  step: number
  tics: number
  /** Tiles per tic while moving. */
  speed: number
  /** Direction of travel: 0..7 (angle = dir x 45 degrees), -1 none. */
  dir: number
  /** The tile it occupies or is moving into. */
  tx: number
  ty: number
  /** Tiles left to reach the center of (tx, ty). */
  dist: number
  /** Door it is waiting on to open, or -1. */
  door: number
  /** Area (see Areas) it was last in. */
  area: number
  /** A tool it ignores has hit it, and the message saying so has been shown. */
  checksPassed: boolean
  /** Pack it belongs to (see `packsOf`), shared by its pack mates; -1 for problems that work alone. */
  pack: number
  /**
   * Index in `Game.actors` of the problem that spawned it during play, or -1
   * for one placed on the map. Spawned ones give no points and count for
   * nothing in the floor's Resolved ratio.
   */
  parent: number
  /** Trash Mountain: tics until it spawns its next slop. */
  spawnTics: number
  /** Flaky Test: tics into its there-and-gone cycle (see `isGone` in `presence.ts`); 0 for every other kind. */
  flicker: number
}

export interface Player extends Point {
  angle: number
  keys: Record<KeyId, boolean>
  /** Context left, 0..100 (%). */
  context: number
  /** Tokens left, 0..99. */
  tokens: number
  /** Tools installed. */
  tools: Record<ToolId, boolean>
  /** Tool in hand. */
  tool: ToolId
  /** Tool last chosen; comes back when tokens run out and return. */
  chosenTool: ToolId
  /** Tool sprite: -1 idle, otherwise fire[toolFrame] (0..3). */
  toolFrame: number
  /** Tics left in the current tool step. */
  toolTics: number
  /** Fire was down last tic (fire acts on the press). */
  fireHeld: boolean
  /** Tics left of SKILL.md speed and of sandbox protection. */
  skillTics: number
  sandboxTics: number
  /** Damage flash counter: tics left, larger after bigger hits. */
  damageFlash: number
  /** World angle from the player toward the last thing that cost context (NaN if none yet). */
  hurtFrom: number
  /** Where that was relative to the view: -1 left, 0 ahead, 1 right. */
  hurtSide: number
  /** Movement intended this tic, in tiles (used to tell running from walking). */
  thrust: number
  /** Area (see Areas) the player was last in. */
  area: number
}

/** End-of-floor summary, set when the DEPLOY switch is flipped. */
export interface Tally {
  /** Play time, unrounded (finish tic / tic rate). */
  seconds: number
  parSeconds: number
  /** The under-budget bonus: PAR_BONUS_PER_SECOND per whole second under par. */
  timeBonus: number
  resolved: number
  problems: number
  resolvedPct: number
  resolvedBonus: number
  gpus: number
  gpusTotal: number
  gpuPct: number
  gpuBonus: number
  secrets: number
  secretsTotal: number
  secretPct: number
  secretBonus: number
  /** Sum of the bonuses: time plus the three 100% ratio bonuses. */
  bonus: number
  /** Score before the bonuses, and after. */
  baseScore: number
  score: number
}

/** A secret wall sliding away from the player. */
export interface PushWall {
  /** The tile it started from. */
  x: number
  y: number
  /** Direction of travel, one of DIRS. */
  dx: number
  dy: number
  /** Tiles it travels in all: 1 or 2 (PUSH_DIST). */
  dist: number
  /** Tics moved so far; tics / PUSH_TICS is how many tiles along from (x, y) the block sits. */
  tics: number
  /** Wall id (texture) it carries. */
  wall: number
}

/** Things the UI and the sound layer may react to. `actor` indexes `Game.actors`. */
export type GameEvent =
  | { type: 'door'; door: number; opening: boolean }
  | { type: 'locked'; door: number; key: KeyId }
  | { type: 'key'; key: KeyId }
  | { type: 'pickup'; item: PickupKind }
  | { type: 'toolUsed'; tool: ToolId }
  /** `amount` is what the problem lost (doubled if it had not noticed the player). */
  | { type: 'toolHit'; tool: ToolId; kind: ProblemKind; actor: number; amount: number }
  | { type: 'toolMissed'; tool: ToolId }
  | { type: 'toolChanged'; tool: ToolId }
  | { type: 'outOfTokens' }
  /** Only kinds whose spec `alerts` raise it. */
  | { type: 'alerted'; kind: AlertingKind; actor: number }
  | { type: 'attack'; kind: ProblemKind; actor: number; hit: boolean }
  | { type: 'pain'; kind: ProblemKind; actor: number }
  | { type: 'resolved'; kind: ProblemKind; actor: number }
  /** Trash Mountain fell below half its starting value. */
  | { type: 'bossHalf'; kind: ProblemKind; actor: number }
  | { type: 'hurt'; amount: number; from: number }
  | { type: 'powerupEnded'; item: 'skill' | 'sandbox' }
  /** A push wall started sliding from tile (x, y). */
  | { type: 'pushwall'; x: number; y: number }
  /** A secret was found (the first push of a secret wall). */
  | { type: 'secret' }
  | { type: 'exit' }
  | { type: 'exceeded' }

export type Phase = 'playing' | 'complete' | 'exceeded'

export interface Game {
  /**
   * This game's copy of the level: the same data as `source` except `walls`,
   * which changes as push walls slide (a moving wall marks both tiles it
   * spans as solid, so movement, sight and tools treat it as a wall).
   */
  level: Level
  /** The level as parsed, never changed; `restartFloor` starts from it. */
  source: Level
  player: Player
  doors: Door[]
  entities: Entity[]
  actors: Actor[]
  tic: number
  /** 'complete' once DEPLOY is flipped; 'exceeded' when context runs out. */
  phase: Phase
  /** Tics played until the floor ended (either way). */
  finishTic: number
  exitOn: boolean
  message: string
  messageUntil: number
  /** Appended during a tic; the caller drains it. */
  events: GameEvent[]
  /** Generator state for `rnd`. */
  rng: number
  /** Extra half-angle (radians) for picking a hitscan target; the phone UI raises it. */
  aimAssist: number
  /** A token-using tool went off this tic: problems in linked areas hear it. */
  noise: boolean
  score: number
  /** What this floor began with (restored by `restartFloor`). */
  floorStart: Loadout
  /** Cosmetic running cost of tokens spent, in cents. */
  costCents: number
  /** Problems placed on the map that are resolved, and how many there are; spawned ones are not counted. */
  resolved: number
  problemsTotal: number
  gpus: number
  gpusTotal: number
  secretsFound: number
  secretsTotal: number
  /** 1 per `level.secrets` entry once that wall has been pushed. */
  secretsPushed: Uint8Array
  /** The wall sliding right now (only one at a time), or null. */
  pushwall: PushWall | null
  /** Set when phase is 'complete'. */
  tally: Tally | null
  /** Static area map of the level, and which areas link to the player's this tic. */
  areas: Areas
  areaLinked: Uint8Array
}

/** One tic of player intent. Axes run -1..1 and may be analog. */
export interface TicInput {
  /** +1 forward, -1 back. */
  forward: number
  /** +1 right, -1 left. */
  strafe: number
  /** +1 clockwise (right), -1 left. */
  turn: number
  /** Extra turn in radians this tic (mouse look). */
  turnDelta: number
  run: boolean
  /** Edge-triggered: true for the single tic the button went down. */
  use: boolean
  /** Held state of the fire button; a use starts on the tic it goes down. */
  fire: boolean
  /** Pick tool slot 1-4 this tic (0 or absent: no change). */
  selectTool?: 0 | 1 | 2 | 3 | 4
}

export const idleInput = (): TicInput => ({
  forward: 0,
  strafe: 0,
  turn: 0,
  turnDelta: 0,
  run: false,
  use: false,
  fire: false,
  selectTool: 0,
})

/** What a floor starts with: the game's start, or what the floor before ended with. */
export interface Loadout {
  score: number
  context: number
  tokens: number
  tools: Record<ToolId, boolean>
  /** The tool chosen (in hand once there are tokens for it). */
  tool: ToolId
}

export const startLoadout = (): Loadout => ({
  score: 0,
  context: START_CONTEXT,
  tokens: START_TOKENS,
  tools: { linter: true, unittest: true, evals: false, verifier: false },
  tool: 'unittest',
})

/**
 * What a finished floor hands the next one: the score (with its tally
 * bonuses), tokens, tools and the chosen tool, and context raised to
 * CARRY_MIN_CONTEXT. Keys and power-ups stay behind.
 */
export function carryOver(game: Game): Loadout {
  const p = game.player
  return {
    score: game.score,
    context: Math.max(p.context, CARRY_MIN_CONTEXT),
    tokens: p.tokens,
    tools: { ...p.tools },
    tool: p.chosenTool,
  }
}

export interface NewGameOptions {
  /** Seed for the generator (default 1). */
  seed?: number
  /** What the floor starts with (default: `startLoadout()`). */
  loadout?: Loadout
}

export function newGame(source: Level, opts: NewGameOptions = {}): Game {
  const level: Level = { ...source, walls: source.walls.slice() }
  const areas = buildAreas(level)
  const start = level.start
  const startArea = areas.of[Math.floor(start.y) * level.size + Math.floor(start.x)]
  const actors = spawnProblems(level, areas)
  const floorStart = { ...(opts.loadout ?? startLoadout()) }
  floorStart.tools = { ...floorStart.tools }
  const { score, context, tokens, tool } = floorStart
  const game: Game = {
    level,
    source,
    player: {
      x: start.x,
      y: start.y,
      angle: start.angle,
      keys: { approval: false, api: false },
      context,
      tokens,
      tools: { ...floorStart.tools },
      tool: tokens > 0 ? tool : 'linter',
      chosenTool: tool,
      toolFrame: -1,
      toolTics: 0,
      fireHeld: false,
      skillTics: 0,
      sandboxTics: 0,
      damageFlash: 0,
      hurtFrom: NaN,
      hurtSide: 0,
      thrust: 0,
      area: startArea,
    },
    doors: level.doors.map((d): Door => ({ ...d, state: 'closed', steps: 0, held: 0 })),
    entities: [
      ...level.keys.map((k): Entity => ({ kind: 'key', key: k.key, x: k.x, y: k.y, active: true, blocks: false })),
      ...level.pickups.map((p): Entity => ({ kind: 'pickup', item: p.item, x: p.x, y: p.y, active: true, blocks: false })),
    ],
    actors,
    tic: 0,
    phase: 'playing',
    finishTic: 0,
    exitOn: false,
    message: '',
    messageUntil: 0,
    events: [],
    rng: (opts.seed ?? 1) | 0,
    aimAssist: 0,
    noise: false,
    score,
    floorStart,
    costCents: 0,
    resolved: 0,
    problemsTotal: actors.length,
    gpus: 0,
    gpusTotal: level.pickups.filter((p) => p.item === 'gpu').length,
    secretsFound: 0,
    secretsTotal: level.secrets.length,
    secretsPushed: new Uint8Array(level.secrets.length),
    pushwall: null,
    tally: null,
    areas,
    areaLinked: new Uint8Array(Math.max(1, areas.count)),
  }
  startFlickers(game)
  return game
}

/**
 * Start the floor over (the context window was exceeded, or Retry Floor):
 * everything back to its starting state and the loadout back to what the
 * floor began with. The generator carries on, and the aim assist setting stays.
 */
export function restartFloor(game: Game): void {
  const aimAssist = game.aimAssist
  Object.assign(game, newGame(game.source, { seed: game.rng, loadout: game.floorStart }))
  game.aimAssist = aimAssist
}

// ---------------------------------------------------------------- clock

/** Real time carried between frames, in ms x TIC_RATE so tics divide exactly. */
export interface Clock {
  acc: number
}

/** Whole tics due after `dtMs` of real time, capped at MAX_CATCHUP_TICS. */
export function takeTics(clock: Clock, dtMs: number): number {
  clock.acc += Math.max(0, dtMs) * TIC_RATE
  let n = Math.floor(clock.acc / 1000)
  clock.acc -= n * 1000
  if (n > MAX_CATCHUP_TICS) {
    n = MAX_CATCHUP_TICS
    clock.acc = 0
  }
  return n
}

// ---------------------------------------------------------------- queries

const inside = (lv: Level, x: number, y: number) => x >= 0 && y >= 0 && x < lv.size && y < lv.size

/** Does tile (tx, ty) stop movement right now? */
export function tileBlocks(game: Game, tx: number, ty: number): boolean {
  const lv = game.level
  if (!inside(lv, tx, ty)) return true
  const i = ty * lv.size + tx
  if (lv.walls[i]) return true
  const d = lv.doorAt[i]
  return d >= 0 && game.doors[d].state !== 'open'
}

/**
 * Would the player's box centered at (x, y) overlap anything solid (walls,
 * closed doors, problems)? A disguised Green PR is walked over, like the
 * resolved file it passes for, and a Flaky Test is walked through while it
 * is gone. A problem that turned solid around the player (one came back, or
 * was found out, where the player stands) does not hold them: they can walk
 * out of it, though not further in.
 */
export function blockedAt(game: Game, x: number, y: number): boolean {
  const p = game.player
  const r = PLAYER_RADIUS
  const x0 = Math.floor(x - r)
  const x1 = Math.floor(x + r)
  const y0 = Math.floor(y - r)
  const y1 = Math.floor(y + r)
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileBlocks(game, tx, ty)) return true
  for (const e of game.entities) {
    if (e.active && e.blocks && Math.abs(e.x - x) < r + 0.5 && Math.abs(e.y - y) < r + 0.5) return true
  }
  for (const a of game.actors) {
    if (!blocksPlayer(a)) continue
    // Overlap is a gap under MIN_ACTOR_DIST on both axes. From outside, any
    // overlap blocks; from inside, only a move that closes the gap does.
    const gap = Math.max(Math.abs(a.x - x), Math.abs(a.y - y))
    if (gap < MIN_ACTOR_DIST && gap < Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y))) return true
  }
  return false
}

/** Is the player, a blocking entity or a live problem in (or moving into) tile (x, y)? */
export function tileOccupied(game: Game, x: number, y: number): boolean {
  const p = game.player
  const r = PLAYER_RADIUS
  if (Math.floor(p.x - r) <= x && Math.floor(p.x + r) >= x && Math.floor(p.y - r) <= y && Math.floor(p.y + r) >= y)
    return true
  for (const e of game.entities) {
    if (e.active && e.blocks && Math.floor(e.x) === x && Math.floor(e.y) === y) return true
  }
  for (const a of game.actors) {
    if (!occupiesTile(a)) continue
    if ((a.tx === x && a.ty === y) || (Math.floor(a.x) === x && Math.floor(a.y) === y)) return true
  }
  return false
}

/** Facing quantized to the nearest cardinal direction: index into DIRS. */
export function facingDir(angle: number): number {
  const a = ((angle % TAU) + TAU) % TAU
  return Math.round(a / (Math.PI / 2)) % 4
}

/** The tile Use acts on: the neighbor in the facing cardinal direction. */
export function targetTile(p: Point & { angle: number }): Point {
  const [dx, dy] = DIRS[facingDir(p.angle)]
  return { x: Math.floor(p.x) + dx, y: Math.floor(p.y) + dy }
}

// ---------------------------------------------------------------- actions

/** Move by (dx, dy), sliding along whatever blocks the full move. */
export function clipMove(game: Game, dx: number, dy: number): void {
  const p = game.player
  if (!blockedAt(game, p.x + dx, p.y + dy)) {
    p.x += dx
    p.y += dy
  } else if (!blockedAt(game, p.x + dx, p.y)) {
    p.x += dx
  } else if (!blockedAt(game, p.x, p.y + dy)) {
    p.y += dy
  }
}

function operateDoor(game: Game, index: number): void {
  const d = game.doors[index]
  if (d.lock && !game.player.keys[d.lock]) {
    say(game, d.lock === 'approval' ? MSG.needsApproval : MSG.needsApiKey)
    game.events.push({ type: 'locked', door: index, key: d.lock })
    return
  }
  if (d.state === 'closed' || d.state === 'closing') {
    d.state = 'opening'
    if (d.lock) say(game, d.lock === 'approval' ? MSG.approvalDoorOpen : MSG.apiKeyDoorOpen)
    game.events.push({ type: 'door', door: index, opening: true })
  } else if (!tileOccupied(game, d.x, d.y)) {
    d.state = 'closing'
    game.events.push({ type: 'door', door: index, opening: false })
  }
}

/**
 * The one tally percentage, shown in the dialog and used for the bonuses.
 * Rounds down, so 100% means truly all. A category with nothing in it
 * counts as 100%: nothing was left behind, so it reads "0/0 100%" and does
 * not block a Perfect rating.
 */
export function percent(found: number, total: number): number {
  if (!(total > 0)) return 100
  return Math.max(0, Math.min(100, Math.floor((found * 100) / total)))
}

/** The end-of-floor numbers for a game whose clock stopped at `finishTic`. */
export function computeTally(game: Game): Tally {
  // Unrounded, so 180.9 s is over a 180 s par.
  const seconds = game.finishTic / TIC_RATE
  const par = game.level.parSeconds
  const timeBonus = seconds < par ? Math.floor(par - seconds) * PAR_BONUS_PER_SECOND : 0
  const resolvedPct = percent(game.resolved, game.problemsTotal)
  const gpuPct = percent(game.gpus, game.gpusTotal)
  const secretPct = percent(game.secretsFound, game.secretsTotal)
  const full = (pct: number) => (pct === 100 ? RATIO_BONUS : 0)
  const bonus = timeBonus + full(resolvedPct) + full(gpuPct) + full(secretPct)
  return {
    seconds,
    parSeconds: par,
    timeBonus,
    resolved: game.resolved,
    problems: game.problemsTotal,
    resolvedPct,
    resolvedBonus: full(resolvedPct),
    gpus: game.gpus,
    gpusTotal: game.gpusTotal,
    gpuPct,
    gpuBonus: full(gpuPct),
    secrets: game.secretsFound,
    secretsTotal: game.secretsTotal,
    secretPct,
    secretBonus: full(secretPct),
    bonus,
    baseScore: game.score,
    score: game.score + bonus,
  }
}

/** The Use button: operate the door or switch in front of the player. */
export function pressUse(game: Game): void {
  const t = targetTile(game.player)
  const lv = game.level
  if (!inside(lv, t.x, t.y)) return
  if (t.x === lv.exit.x && t.y === lv.exit.y) {
    if (game.exitOn) return
    game.exitOn = true
    game.phase = 'complete'
    game.finishTic = game.tic
    game.message = ''
    game.tally = computeTally(game)
    game.score = game.tally.score
    game.events.push({ type: 'exit' })
    return
  }
  const d = lv.doorAt[t.y * lv.size + t.x]
  if (d >= 0) operateDoor(game, d)
  else pushSecret(game, t.x, t.y)
}

/** Index of the secret wall at (x, y) that `pushed` does not mark as moved, or -1. */
function secretAt(level: Level, pushed: Uint8Array, x: number, y: number): number {
  return level.secrets.findIndex((s, k) => s.x === x && s.y === y && !pushed[k])
}

type TileTest = (x: number, y: number) => boolean

/**
 * Tiles a wall at (x, y) slides along (dx, dy): up to PUSH_DIST while `free`
 * says the next tile is open, but never to rest on a tile where `holdsItem`
 * (a pickup or key lying there): it may pass over one, not stop on it.
 */
function slideDistance(x: number, y: number, dx: number, dy: number, free: TileTest, holdsItem: TileTest): number {
  let dist = 0
  while (dist < PUSH_DIST && free(x + dx * (dist + 1), y + dy * (dist + 1))) dist++
  while (dist > 0 && holdsItem(x + dx * dist, y + dy * dist)) dist--
  return dist
}

/** Is a pickup or key lying in tile (x, y)? */
function itemAt(game: Game, x: number, y: number): boolean {
  return game.entities.some((e) => e.active && Math.floor(e.x) === x && Math.floor(e.y) === y)
}

/** Can a sliding wall move into tile (x, y): open floor, no door, nothing standing there? */
function slideFree(game: Game, x: number, y: number): boolean {
  const lv = game.level
  if (!inside(lv, x, y)) return false
  const i = y * lv.size + x
  return !lv.walls[i] && lv.doorAt[i] < 0 && !tileOccupied(game, x, y)
}

/**
 * Use on a secret wall: it starts sliding away from the player, up to
 * PUSH_DIST tiles of open floor. Only the player pushes walls, one at a time,
 * and each secret wall moves once; its first push counts the secret.
 */
function pushSecret(game: Game, x: number, y: number): void {
  if (game.pushwall) return
  const k = secretAt(game.level, game.secretsPushed, x, y)
  if (k < 0) return
  const [dx, dy] = DIRS[facingDir(game.player.angle)]
  const dist = slideDistance(
    x,
    y,
    dx,
    dy,
    (tx, ty) => slideFree(game, tx, ty),
    (tx, ty) => itemAt(game, tx, ty),
  )
  if (!dist) return
  const lv = game.level
  const wall = lv.walls[y * lv.size + x]
  // The tile it is entering blocks from the start, like the one it is leaving.
  lv.walls[(y + dy) * lv.size + x + dx] = wall
  game.pushwall = { x, y, dx, dy, dist, tics: 0, wall }
  game.secretsPushed[k] = 1
  game.secretsFound++
  say(game, MSG.secret)
  game.events.push({ type: 'pushwall', x, y }, { type: 'secret' })
}

/** Slide the moving wall on by one tic; at rest it is an ordinary wall. */
function updatePushwall(game: Game): void {
  const w = game.pushwall
  if (!w) return
  const lv = game.level
  const n = lv.size
  /** Index of the tile after tile `k` of its path (k = 0 is where it started). */
  const ahead = (k: number) => (w.y + w.dy * (k + 1)) * n + w.x + w.dx * (k + 1)
  /**
   * Start into the tile after tile `k` if it is free: it blocks from then on.
   * The last tile is where it comes to rest, so that one must also hold no
   * pickup or key, even one dropped there after the push began.
   */
  const enter = (k: number) => {
    const i = ahead(k)
    const x = i % n
    const y = (i / n) | 0
    if (!slideFree(game, x, y)) return false
    if (k + 1 === w.dist && itemAt(game, x, y)) return false
    lv.walls[i] = w.wall
    return true
  }
  // Waiting at the end of a tile (see below): the tile ahead is not solid yet.
  const at = w.tics / PUSH_TICS
  if (at > 0 && Number.isInteger(at) && !lv.walls[ahead(at)] && !enter(at)) return
  w.tics++
  if (w.tics % PUSH_TICS) return
  const k = w.tics / PUSH_TICS
  // Fully into tile k: the tile behind it is open floor now.
  lv.walls[(w.y + w.dy * (k - 1)) * n + w.x + w.dx * (k - 1)] = 0
  if (k < w.dist) {
    if (enter(k)) return
    // Something stepped into its path, or a pickup landed on its last tile.
    // It never comes to rest on a pickup:
    // there it waits for the way on to clear. Anywhere else it stops here.
    if (itemAt(game, w.x + w.dx * k, w.y + w.dy * k)) return
    w.dist = k
  }
  game.pushwall = null
  // The room it opened joins the area map, so problems there can hear the player.
  rebuildAreas(game)
}

/** Apply a pickup to the player. False (and it stays on the floor) when it would be no use. */
function take(game: Game, item: PickupKind): boolean {
  const p = game.player
  switch (item) {
    case 'tokens':
    case 'tokens_drop': {
      const added = giveTokens(game, item === 'tokens' ? TOKENS_PICKUP : TOKENS_DROP)
      if (!added) return false
      say(game, MSG.tokens(added))
      return true
    }
    case 'context': {
      if (p.context >= START_CONTEXT) return false
      const added = Math.min(CONTEXT_PICKUP, START_CONTEXT - p.context)
      p.context += added
      say(game, MSG.context(added))
      return true
    }
    case 'compaction':
      if (p.context >= START_CONTEXT) return false
      p.context = START_CONTEXT
      say(game, MSG.compacted)
      return true
    case 'skill':
      p.skillTics = POWERUP_TICS
      say(game, MSG.skill)
      return true
    case 'sandbox':
      p.sandboxTics = POWERUP_TICS
      say(game, MSG.sandbox)
      return true
    case 'gpu':
      game.gpus++
      game.score += GPU_POINTS
      say(game, MSG.gpu)
      return true
    case 'floppy':
      game.score += FLOPPY_POINTS
      say(game, MSG.floppy(FLOPPY_POINTS))
      return true
    case 'tool_evals':
      if (!giveTool(game, 'evals')) return false
      say(game, MSG.evals)
      return true
    case 'tool_verifier':
      if (!giveTool(game, 'verifier')) return false
      say(game, MSG.verifier)
      return true
  }
}

/**
 * Take whatever lies in the player's tile. `entered` is true on the tic the
 * player stepped into it: a context restore refused at full context says so
 * then, once per visit, not on every tic spent standing there.
 */
function pickUp(game: Game, entered: boolean): void {
  const p = game.player
  const tx = Math.floor(p.x)
  const ty = Math.floor(p.y)
  for (const e of game.entities) {
    if (!e.active || Math.floor(e.x) !== tx || Math.floor(e.y) !== ty) continue
    if (e.kind === 'key') {
      e.active = false
      p.keys[e.key] = true
      say(game, e.key === 'approval' ? MSG.gotApproval : MSG.gotApiKey)
      game.events.push({ type: 'key', key: e.key })
    } else if (take(game, e.item)) {
      e.active = false
      game.events.push({ type: 'pickup', item: e.item })
    } else if (entered && (e.item === 'context' || e.item === 'compaction')) {
      say(game, MSG.contextFull)
    }
  }
}

function updateDoor(game: Game, d: Door): void {
  switch (d.state) {
    case 'opening':
      if (++d.steps >= DOOR_STEPS) {
        d.steps = DOOR_STEPS
        d.state = 'open'
        d.held = 0
      }
      break
    case 'open':
      if (d.held < DOOR_HOLD_TICS) d.held++
      // Something in the way: stay open and try again next tic.
      if (d.held >= DOOR_HOLD_TICS && !tileOccupied(game, d.x, d.y)) d.state = 'closing'
      break
    case 'closing':
      if (tileOccupied(game, d.x, d.y)) {
        d.state = 'opening'
        break
      }
      if (--d.steps <= 0) {
        d.steps = 0
        d.state = 'closed'
      }
      break
    case 'closed':
      break
  }
}

function updateTimers(game: Game): void {
  const p = game.player
  if (p.skillTics > 0 && --p.skillTics === 0) game.events.push({ type: 'powerupEnded', item: 'skill' })
  if (p.sandboxTics > 0 && --p.sandboxTics === 0) game.events.push({ type: 'powerupEnded', item: 'sandbox' })
  if (p.damageFlash > 0) p.damageFlash--
}

/** Advance the world by one tic. */
export function stepTic(game: Game, input: TicInput): void {
  if (game.phase !== 'playing') return
  const p = game.player
  updateTimers(game)
  if (input.selectTool) selectTool(game, input.selectTool)

  const turnDeg = input.run ? RUN_TURN_DEG : WALK_TURN_DEG
  p.angle = (((p.angle + input.turn * turnDeg * DEG + input.turnDelta) % TAU) + TAU) % TAU

  const boost = p.skillTics > 0 ? SKILL_SPEED : 1
  const fwd =
    boost *
    (input.forward > 0
      ? input.forward * (input.run ? RUN_FORWARD : WALK_FORWARD)
      : input.forward * (input.run ? RUN_BACK : WALK_BACK))
  const side = boost * input.strafe * (input.run ? RUN_FORWARD : WALK_FORWARD)
  p.thrust = Math.abs(fwd) + Math.abs(side)
  const tileBefore = Math.floor(p.y) * game.level.size + Math.floor(p.x)
  if (fwd || side) {
    const c = Math.cos(p.angle)
    const s = Math.sin(p.angle)
    clipMove(game, c * fwd - s * side, s * fwd + c * side)
  }
  p.area = areaAt(game, p.x, p.y, p.area)
  pickUp(game, Math.floor(p.y) * game.level.size + Math.floor(p.x) !== tileBefore)
  if (input.use) pressUse(game)
  if (game.phase === 'playing') {
    updateTool(game, input.fire)
    linkAreas(game)
    updateProblems(game)
  }
  game.noise = false
  for (const d of game.doors) updateDoor(game, d)
  updatePushwall(game)
  if (game.message && game.tic >= game.messageUntil) game.message = ''
  game.tic++
}

/** Seconds of play so far (or until the floor ended). */
export const playSeconds = (game: Game) => (game.phase === 'playing' ? game.tic : game.finishTic) / TIC_RATE

/** Re-export for callers that want the player-damage rule directly (tests, debug tools). */
export { hurtPlayer }

// ---------------------------------------------------------------- analysis

/**
 * Tiles reachable on foot from `from`, treating doors as open when they are
 * unlocked or `keys` holds their key. 1 = reachable. Used by tests.
 *
 * Unless `pushWalls` is false, a secret wall met on the way is pushed (away
 * from the tile it was reached from, as far as the game would slide it) and
 * the search carries on through the space it opens. A tile the wall comes to
 * rest on stays marked if it was already reached some other way.
 */
export function reachable(
  level: Level,
  from: Point,
  keys: Partial<Record<KeyId, boolean>>,
  opts: { pushWalls?: boolean } = {},
): Uint8Array {
  const n = level.size
  const seen = new Uint8Array(n * n)
  const walls = level.walls.slice()
  const pushed = new Uint8Array(level.secrets.length)
  const open = (x: number, y: number) => inside(level, x, y) && !walls[y * n + x] && level.doorAt[y * n + x] < 0
  const holdsItem = (x: number, y: number) =>
    [...level.pickups, ...level.keys].some((p) => Math.floor(p.x) === x && Math.floor(p.y) === y)
  /** Push the secret at (x, y) along (dx, dy) if it is one and has room; true if it moved. */
  const push = (x: number, y: number, dx: number, dy: number) => {
    if (opts.pushWalls === false) return false
    const k = secretAt(level, pushed, x, y)
    if (k < 0) return false
    const dist = slideDistance(x, y, dx, dy, open, holdsItem)
    if (!dist) return false
    pushed[k] = 1
    walls[(y + dy * dist) * n + x + dx * dist] = walls[y * n + x]
    walls[y * n + x] = 0
    return true
  }
  const passable = (x: number, y: number) => {
    if (!inside(level, x, y)) return false
    const i = y * n + x
    if (walls[i]) return false
    const d = level.doorAt[i]
    if (d < 0) return true
    const lock = level.doors[d].lock
    return !lock || !!keys[lock]
  }
  const sx = Math.floor(from.x)
  const sy = Math.floor(from.y)
  if (!passable(sx, sy)) return seen
  const queue = [sy * n + sx]
  seen[queue[0]] = 1
  while (queue.length) {
    const i = queue.pop()!
    const x = i % n
    const y = (i / n) | 0
    for (const [dx, dy] of DIRS) {
      const j = (y + dy) * n + x + dx
      if (seen[j]) continue
      if (passable(x + dx, y + dy) || (push(x + dx, y + dy, dx, dy) && passable(x + dx, y + dy))) {
        seen[j] = 1
        queue.push(j)
      }
    }
  }
  return seen
}
