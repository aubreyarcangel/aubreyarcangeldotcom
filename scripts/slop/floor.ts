/**
 * Floor 1 knowledge shared by the bots in balance.ts and browser.ts: angles,
 * breadth-first paths over tiles, the route's goals and named rooms.
 */
import { DIRS } from '../../src/apps/slop/rules.ts'
import type { Entity, Game, KeyId } from '../../src/apps/slop/rules.ts'

export const DEG = Math.PI / 180
const TAU = Math.PI * 2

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
export function routeGoal(g: Game): { key: string; goal: (x: number, y: number) => boolean } {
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

/** Named rooms of floor 1 (inclusive tile rectangles, first match wins). */
const ROOMS: [string, number, number, number, number][] = [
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

export function roomOf(x: number, y: number): string {
  const tx = Math.floor(x)
  const ty = Math.floor(y)
  for (const [name, x0, y0, x1, y1] of ROOMS) if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) return name
  return `?(${tx},${ty})`
}
