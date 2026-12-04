/**
 * Problems: the failure modes that wander the floor until a tool resolves
 * them. Pure and deterministic: every bit of chance comes from `rnd(game)`.
 *
 * Each problem stands still until it notices the player (sight within its
 * field of view, or hearing a token-using tool in a connected area), then
 * works toward the player tile by tile, opening plain doors on the way, and
 * attacks the player's context. Sub-agents come in packs that notice
 * together. Trash Mountain, the boss, stays put instead and spawns slop of
 * its own. Flaky Tests flicker in and out on a cycle of their own. All
 * timings are in 70 Hz tics and distances in tiles.
 */
import { MSG, rnd, say, TIC_RATE, tileGap, wrapAngle } from './common.ts'
import { canAttack, FLAKY_CYCLE, holdsTile, isLive, occupiesTile, sensesPlayer } from './presence.ts'
import type { Actor, ActorState, Game, Level, ProblemKind } from './rules.ts'

// ---------------------------------------------------------------- constants

/** Problems keep their centers at least this far (per axis) from the player's. */
export const MIN_ACTOR_DIST = 1
/** Closer than this on both axes, a problem notices the player whatever it faces. */
export const MIN_SIGHT = 1.5
/** Half the player's horizontal field of view (atan of the renderer's 0.66 camera plane). */
export const VIEW_HALF_ANGLE = Math.atan(0.66)
/** Below this intended speed (tiles per tic) the player counts as walking, not running. */
export const RUN_THRESHOLD = 6000 / 65536
/** Context at or above this never shows the LOW CONTEXT warning. */
export const LOW_CONTEXT = 25
/** Did context just drop below LOW_CONTEXT (but not to 0, which ends the floor)? */
export const crossedLowContext = (before: number, after: number) => before >= LOW_CONTEXT && after < LOW_CONTEXT && after > 0
/** Cap on the damage-flash counter (tics). */
export const DAMAGE_FLASH_MAX = 60

const SPEED = 1 / 65536

/** One frame of a problem's animation. `act` fires as the step ends. */
interface Step {
  frame: number
  tics: number
  think: boolean
  act?: 'ranged' | 'close' | 'heavy' | 'throw'
}
const st = (frame: number, tics: number, think = false, act?: Step['act']): Step => ({ frame, tics, think, act })

/** The walk cycle: four frames with a short pause after the first and third. */
const WALK: readonly Step[] = [st(0, 10, true), st(0, 3), st(1, 8, true), st(2, 10, true), st(2, 3), st(3, 8, true)]
/**
 * The Overthinker walks four cycles (168 tics), then stands still for 72
 * tics (about 1 s) on walk frames 4 to 6, its thought bubble filling with
 * dots, and walks on.
 */
export const PONDER_FRAME = 4
const OVERTHINK_WALK: readonly Step[] = [
  ...WALK,
  ...WALK,
  ...WALK,
  ...WALK,
  st(PONDER_FRAME, 24),
  st(PONDER_FRAME + 1, 24),
  st(PONDER_FRAME + 2, 24),
]

/** Delays (tics) from sensing the player to noticing them. */
const SLOW_REACTION = (game: Game) => 1 + (rnd(game) >> 2)
const QUICK_REACTION = (game: Game) => 1 + (rnd(game) >> 3)

/** Static facts about one kind of problem. Every field is required, so a new kind has to answer each one. */
interface ProblemSpec {
  hp: number
  /** Tiles per tic. */
  chaseSpeed: number
  points: number
  dropsTokens: boolean
  opensDoors: boolean
  feelsPain: boolean
  /** Raises an `alerted` event (and so its sound) when it notices the player. */
  alerts: boolean
  /** Comes in packs that notice together (see packsOf). */
  inPacks: boolean
  /** Tics from sensing the player to noticing them; may draw from the generator. */
  reaction: (game: Game) => number
  walk: readonly Step[]
  /** Runs on each thinking step once it has noticed the player. */
  think: (game: Game, a: Actor) => void
  /** Extra halvings of a ranged attack's damage, for problems with a light touch. */
  rangedSoften: number
  /**
   * Half the width, in tiles, of a body drawn wider than one tile (Trash
   * Mountain is drawn TRASH_SCALE tiles wide): aiming anywhere on it counts.
   */
  bodyHalfWidth: number
}

/** Static facts per kind of problem. */
export const PROBLEM_SPECS = {
  slop: {
    hp: 25, chaseSpeed: 1536 * SPEED, points: 100, dropsTokens: true, opensDoors: true, feelsPain: true,
    alerts: true, inPacks: false, reaction: SLOW_REACTION, walk: WALK, think: thinkChase, rangedSoften: 0, bodyHalfWidth: 0,
  },
  // Confident and quiet about it: no alert, and always a 2-tic reaction.
  hallucination: {
    hp: 50, chaseSpeed: 2560 * SPEED, points: 400, dropsTokens: true, opensDoors: true, feelsPain: true,
    alerts: false, inPacks: false, reaction: () => 2, walk: WALK, think: thinkChase, rangedSoften: 0, bodyHalfWidth: 0,
  },
  loop: {
    hp: 1, chaseSpeed: 3000 * SPEED, points: 200, dropsTokens: false, opensDoors: false, feelsPain: false,
    alerts: true, inPacks: false, reaction: QUICK_REACTION, walk: WALK, think: thinkLoop, rangedSoften: 0, bodyHalfWidth: 0,
  },
  greenpr: {
    hp: 40, chaseSpeed: 2048 * SPEED, points: 300, dropsTokens: true, opensDoors: true, feelsPain: true,
    alerts: true, inPacks: false, reaction: QUICK_REACTION, walk: WALK, think: thinkChase, rangedSoften: 0, bodyHalfWidth: 0,
  },
  // Half Slop's pace, and it does not flinch: a tool hit never cuts its wind-up short.
  overthinker: {
    hp: 150, chaseSpeed: 768 * SPEED, points: 500, dropsTokens: true, opensDoors: true, feelsPain: false,
    alerts: true, inPacks: false, reaction: QUICK_REACTION, walk: OVERTHINK_WALK, think: thinkChase, rangedSoften: 0, bodyHalfWidth: 0,
  },
  // Drops tokens only as the last of its pack to be resolved (see damageProblem).
  subagent: {
    hp: 15, chaseSpeed: 2048 * SPEED, points: 100, dropsTokens: true, opensDoors: true, feelsPain: true,
    alerts: true, inPacks: true, reaction: QUICK_REACTION, walk: WALK, think: thinkChase, rangedSoften: 2, bodyHalfWidth: 0,
  },
  trashmountain: {
    hp: 600, chaseSpeed: 0, points: 5000, dropsTokens: true, opensDoors: false, feelsPain: false,
    alerts: true, inPacks: false, reaction: QUICK_REACTION, walk: WALK, think: thinkBoss, rangedSoften: 0, bodyHalfWidth: 0.8,
  },
  flakytest: {
    hp: 40, chaseSpeed: 1536 * SPEED, points: 250, dropsTokens: true, opensDoors: true, feelsPain: true,
    alerts: true, inPacks: false, reaction: SLOW_REACTION, walk: WALK, think: thinkChase, rangedSoften: 0, bodyHalfWidth: 0,
  },
} satisfies Record<ProblemKind, ProblemSpec>

/** The kinds that raise an `alerted` event when they notice the player. */
export type AlertingKind = { [K in ProblemKind]: (typeof PROBLEM_SPECS)[K]['alerts'] extends true ? K : never }[ProblemKind]
const alerts = (kind: ProblemKind): kind is AlertingKind => PROBLEM_SPECS[kind].alerts
/**
 * Sub-agents whose spawn tiles are at most this many tiles apart on both
 * axes, in the same area, are one pack (and so is anyone near any of them).
 */
export const PACK_RANGE = 3

/** A disguised Green PR shows itself when the player comes within this many tiles. */
export const REVEAL_TILES = 2

/** Context the Overthinker's one heavy hit takes, when it lands. */
export const OVERTHINK_HIT = 25

/** Trash Mountain spawns a slop this often (tics) from half its starting value up... */
export const BOSS_SPAWN_TICS = 6 * TIC_RATE
/** ...and this often below half, when it also throws files. */
export const BOSS_SPAWN_TICS_HALF = 4 * TIC_RATE
/** Most slop of its own it keeps alive at once. */
export const BOSS_MAX_SPAWNED = 4
/** Chance (of 256) per thinking tic below half that it throws files when it has a clear line. */
export const BOSS_THROW_CHANCE = 3
/** Context a thrown file takes: this plus 0..7. */
export const BOSS_THROW_DAMAGE = 6

const PAIN: readonly Step[] = [st(0, 10)]
const ATTACK: Record<ProblemKind, readonly Step[]> = {
  slop: [st(0, 20), st(1, 20, false, 'ranged'), st(0, 20)],
  hallucination: [st(0, 6), st(1, 20, false, 'ranged'), st(0, 10)],
  loop: [st(0, 10), st(1, 10, false, 'close'), st(1, 10), st(0, 10), st(0, 10)],
  greenpr: [st(0, 12), st(1, 16, false, 'ranged'), st(0, 12)],
  // A 100-tic wind-up (about 1.4 s) in plain view; the hit lands as it ends, then a long follow-through.
  overthinker: [st(0, 100, false, 'heavy'), st(1, 40)],
  subagent: [st(0, 10), st(1, 16, false, 'ranged'), st(0, 14)],
  trashmountain: [st(0, 20), st(1, 16, false, 'throw'), st(1, 10), st(0, 14)],
  flakytest: [st(0, 20), st(1, 20, false, 'ranged'), st(0, 20)],
}
const RESOLVING: Record<ProblemKind, readonly Step[]> = {
  slop: [st(0, 15), st(1, 15), st(2, 15)],
  hallucination: [st(0, 11), st(1, 11), st(2, 11)],
  loop: [st(0, 15), st(1, 15), st(2, 15)],
  greenpr: [st(0, 15), st(1, 15), st(2, 15)],
  overthinker: [st(0, 18), st(1, 18), st(2, 18)],
  subagent: [st(0, 10), st(1, 10), st(2, 10)],
  trashmountain: [st(0, 24), st(1, 24), st(2, 24)],
  flakytest: [st(0, 15), st(1, 15), st(2, 15)],
}

function stepsFor(a: Actor): readonly Step[] | null {
  switch (a.state) {
    case 'walk':
      return PROBLEM_SPECS[a.kind].walk
    case 'attack':
      return ATTACK[a.kind]
    case 'pain':
      return PAIN
    case 'resolving':
      return RESOLVING[a.kind]
    default:
      return null
  }
}

// Eight directions in angle order (angle = dir * 45 degrees, clockwise from east).
const NONE = -1
const E = 0
const S = 2
const W = 4
const N = 6
const DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DY = [0, 1, 1, 1, 0, -1, -1, -1]
const opposite = (d: number) => (d < 0 ? NONE : (d + 4) & 7)
/** The diagonal between two perpendicular cardinals. */
function between(a: number, b: number): number {
  const dx = DX[a] + DX[b]
  const dy = DY[a] + DY[b]
  for (let d = 1; d < 8; d += 2) if (DX[d] === dx && DY[d] === dy) return d
  return NONE
}

// ---------------------------------------------------------------- areas

/**
 * Floor split into areas by flood fill, with doors as the boundaries. Doors
 * that are not fully closed link the areas on their two sides.
 */
export interface Areas {
  /** Area per tile, or -1 for walls and doors. */
  of: Int16Array
  count: number
  /** Areas on either side of each door: [door * 2] and [door * 2 + 1] (-1 if none). */
  doorSides: Int16Array
}

export function buildAreas(level: Level): Areas {
  const n = level.size
  const of = new Int16Array(n * n).fill(-1)
  const open = (i: number) => level.walls[i] === 0 && level.doorAt[i] < 0
  let count = 0
  const queue: number[] = []
  for (let start = 0; start < n * n; start++) {
    if (of[start] >= 0 || !open(start)) continue
    of[start] = count
    queue.push(start)
    while (queue.length) {
      const i = queue.pop()!
      const x = i % n
      const y = (i / n) | 0
      for (const j of [i + 1, i - 1, i + n, i - n]) {
        const jx = j % n
        const jy = (j / n) | 0
        if (j < 0 || j >= n * n || Math.abs(jx - x) + Math.abs(jy - y) !== 1) continue
        if (of[j] < 0 && open(j)) {
          of[j] = count
          queue.push(j)
        }
      }
    }
    count++
  }
  const doorSides = new Int16Array(level.doors.length * 2).fill(-1)
  level.doors.forEach((d, k) => {
    // A vertical door is passed east-west; a horizontal one north-south.
    const [ax, ay, bx, by] = d.vertical ? [d.x - 1, d.y, d.x + 1, d.y] : [d.x, d.y - 1, d.x, d.y + 1]
    doorSides[k * 2] = of[ay * n + ax]
    doorSides[k * 2 + 1] = of[by * n + bx]
  })
  return { of, count, doorSides }
}

/** Area of tile (x, y), or `fallback` for doors and walls. */
export function areaAt(game: Game, x: number, y: number, fallback: number): number {
  const a = game.areas.of[Math.floor(y) * game.level.size + Math.floor(x)]
  return a >= 0 ? a : fallback
}

/** Mark every area joined to the player's through doors that are not closed. */
export function linkAreas(game: Game): void {
  const linked = game.areaLinked
  linked.fill(0)
  const start = game.player.area
  if (start < 0) return
  linked[start] = 1
  const sides = game.areas.doorSides
  let changed = true
  while (changed) {
    changed = false
    for (let k = 0; k < game.doors.length; k++) {
      if (game.doors[k].state === 'closed') continue
      const a = sides[k * 2]
      const b = sides[k * 2 + 1]
      if (a < 0 || b < 0) continue
      if (linked[a] !== linked[b]) {
        linked[a] = linked[b] = 1
        changed = true
      }
    }
  }
}

/** Area of tile (x, y), else of its first neighbor that has one (a door tile), else -1. */
function areaNear(areas: Areas, n: number, x: number, y: number): number {
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const tx = x + dx
    const ty = y + dy
    if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue
    const a = areas.of[ty * n + tx]
    if (a >= 0) return a
  }
  return -1
}

/**
 * Rebuild the area map after the walls changed (a push wall came to rest
 * and opened a room), and put the player and every problem back in theirs.
 */
export function rebuildAreas(game: Game): void {
  const n = game.level.size
  const areas = buildAreas(game.level)
  game.areas = areas
  game.areaLinked = new Uint8Array(Math.max(1, areas.count))
  const p = game.player
  p.area = areaNear(areas, n, Math.floor(p.x), Math.floor(p.y))
  for (const a of game.actors) a.area = areaNear(areas, n, Math.floor(a.x), Math.floor(a.y))
}

// ---------------------------------------------------------------- sight

/** Does tile (x, y) block a line of sight? Walls do, and doors that are not fully open. */
function sightBlocks(game: Game, x: number, y: number): boolean {
  const lv = game.level
  if (x < 0 || y < 0 || x >= lv.size || y >= lv.size) return true
  const i = y * lv.size + x
  if (lv.walls[i]) return true
  const d = lv.doorAt[i]
  return d >= 0 && game.doors[d].state !== 'open'
}

/** Is the straight line between two points clear of walls and unopened doors? */
export function lineClear(game: Game, x0: number, y0: number, x1: number, y1: number): boolean {
  let tx = Math.floor(x0)
  let ty = Math.floor(y0)
  const ex = Math.floor(x1)
  const ey = Math.floor(y1)
  const dx = x1 - x0
  const dy = y1 - y0
  const sx = dx > 0 ? 1 : -1
  const sy = dy > 0 ? 1 : -1
  const ddx = dx !== 0 ? 1 / Math.abs(dx) : Infinity
  const ddy = dy !== 0 ? 1 / Math.abs(dy) : Infinity
  let nextX = dx !== 0 ? (sx > 0 ? tx + 1 - x0 : x0 - tx) * ddx : Infinity
  let nextY = dy !== 0 ? (sy > 0 ? ty + 1 - y0 : y0 - ty) * ddy : Infinity
  for (let n = 0; n < 256 && (tx !== ex || ty !== ey); n++) {
    if (nextX < nextY) {
      tx += sx
      nextX += ddx
    } else {
      ty += sy
      nextY += ddy
    }
    if ((tx !== ex || ty !== ey) && sightBlocks(game, tx, ty)) return false
  }
  return true
}

/** Can a problem that has not noticed the player yet see them? */
export function problemSees(game: Game, a: Actor): boolean {
  if (!game.areaLinked[a.area]) return false
  const p = game.player
  const dx = p.x - a.x
  const dy = p.y - a.y
  if (Math.abs(dx) < MIN_SIGHT && Math.abs(dy) < MIN_SIGHT) return true
  // Only what lies on the side it faces (cardinal facings; diagonals see all round).
  if ((a.dir === E && dx < 0) || (a.dir === W && dx > 0) || (a.dir === S && dy < 0) || (a.dir === N && dy > 0))
    return false
  return lineClear(game, a.x, a.y, p.x, p.y)
}

/** Is the problem on the player's screen (so the player can step aside)? */
export function playerSees(game: Game, a: Actor): boolean {
  const p = game.player
  const off = wrapAngle(Math.atan2(a.y - p.y, a.x - p.x) - p.angle)
  return Math.abs(off) < VIEW_HALF_ANGLE && lineClear(game, p.x, p.y, a.x, a.y)
}

// ---------------------------------------------------------------- spawn

/**
 * Pack per spawn: problems of a kind that comes in packs (sub-agents), in
 * the same area within PACK_RANGE of a pack mate of their kind, share a pack,
 * numbered by its first spawn in map order; -1 for every other kind. A lone
 * one is a pack of one.
 */
export function packsOf(level: Level, areas: Areas): number[] {
  const n = level.size
  const area = (s: Level['spawns'][number]) => areas.of[Math.floor(s.y) * n + Math.floor(s.x)]
  const pack = level.spawns.map((s, i) => (PROBLEM_SPECS[s.type].inPacks ? i : -1))
  const root = (i: number): number => (pack[i] === i ? i : (pack[i] = root(pack[i])))
  level.spawns.forEach((s, i) => {
    if (!PROBLEM_SPECS[s.type].inPacks) return
    for (let j = 0; j < i; j++) {
      const o = level.spawns[j]
      if (o.type !== s.type || area(o) !== area(s)) continue
      if (tileGap(Math.floor(s.x), Math.floor(s.y), Math.floor(o.x), Math.floor(o.y)) > PACK_RANGE) continue
      const [a, b] = [root(i), root(j)]
      pack[Math.max(a, b)] = Math.min(a, b)
    }
  })
  return pack.map((p, i) => (p < 0 ? -1 : root(i)))
}

/** A problem standing at each spawn, facing down its longest open line of floor. */
export function spawnProblems(level: Level, areas: Areas): Actor[] {
  const n = level.size
  const floor = (x: number, y: number) => level.walls[y * n + x] === 0 && level.doorAt[y * n + x] < 0
  const packs = packsOf(level, areas)
  return level.spawns.map((s, i): Actor => {
    const tx = Math.floor(s.x)
    const ty = Math.floor(s.y)
    let dir = E
    let best = -1
    for (const d of [E, S, W, N]) {
      let run = 0
      while (run < n && floor(tx + DX[d] * (run + 1), ty + DY[d] * (run + 1))) run++
      if (run > best) [dir, best] = [d, run]
    }
    return {
      kind: s.type,
      x: tx + 0.5,
      y: ty + 0.5,
      facing: (dir * Math.PI) / 4,
      state: 'stand',
      frame: 0,
      hp: PROBLEM_SPECS[s.type].hp,
      alerted: false,
      firstMove: false,
      reaction: 0,
      step: 0,
      tics: 0,
      speed: 0,
      dir,
      tx,
      ty,
      dist: 0,
      door: -1,
      area: areas.of[ty * n + tx],
      checksPassed: false,
      pack: packs[i],
      parent: -1,
      spawnTics: BOSS_SPAWN_TICS,
      flicker: 0,
    }
  })
}

/**
 * Start each Flaky Test at its own point in the cycle, from the seeded
 * generator, so a group of them is out of step. Draws nothing on a floor
 * without one.
 */
export function startFlickers(game: Game): void {
  for (const a of game.actors) if (a.kind === 'flakytest') a.flicker = Math.floor((rnd(game) * FLAKY_CYCLE) / 256)
}

// ---------------------------------------------------------------- state changes

/** Put a problem into `state` at its first step. */
export function enter(a: Actor, state: ActorState): void {
  a.state = state
  a.step = 0
  const steps = stepsFor(a)
  a.tics = steps ? steps[0].tics : 0
  a.frame = steps ? steps[0].frame : 0
}

const indexOf = (game: Game, a: Actor) => game.actors.indexOf(a)

/** Live problems in `a`'s pack, other than `a` itself. */
const packMates = (game: Game, a: Actor) =>
  a.pack < 0 ? [] : game.actors.filter((o) => o !== a && o.pack === a.pack && isLive(o))

/** The problem has noticed the player: start working toward them. Its whole pack notices too. */
export function notice(game: Game, a: Actor): void {
  if (a.alerted) return
  a.alerted = true
  a.firstMove = true
  a.reaction = 0
  a.speed = PROBLEM_SPECS[a.kind].chaseSpeed
  if (a.door >= 0) {
    a.door = -1
    a.dist = 0
  }
  enter(a, 'walk')
  if (alerts(a.kind)) game.events.push({ type: 'alerted', kind: a.kind, actor: indexOf(game, a) })
  for (const o of packMates(game, a)) notice(game, o)
}

/** What a tool's effect of `amount` takes from a problem: unalerted problems take double. */
export const effectOn = (a: Actor, amount: number) => (a.alerted ? amount : amount * 2)

/**
 * Apply a tool's effect (see `effectOn`). `lost` overrides what the problem
 * loses, for a tool that worked out every target's share before any landed.
 * Returns true if resolved.
 */
export function damageProblem(game: Game, a: Actor, amount: number, lost = effectOn(a, amount)): boolean {
  if (!isLive(a)) return false
  const before = a.hp
  a.hp -= lost
  const actor = indexOf(game, a)
  const spec = PROBLEM_SPECS[a.kind]
  if (a.hp <= 0) {
    enter(a, 'resolving')
    a.door = -1
    // Spawned in play: tokens as usual, but no points and no part in the Resolved ratio.
    if (a.parent < 0) {
      game.score += spec.points
      game.resolved++
    }
    // A pack drops its tokens once, from the last of it to go.
    if (spec.dropsTokens && !packMates(game, a).length) {
      game.entities.push({
        kind: 'pickup',
        item: 'tokens_drop',
        x: Math.floor(a.x) + 0.5,
        y: Math.floor(a.y) + 0.5,
        active: true,
        blocks: false,
      })
    }
    game.events.push({ type: 'resolved', kind: a.kind, actor })
    if (a.kind === 'trashmountain') {
      say(game, MSG.backlogCleared)
      resolveSpawned(game, actor)
    }
    return true
  }
  if (a.kind === 'trashmountain' && before * 2 >= spec.hp && a.hp * 2 < spec.hp) {
    game.events.push({ type: 'bossHalf', kind: a.kind, actor })
    // Below half it spawns faster from now, not from after the next spawn.
    a.spawnTics = Math.min(a.spawnTics, BOSS_SPAWN_TICS_HALF)
  }
  notice(game, a)
  if (PROBLEM_SPECS[a.kind].feelsPain) {
    enter(a, 'pain')
    game.events.push({ type: 'pain', kind: a.kind, actor })
  }
  return false
}

/** Everything problem `parent` spawned goes with it: resolved, with no tokens, points or events. */
function resolveSpawned(game: Game, parent: number): void {
  for (const o of game.actors) {
    if (o.parent !== parent || !isLive(o)) continue
    enter(o, 'resolving')
    o.door = -1
  }
}

/** Take context from the player. `from` is the problem responsible. */
export function hurtPlayer(game: Game, amount: number, from: Actor): void {
  if (game.phase !== 'playing') return
  const p = game.player
  if (p.sandboxTics > 0) amount >>= 1
  if (amount <= 0) return
  const before = p.context
  p.context = Math.max(0, p.context - amount)
  p.damageFlash = Math.min(DAMAGE_FLASH_MAX, p.damageFlash + amount)
  p.hurtFrom = Math.atan2(from.y - p.y, from.x - p.x)
  const rel = wrapAngle(p.hurtFrom - p.angle)
  p.hurtSide = Math.abs(rel) < Math.PI / 6 ? 0 : rel > 0 ? 1 : -1
  game.events.push({ type: 'hurt', amount, from: p.hurtFrom })
  if (p.context === 0) {
    game.phase = 'exceeded'
    game.finishTic = game.tic
    game.message = ''
    game.events.push({ type: 'exceeded' })
  } else if (crossedLowContext(before, p.context)) {
    say(game, MSG.lowContext)
  }
}

/** A problem asks a door to open (or to stay open a while longer). */
export function openDoorFor(game: Game, index: number): void {
  const d = game.doors[index]
  if (d.state === 'closed' || d.state === 'closing') {
    d.state = 'opening'
    game.events.push({ type: 'door', door: index, opening: true })
  } else if (d.state === 'open') {
    d.held = 0
  }
}

// ---------------------------------------------------------------- movement

/** Is tile (x, y) taken by another problem? A gone Flaky Test takes none. */
function claimed(game: Game, self: Actor, x: number, y: number): boolean {
  for (const o of game.actors) if (o !== self && holdsTile(o) && o.tx === x && o.ty === y) return true
  return false
}

/** May the problem step onto (x, y) without any door business? */
function plainFree(game: Game, a: Actor, x: number, y: number): boolean {
  const lv = game.level
  if (x < 0 || y < 0 || x >= lv.size || y >= lv.size) return false
  const i = y * lv.size + x
  if (lv.walls[i]) return false
  const d = lv.doorAt[i]
  if (d >= 0 && game.doors[d].state !== 'open') return false
  return !claimed(game, a, x, y)
}

/** Try to start a one-tile move in direction `d`. */
function tryWalk(game: Game, a: Actor, d: number): boolean {
  if (d < 0) return false
  const nx = a.tx + DX[d]
  const ny = a.ty + DY[d]
  const lv = game.level
  let door = -1
  if (d & 1) {
    if (!plainFree(game, a, nx, ny) || !plainFree(game, a, nx, a.ty) || !plainFree(game, a, a.tx, ny)) return false
  } else if (!PROBLEM_SPECS[a.kind].opensDoors) {
    if (!plainFree(game, a, nx, ny)) return false
  } else {
    if (nx < 0 || ny < 0 || nx >= lv.size || ny >= lv.size) return false
    const i = ny * lv.size + nx
    if (lv.walls[i] || claimed(game, a, nx, ny)) return false
    const k = lv.doorAt[i]
    if (k >= 0 && game.doors[k].state !== 'open') {
      if (game.doors[k].lock) return false
      door = k
    }
  }
  a.dir = d
  a.facing = (d * Math.PI) / 4
  a.tx = nx
  a.ty = ny
  if (door >= 0) {
    openDoorFor(game, door)
    a.door = door
    a.dist = 0
  } else {
    a.dist = 1
  }
  return true
}

const playerTile = (game: Game) => [Math.floor(game.player.x), Math.floor(game.player.y)]

/** Head straight for the player, trying the most direct moves first. */
function chooseChaseDir(game: Game, a: Actor): void {
  const old = a.dir
  const back = opposite(old)
  const [px, py] = playerTile(game)
  const gx = px - a.tx
  const gy = py - a.ty
  let first = gx > 0 ? E : gx < 0 ? W : NONE
  let second = gy > 0 ? S : gy < 0 ? N : NONE
  if (Math.abs(gy) > Math.abs(gx)) [first, second] = [second, first]
  if (first === back) first = NONE
  if (second === back) second = NONE
  if (tryWalk(game, a, first) || tryWalk(game, a, second) || tryWalk(game, a, old)) return
  const order = rnd(game) > 128 ? [N, E, S, W] : [W, S, E, N]
  for (const d of order) if (d !== back && tryWalk(game, a, d)) return
  if (tryWalk(game, a, back)) return
  a.dir = NONE
}

/** Approach the player on a zig-zag, mixing up the axis order. */
function chooseDodgeDir(game: Game, a: Actor): void {
  const back = a.firstMove ? NONE : opposite(a.dir)
  a.firstMove = false
  const [px, py] = playerTile(game)
  const gx = px - a.tx
  const gy = py - a.ty
  let h = gx > 0 ? E : W
  let v = gy > 0 ? S : N
  let h2 = opposite(h)
  let v2 = opposite(v)
  // Prefer the axis with less ground to cover, then flip a coin on it.
  if (Math.abs(gx) > Math.abs(gy)) [h, v, h2, v2] = [v, h, v2, h2]
  if (rnd(game) < 128) [h, v, h2, v2] = [v, h, v2, h2]
  for (const d of [between(h, v), h, v, h2, v2]) if (d !== NONE && d !== back && tryWalk(game, a, d)) return
  if (back !== NONE && tryWalk(game, a, back)) return
  a.dir = NONE
}

/** Advance `move` tiles along the current direction, unless the player is in the way. */
function nudge(game: Game, a: Actor, move: number): void {
  const nx = a.x + DX[a.dir] * move
  const ny = a.y + DY[a.dir] * move
  const p = game.player
  if (Math.abs(nx - p.x) < MIN_ACTOR_DIST && Math.abs(ny - p.y) < MIN_ACTOR_DIST) return
  a.x = nx
  a.y = ny
  a.dist -= move
  a.area = areaAt(game, a.x, a.y, a.area)
}

/** Arrived at a tile center: settle exactly on it. */
function settle(game: Game, a: Actor): void {
  a.x = a.tx + 0.5
  a.y = a.ty + 0.5
  a.area = areaAt(game, a.x, a.y, a.area)
}

/**
 * Slop, hallucinations, overthinkers, sub-agents and Flaky Tests: attack when
 * there is a clear line, otherwise close in. A gone Flaky Test only closes in.
 */
function thinkChase(game: Game, a: Actor): void {
  const p = game.player
  let dodge = false
  if (canAttack(a) && lineClear(game, a.x, a.y, p.x, p.y)) {
    const [px, py] = playerTile(game)
    const gap = tileGap(a.tx, a.ty, px, py)
    const chance = gap === 0 || (gap === 1 && a.dist < 0.25) ? 300 : 16 / gap
    if (rnd(game) < chance) {
      enter(a, 'attack')
      return
    }
    dodge = true
  }
  const choose = dodge ? chooseDodgeDir : chooseChaseDir
  if (a.dir === NONE) {
    choose(game, a)
    if (a.dir === NONE) return
  }
  let move = a.speed
  while (move > 0) {
    if (a.door >= 0) {
      openDoorFor(game, a.door)
      if (game.doors[a.door].state !== 'open') return
      a.door = -1
      a.dist = 1
    }
    if (move < a.dist) {
      nudge(game, a, move)
      return
    }
    settle(game, a)
    move -= a.dist
    a.dist = 0
    choose(game, a)
    if (a.dir === NONE) return
  }
}

/** Loops: always zig-zag in, and attack once within reach. */
function thinkLoop(game: Game, a: Actor): void {
  if (a.dir === NONE) {
    chooseDodgeDir(game, a)
    if (a.dir === NONE) return
  }
  const p = game.player
  let move = a.speed
  while (move > 0) {
    if (Math.abs(p.x - a.x) - move <= 1 && Math.abs(p.y - a.y) - move <= 1) {
      enter(a, 'attack')
      return
    }
    if (move < a.dist) {
      nudge(game, a, move)
      return
    }
    settle(game, a)
    move -= a.dist
    a.dist = 0
    chooseDodgeDir(game, a)
    if (a.dir === NONE) return
  }
}

/** A disguised Green PR shows itself the moment the player is near, with a clear line. */
function thinkDisguised(game: Game, a: Actor): void {
  if (!game.areaLinked[a.area]) return
  const p = game.player
  if (tileGap(a.tx, a.ty, Math.floor(p.x), Math.floor(p.y)) > REVEAL_TILES) return
  if (lineClear(game, a.x, a.y, p.x, p.y)) notice(game, a)
}

/** A standing problem watches and listens, then reacts after a short delay. */
function thinkStand(game: Game, a: Actor): void {
  if (!sensesPlayer(a)) {
    thinkDisguised(game, a)
    return
  }
  if (a.reaction > 0) {
    if (--a.reaction > 0) return
    notice(game, a)
    return
  }
  if (!game.areaLinked[a.area]) return
  if (!game.noise && !problemSees(game, a)) return
  a.reaction = PROBLEM_SPECS[a.kind].reaction(game)
}

// ---------------------------------------------------------------- Trash Mountain

/** Below half its starting value: spawns faster and throws files. */
const bossHalf = (a: Actor) => a.hp * 2 < PROBLEM_SPECS[a.kind].hp

/**
 * Put a fresh slop, already after the player, on a free floor tile next to
 * problem `a`. False if there is no room.
 */
function spawnSlop(game: Game, a: Actor): boolean {
  const lv = game.level
  const n = lv.size
  const p = game.player
  const floor = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < n && y < n && lv.walls[y * n + x] === 0 && lv.doorAt[y * n + x] < 0
  const first = rnd(game) & 7
  for (let k = 0; k < 8; k++) {
    const d = (first + k) & 7
    const x = a.tx + DX[d]
    const y = a.ty + DY[d]
    if (!floor(x, y) || claimed(game, a, x, y)) continue
    // Nor where a problem still stands while walking out of the tile.
    if (game.actors.some((o) => occupiesTile(o) && Math.floor(o.x) === x && Math.floor(o.y) === y)) continue
    // No squeezing out between two walls on a diagonal.
    if (d & 1 && (!floor(x, a.ty) || !floor(a.tx, y))) continue
    if (Math.abs(x + 0.5 - p.x) < MIN_ACTOR_DIST && Math.abs(y + 0.5 - p.y) < MIN_ACTOR_DIST) continue
    const slop: Actor = {
      kind: 'slop',
      x: x + 0.5,
      y: y + 0.5,
      facing: Math.atan2(p.y - y - 0.5, p.x - x - 0.5),
      state: 'stand',
      frame: 0,
      hp: PROBLEM_SPECS.slop.hp,
      alerted: false,
      firstMove: false,
      reaction: 0,
      step: 0,
      tics: 0,
      speed: 0,
      dir: NONE,
      tx: x,
      ty: y,
      dist: 0,
      door: -1,
      area: areaAt(game, x + 0.5, y + 0.5, a.area),
      checksPassed: false,
      pack: -1,
      parent: indexOf(game, a),
      spawnTics: 0,
      flicker: 0,
    }
    game.actors.push(slop)
    notice(game, slop)
    return true
  }
  return false
}

/** Every tic once it has noticed the player: turn to face them and keep the slop coming. */
function bossTic(game: Game, a: Actor): void {
  const p = game.player
  a.facing = Math.atan2(p.y - a.y, p.x - a.x)
  a.dir = (Math.round(a.facing / (Math.PI / 4)) + 8) & 7
  if (--a.spawnTics > 0) return
  const self = indexOf(game, a)
  let live = 0
  for (const o of game.actors) if (o.parent === self && isLive(o)) live++
  if (live < BOSS_MAX_SPAWNED) spawnSlop(game, a)
  a.spawnTics = bossHalf(a) ? BOSS_SPAWN_TICS_HALF : BOSS_SPAWN_TICS
}

/** Trash Mountain never moves; below half it throws files when it has a clear line. */
function thinkBoss(game: Game, a: Actor): void {
  if (!bossHalf(a) || !game.areaLinked[a.area]) return
  const p = game.player
  if (lineClear(game, a.x, a.y, p.x, p.y) && rnd(game) < BOSS_THROW_CHANCE) enter(a, 'attack')
}

// ---------------------------------------------------------------- attacks

function rangedAttack(game: Game, a: Actor): void {
  if (!game.areaLinked[a.area]) return
  const p = game.player
  if (!lineClear(game, a.x, a.y, p.x, p.y)) return
  const [px, py] = playerTile(game)
  const gap = tileGap(a.tx, a.ty, px, py)
  const running = p.thrust >= RUN_THRESHOLD
  const chance = (running ? 160 : 256) - gap * (playerSees(game, a) ? 16 : 8)
  const hit = rnd(game) < chance
  game.events.push({ type: 'attack', kind: a.kind, actor: indexOf(game, a), hit })
  if (hit) hurtPlayer(game, rnd(game) >> ((gap < 2 ? 2 : gap < 4 ? 3 : 4) + PROBLEM_SPECS[a.kind].rangedSoften), a)
}

/**
 * The Overthinker's hit, at the end of its wind-up: it always lands if the
 * problem still has a clear line to the player at that moment, at any range,
 * and never through a wall or a shut door.
 */
function heavyAttack(game: Game, a: Actor): void {
  const p = game.player
  const hit = game.areaLinked[a.area] === 1 && lineClear(game, a.x, a.y, p.x, p.y)
  game.events.push({ type: 'attack', kind: a.kind, actor: indexOf(game, a), hit })
  if (hit) hurtPlayer(game, OVERTHINK_HIT, a)
}

/** A thrown armful of files: falls off less with distance than slop's, and hits harder. */
function throwFiles(game: Game, a: Actor): void {
  if (!game.areaLinked[a.area]) return
  const p = game.player
  if (!lineClear(game, a.x, a.y, p.x, p.y)) return
  const [px, py] = playerTile(game)
  const gap = tileGap(a.tx, a.ty, px, py)
  const running = p.thrust >= RUN_THRESHOLD
  const chance = (running ? 176 : 256) - gap * (playerSees(game, a) ? 8 : 4)
  const hit = rnd(game) < chance
  game.events.push({ type: 'attack', kind: a.kind, actor: indexOf(game, a), hit })
  if (hit) hurtPlayer(game, BOSS_THROW_DAMAGE + (rnd(game) >> 5), a)
}

function closeAttack(game: Game, a: Actor): void {
  const p = game.player
  const near = Math.abs(p.x - a.x) - 1 <= MIN_ACTOR_DIST && Math.abs(p.y - a.y) - 1 <= MIN_ACTOR_DIST
  // In reach only with a clear line at the moment it lands (no hits through walls or shut doors).
  const reach = near && lineClear(game, a.x, a.y, p.x, p.y)
  const hit = reach && rnd(game) < 180
  game.events.push({ type: 'attack', kind: a.kind, actor: indexOf(game, a), hit })
  if (hit) hurtPlayer(game, rnd(game) >> 4, a)
}

// ---------------------------------------------------------------- tic

function updateProblem(game: Game, a: Actor): void {
  if (a.kind === 'flakytest' && isLive(a)) a.flicker = (a.flicker + 1) % FLAKY_CYCLE
  if (a.state === 'stand') {
    thinkStand(game, a)
    return
  }
  if (a.state === 'resolved') return
  if (a.kind === 'trashmountain' && a.state !== 'resolving') bossTic(game, a)
  let steps = stepsFor(a)!
  a.tics--
  while (a.tics <= 0) {
    const act = steps[a.step].act
    // A Flaky Test that has gone mid-attack is not there to land it.
    if (act && canAttack(a)) {
      if (act === 'ranged') rangedAttack(game, a)
      else if (act === 'close') closeAttack(game, a)
      else if (act === 'heavy') heavyAttack(game, a)
      else if (act === 'throw') throwFiles(game, a)
    }
    if (++a.step >= steps.length) {
      if (a.state === 'resolving') {
        enter(a, 'resolved')
        return
      }
      // Attacks and pain both go back to working the problem.
      a.state = 'walk'
      a.step = 0
      steps = PROBLEM_SPECS[a.kind].walk
    }
    a.tics += steps[a.step].tics
    a.frame = steps[a.step].frame
  }
  if (steps[a.step].think) {
    PROBLEM_SPECS[a.kind].think(game, a)
  }
}

/** Run every problem for one tic. */
export function updateProblems(game: Game): void {
  for (const a of game.actors) {
    if (game.phase !== 'playing') return
    updateProblem(game, a)
  }
}
