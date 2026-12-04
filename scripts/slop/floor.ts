/**
 * Floor knowledge shared by the bots in balance.ts and browser.ts: angles,
 * breadth-first paths over tiles, the route's goals and named rooms, and the
 * route bot's decisions (which tool, which problem, where to walk). The two
 * scripts turn decisions into input differently and keep their own ranges and
 * timings, so their results are not directly comparable.
 */
import { lineClear, playerSees } from '../../src/apps/slop/actors.ts'
import { TAU } from '../../src/apps/slop/common.ts'
import { DIRS } from '../../src/apps/slop/rules.ts'
import type { Actor, Entity, Game, KeyId, Level, Player, ToolId } from '../../src/apps/slop/rules.ts'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { LEVEL2 } from '../../src/apps/slop/level2.ts'
import { LEVEL3 } from '../../src/apps/slop/level3.ts'
import { blocksPlayer, IGNORES } from '../../src/apps/slop/presence.ts'
import { TOOL_SLOTS } from '../../src/apps/slop/tools.ts'


/** Angle wrapped to -PI..PI. */
export const wrap = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI

/** Angle from the player to a point, relative to where they face (-PI..PI, positive = to the right). */
export const bearing = (g: Game, x: number, y: number) => wrap(Math.atan2(y - g.player.y, x - g.player.x) - g.player.angle)

/**
 * Shortest tile path (tile indices, start excluded) from (fx, fy) to the
 * first tile matching `goal`, through doors the player holds keys for.
 * Null when there is none within `maxLen` steps.
 */
export function bfs(g: Game, fx: number, fy: number, goal: (x: number, y: number) => boolean, maxLen = 1e9): number[] | null {
  const lv = g.level
  const n = lv.size
  const prev = new Int32Array(n * n).fill(-2)
  const dist = new Int32Array(n * n)
  const s = Math.floor(fy) * n + Math.floor(fx)
  prev[s] = -1
  const q = [s]
  const ok = (x: number, y: number) => {
    const i = y * n + x
    if (lv.walls[i]) return false
    const d = lv.doorAt[i]
    const lock = d >= 0 ? lv.doors[d].lock : null
    return !lock || g.player.keys[lock]
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h]
    const x = i % n
    const y = (i / n) | 0
    if (i !== s && goal(x, y)) {
      const path: number[] = []
      for (let k = i; k !== s; k = prev[k]) path.push(k)
      path.reverse()
      return path.length <= maxLen ? path : null
    }
    if (dist[i] >= maxLen) continue
    for (const [dx, dy] of DIRS) {
      const j = (y + dy) * n + x + dx
      if (prev[j] === -2 && ok(x + dx, y + dy)) {
        prev[j] = i
        dist[j] = dist[i] + 1
        q.push(j)
      }
    }
  }
  return null
}

/** How far (path steps) a bot goes out of its way for an item right now: far for context when low, a little for the rest. */
export function detourFor(g: Game, e: Entity): number {
  const p = g.player
  if (e.kind === 'key' || !e.active) return 0 // keys are route goals in their own right
  switch (e.item) {
    case 'context': return p.context < 50 ? 30 : p.context <= 80 ? 4 : 0
    case 'compaction': return p.context < 50 ? 30 : p.context <= 60 ? 4 : 0
    case 'tokens': case 'tokens_drop': return p.tokens < 10 ? 12 : p.tokens < 40 ? 4 : 0
    case 'tool_evals': case 'tool_verifier': return 25
    case 'gpu': case 'floppy': case 'skill': case 'sandbox': return 4
  }
  return 0
}

/** Path to the nearest pickup worth its detour (see detourFor), or null. */
export function detourPath(g: Game): number[] | null {
  const n = g.level.size
  const items = g.entities.filter((e) => detourFor(g, e) > 0)
  if (!items.length) return null
  const tile = (e: Entity) => Math.floor(e.y) * n + Math.floor(e.x)
  const path = bfs(g, g.player.x, g.player.y, (x, y) => items.some((e) => tile(e) === y * n + x), Math.max(...items.map((e) => detourFor(g, e))))
  if (!path) return null
  const e = items.find((e) => tile(e) === path[path.length - 1])
  return e && path.length <= detourFor(g, e) ? path : null
}

/** The next route goal once detours are done: the approval key, the API key, then a tile beside the DEPLOY switch. */
export function routeGoal(g: Game): RouteGoal {
  const lv = g.level
  const keyAt = (id: KeyId) => {
    const k = g.entities.find((e) => e.kind === 'key' && e.key === id)
    if (!k) throw new Error(`no ${id} key on the floor`)
    return (x: number, y: number) => x === Math.floor(k.x) && y === Math.floor(k.y)
  }
  if (!g.player.keys.approval) return { key: 'approval', goal: keyAt('approval') }
  if (!g.player.keys.api) return { key: 'api', goal: keyAt('api') }
  return {
    key: 'exit',
    goal: (x, y) => Math.abs(x - lv.exit.x) + Math.abs(y - lv.exit.y) === 1 && !lv.walls[y * lv.size + x],
  }
}

export interface RouteGoal { key: string; goal: (x: number, y: number) => boolean }

/** Tool slot (1-4) the bot wants in hand: the best owned tool while it has tokens, else the linter. */
export const bestToolSlot = (p: Player): 1 | 2 | 3 | 4 => (p.tokens > 0 ? (p.tools.verifier ? 4 : p.tools.evals ? 3 : 2) : 1)

/**
 * Is this problem worth aiming `tool` at? Only one plainly there (one the
 * player would bump into, so not a disguised Green PR or a gone Flaky Test)
 * that the tool does something to.
 */
export const worthAiming = (a: Actor, tool: ToolId) => blocksPlayer(a) && !IGNORES[a.kind]?.includes(tool)

/**
 * The nearest live problem the bot reacts to: one in view within `range`
 * tiles, or one within `touch` tiles with a clear line (behind or beside it),
 * leaving out a disguised Green PR, a Flaky Test while it is gone, and any
 * its best tool would not affect.
 * Returns the actor and its distance, or null.
 */
export function nearestProblem(g: Game, range: number, touch: number): { actor: Actor; dist: number } | null {
  const p = g.player
  let best: Actor | null = null
  let bd = 1e9
  for (const a of g.actors) {
    if (!worthAiming(a, TOOL_SLOTS[bestToolSlot(p) - 1])) continue
    const d = Math.hypot(a.x - p.x, a.y - p.y)
    if (d > range || d >= bd) continue
    if (!(playerSees(g, a) || (d < touch && lineClear(g, p.x, p.y, a.x, a.y)))) continue
    best = a
    bd = d
  }
  return best ? { actor: best, dist: bd } : null
}

/** A bot's walking state: the path it follows, the goal that path is for and how stale it is. */
export interface Nav { path: number[] | null; goalKey: string; pathAge: number }
export const newNav = (): Nav => ({ path: null, goalKey: '', pathAge: 0 })

/**
 * One navigation step: pick the goal (the override, else a worthwhile pickup
 * unless `detours` is off, else the route's), re-plan when the goal changed or
 * the path is older than `refresh` steps, and drop the tiles already walked.
 * `atExit` is true once the bot stands beside the DEPLOY switch.
 */
export function navigate(g: Game, nav: Nav, opts: { refresh: number; detours: boolean; override?: RouteGoal | null }): { key: string; path: number[] | null; atExit: boolean } {
  const p = g.player
  const n = g.level.size
  const near = opts.detours && !opts.override ? detourPath(g) : null
  let { key, goal } = opts.override ?? routeGoal(g)
  if (near) {
    const end = near[near.length - 1]
    key = `item${end}`
    goal = (x, y) => y * n + x === end
  }
  if (key !== nav.goalKey || !nav.path || nav.pathAge++ > opts.refresh) {
    nav.path = bfs(g, p.x, p.y, goal)
    nav.goalKey = key
    nav.pathAge = 0
  }
  const here = Math.floor(p.y) * n + Math.floor(p.x)
  if (nav.path) {
    const k = nav.path.indexOf(here)
    if (k >= 0) nav.path = nav.path.slice(k + 1)
  }
  const atExit = key === 'exit' && (!nav.path || nav.path.length === 0) && goal(Math.floor(p.x), Math.floor(p.y))
  return { key, path: nav.path, atExit }
}

type Room = [string, number, number, number, number]

/** Named rooms of floor 1 (inclusive tile rectangles, first match wins). */
const ROOMS1: Room[] = [
  ['on-call desk', 3, 51, 10, 58],
  ['kitchenette', 13, 51, 19, 57],
  ['cold aisle', 3, 47, 35, 49],
  ['server hall A', 3, 30, 18, 45],
  ['server hall B', 21, 30, 34, 45],
  ['spares cage', 50, 35, 58, 42],
  ['loading bay', 36, 43, 58, 61],
  ['APPROVE? door', 28, 29, 28, 29],
  ['approvals lobby', 20, 20, 35, 28],
  ['review board', 8, 20, 19, 28],
  ['records', 13, 12, 23, 19],
  ['key vault', 24, 8, 33, 16],
  ['staging', 36, 15, 48, 26],
  ['deploy room', 40, 5, 57, 14],
]

/** Named rooms of floor 2. */
const ROOMS2: Room[] = [
  ['intake', 3, 50, 12, 59],
  ['floppy closet', 17, 50, 22, 54],
  ['assembly lines', 3, 31, 29, 48],
  ['parts store', 3, 15, 21, 29],
  ['corridor', 23, 14, 29, 29],
  ['staging', 3, 3, 29, 12],
  ['SKILL.md closet', 53, 27, 60, 32],
  ['build hall', 31, 31, 49, 48],
  ['storeroom', 51, 38, 60, 46],
  ['APPROVE? door', 40, 30, 40, 30],
  ['QA lab', 31, 15, 51, 29],
  ['API-key office', 53, 17, 60, 25],
  ['release room', 31, 3, 60, 13],
]

/** Named rooms of floor 3. */
const ROOMS3: Room[] = [
  ['on-call bridge', 3, 50, 14, 60],
  ['production hall', 3, 30, 40, 48],
  ['change board', 42, 38, 60, 48],
  ['floppy closet', 50, 50, 56, 54],
  ['APPROVE? door', 20, 29, 20, 29],
  ['canary cages', 3, 15, 29, 28],
  ['secrets vault', 31, 15, 44, 27],
  ['SKILL.md closet', 46, 21, 52, 26],
  ['incident room', 3, 3, 48, 13],
  ['release booth', 50, 3, 60, 13],
  ['rollout ramp', 54, 15, 60, 33],
]

/** By level name, so a variant of a floor (balance.ts VARIANT) keeps its rooms. */
const ROOMS = new Map<string, Room[]>([
  [LEVEL1.name, ROOMS1],
  [LEVEL2.name, ROOMS2],
  [LEVEL3.name, ROOMS3],
])

/** The named room of `level` at (x, y), or `?(x,y)`. */
export function roomOf(level: Level, x: number, y: number): string {
  const tx = Math.floor(x)
  const ty = Math.floor(y)
  for (const [name, x0, y0, x1, y1] of ROOMS.get(level.name) ?? []) if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) return name
  return `?(${tx},${ty})`
}

/** The room with the DEPLOY switch: the tile below or beside it. */
export function exitRoom(level: Level): string {
  const { x, y } = level.exit
  for (const [dx, dy] of DIRS) {
    const name = roomOf(level, x + dx + 0.5, y + dy + 0.5)
    if (!name.startsWith('?')) return name
  }
  return '?'
}
