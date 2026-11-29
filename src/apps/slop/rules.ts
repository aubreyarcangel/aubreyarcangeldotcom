/**
 * Slop 3D game rules: pure, DOM-free, stepped at a fixed 70 Hz tic.
 *
 * World units are tiles; x grows east, y grows south, and angle 0 faces
 * east with positive angles turning clockwise on the map (towards +y).
 * Everything here mutates the `Game` it is given so the hot path never
 * allocates; tests drive it tic by tic.
 *
 * Kept to erasable TypeScript (no enums, namespaces or parameter
 * properties) so Node's type stripping can run the tests directly.
 */

export const MAP_SIZE = 64
export const TIC_RATE = 70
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
/** How long a status-bar message stays up. */
export const MESSAGE_TICS = 140

const DEG = Math.PI / 180
const TAU = Math.PI * 2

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
} as const
export type WallId = (typeof WALL)[keyof typeof WALL]

export type KeyId = 'approval' | 'api'
export type Lock = KeyId | null
export type SpawnType = 'slop' | 'hallucination' | 'loop'
export type DoorState = 'closed' | 'opening' | 'open' | 'closing'

/**
 * Map legend, one character per tile:
 *   ' '  solid filler (unused area)     '.'  floor
 *   '#'  panel wall    'R' rack         'C'  crate stack   'B' bay wall
 *   'K'  conveyor      'O' office       'V'  vault         'E' DEPLOY switch (exit)
 *   '*'  secret push wall (solid for now; looks like the walls beside it)
 *   'D'  door          'Y' Approval door   'I' API-key door
 *        (vertical if the tiles north and south are walls, horizontal if east and west are)
 *   'a'  Approval key  'k' API key
 *   's' / 'h' / 'l'  slop / hallucination / loop spawn point (floor for now)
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
}
const DOOR_CHARS: Record<string, Lock> = { D: null, Y: 'approval', I: 'api' }
const KEY_CHARS: Record<string, KeyId> = { a: 'approval', k: 'api' }
const SPAWN_CHARS: Record<string, SpawnType> = { s: 'slop', h: 'hallucination', l: 'loop' }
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
  size: number
  /** Wall id per tile (y * size + x); 0 = open (floor or door). */
  walls: Uint8Array
  /** Index into `doors` per tile, or -1. */
  doorAt: Int16Array
  doors: DoorSpec[]
  /** Centre of the start tile and the facing angle in radians. */
  start: Point & { angle: number }
  keys: (Point & { key: KeyId })[]
  /** Not used yet: enemies arrive in a later slice. */
  spawns: (Point & { type: SpawnType })[]
  /** Not used yet: push walls arrive in a later slice. */
  secrets: Point[]
  exit: Point
}

export function parseLevel(name: string, rows: readonly string[]): Level {
  const size = MAP_SIZE
  if (rows.length !== size) throw new Error(`${name}: ${rows.length} rows, expected ${size}`)
  const walls = new Uint8Array(size * size)
  const doorAt = new Int16Array(size * size).fill(-1)
  const doors: DoorSpec[] = []
  const keys: Level['keys'] = []
  const spawns: Level['spawns'] = []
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
  return { name, size, walls, doorAt, doors, start, keys, spawns, secrets, exit }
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

/** Anything placed in the world. Enemies and pickups join this list later. */
export interface Entity extends Point {
  kind: 'key'
  key: KeyId
  active: boolean
  /** Stops the player (and keeps doors open) when true. */
  blocks: boolean
}

export interface Player extends Point {
  angle: number
  keys: Record<KeyId, boolean>
}

/** Things the UI may react to (sounds arrive in a later slice). */
export type GameEvent =
  | { type: 'door'; door: number; opening: boolean }
  | { type: 'locked'; door: number; key: KeyId }
  | { type: 'pickup'; key: KeyId }
  | { type: 'exit' }

export interface Game {
  level: Level
  player: Player
  doors: Door[]
  entities: Entity[]
  tic: number
  phase: 'playing' | 'complete'
  /** Tics played until the exit was flipped. */
  finishTic: number
  exitOn: boolean
  message: string
  messageUntil: number
  /** Appended during a tic; the caller drains it. */
  events: GameEvent[]
}

/** One tic of player intent. Axes run -1..1 and may be analogue. */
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
  /** Hook for tools in a later slice; ignored for now. */
  fire: boolean
}

export const idleInput = (): TicInput => ({
  forward: 0,
  strafe: 0,
  turn: 0,
  turnDelta: 0,
  run: false,
  use: false,
  fire: false,
})

export function newGame(level: Level): Game {
  return {
    level,
    player: {
      x: level.start.x,
      y: level.start.y,
      angle: level.start.angle,
      keys: { approval: false, api: false },
    },
    doors: level.doors.map((d): Door => ({ ...d, state: 'closed', steps: 0, held: 0 })),
    entities: level.keys.map((k): Entity => ({ kind: 'key', key: k.key, x: k.x, y: k.y, active: true, blocks: false })),
    tic: 0,
    phase: 'playing',
    finishTic: 0,
    exitOn: false,
    message: '',
    messageUntil: 0,
    events: [],
  }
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

/** Would the player's box centred at (x, y) overlap anything solid? */
export function blockedAt(game: Game, x: number, y: number): boolean {
  const r = PLAYER_RADIUS
  const x0 = Math.floor(x - r)
  const x1 = Math.floor(x + r)
  const y0 = Math.floor(y - r)
  const y1 = Math.floor(y + r)
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileBlocks(game, tx, ty)) return true
  for (const e of game.entities) {
    if (e.active && e.blocks && Math.abs(e.x - x) < r + 0.5 && Math.abs(e.y - y) < r + 0.5) return true
  }
  return false
}

/** Is the player or a blocking entity in the door's tile? */
export function doorOccupied(game: Game, d: Door): boolean {
  const p = game.player
  const r = PLAYER_RADIUS
  if (
    Math.floor(p.x - r) <= d.x &&
    Math.floor(p.x + r) >= d.x &&
    Math.floor(p.y - r) <= d.y &&
    Math.floor(p.y + r) >= d.y
  )
    return true
  for (const e of game.entities) {
    if (e.active && e.blocks && Math.floor(e.x) === d.x && Math.floor(e.y) === d.y) return true
  }
  return false
}

/** Facing quantised to the nearest cardinal direction: index into DIRS. */
export function facingDir(angle: number): number {
  const a = ((angle % TAU) + TAU) % TAU
  return Math.round(a / (Math.PI / 2)) % 4
}

/** The tile Use acts on: the neighbour in the facing cardinal direction. */
export function targetTile(p: Player): Point {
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

const say = (game: Game, text: string) => {
  game.message = text
  game.messageUntil = game.tic + MESSAGE_TICS
}

function operateDoor(game: Game, index: number): void {
  const d = game.doors[index]
  if (d.lock && !game.player.keys[d.lock]) {
    say(game, d.lock === 'approval' ? 'NEEDS APPROVAL' : 'NEEDS AN API KEY')
    game.events.push({ type: 'locked', door: index, key: d.lock })
    return
  }
  if (d.state === 'closed' || d.state === 'closing') {
    d.state = 'opening'
    game.events.push({ type: 'door', door: index, opening: true })
  } else if (!doorOccupied(game, d)) {
    d.state = 'closing'
    game.events.push({ type: 'door', door: index, opening: false })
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
    game.events.push({ type: 'exit' })
    return
  }
  const d = lv.doorAt[t.y * lv.size + t.x]
  if (d >= 0) operateDoor(game, d)
}

function pickUp(game: Game): void {
  const p = game.player
  const tx = Math.floor(p.x)
  const ty = Math.floor(p.y)
  for (const e of game.entities) {
    if (!e.active || e.kind !== 'key' || Math.floor(e.x) !== tx || Math.floor(e.y) !== ty) continue
    e.active = false
    p.keys[e.key] = true
    say(game, e.key === 'approval' ? 'GOT APPROVAL' : 'GOT AN API KEY')
    game.events.push({ type: 'pickup', key: e.key })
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
      if (d.held >= DOOR_HOLD_TICS && !doorOccupied(game, d)) d.state = 'closing'
      break
    case 'closing':
      if (doorOccupied(game, d)) {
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

/** Advance the world by one tic. */
export function stepTic(game: Game, input: TicInput): void {
  if (game.phase !== 'playing') return
  const p = game.player
  const turnDeg = input.run ? RUN_TURN_DEG : WALK_TURN_DEG
  p.angle = (((p.angle + input.turn * turnDeg * DEG + input.turnDelta) % TAU) + TAU) % TAU

  const fwd = input.forward > 0 ? input.forward * (input.run ? RUN_FORWARD : WALK_FORWARD) : input.forward * (input.run ? RUN_BACK : WALK_BACK)
  const side = input.strafe * (input.run ? RUN_FORWARD : WALK_FORWARD)
  if (fwd || side) {
    const c = Math.cos(p.angle)
    const s = Math.sin(p.angle)
    clipMove(game, c * fwd - s * side, s * fwd + c * side)
  }
  pickUp(game)
  if (input.use) pressUse(game)
  for (const d of game.doors) updateDoor(game, d)
  if (game.message && game.tic >= game.messageUntil) game.message = ''
  game.tic++
}

/** Seconds of play so far (or until the exit). */
export const playSeconds = (game: Game) => (game.phase === 'complete' ? game.finishTic : game.tic) / TIC_RATE

// ---------------------------------------------------------------- analysis

/**
 * Tiles reachable on foot from `from`, treating doors as open when they are
 * unlocked or `keys` holds their key. 1 = reachable. Used by tests.
 */
export function reachable(level: Level, from: Point, keys: Partial<Record<KeyId, boolean>>): Uint8Array {
  const n = level.size
  const seen = new Uint8Array(n * n)
  const passable = (x: number, y: number) => {
    if (!inside(level, x, y)) return false
    const i = y * n + x
    if (level.walls[i]) return false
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
      if (!seen[j] && passable(x + dx, y + dy)) {
        seen[j] = 1
        queue.push(j)
      }
    }
  }
  return seen
}
