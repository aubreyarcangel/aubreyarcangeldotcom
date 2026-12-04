import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { FLAKY_THERE } from '../../src/apps/slop/presence.ts'
import { newGame } from '../../src/apps/slop/rules.ts'
import type { Game } from '../../src/apps/slop/rules.ts'
import { gameOf } from '../../src/apps/slop/testkit.ts'
import { FLOORS } from '../../src/apps/slop/floors.ts'
import { bestToolSlot, bfs, detourPath, exitRoom, navigate, nearestProblem, newNav, roomOf, routeGoal } from './floor.ts'

/** A corridor west to east, a locked Approval door at x 6, a key behind the start. */
const CORRIDOR = [
  '#########E#',
  '#a.>..Y...#',
  '###########',
]

const xy = (g: Game, i: number) => [i % g.level.size, (i / g.level.size) | 0]

/** True when every step of a path moves one tile north, south, east or west onto an open tile. */
function walkable(g: Game, fx: number, fy: number, path: number[]): boolean {
  let [px, py] = [Math.floor(fx), Math.floor(fy)]
  for (const i of path) {
    const [x, y] = xy(g, i)
    if (Math.abs(x - px) + Math.abs(y - py) !== 1 || g.level.walls[i]) return false
    ;[px, py] = [x, y]
  }
  return true
}

describe('bfs', () => {
  it('finds the shortest path, start excluded, along open tiles', () => {
    const g = gameOf(CORRIDOR)
    const path = bfs(g, 3.5, 1.5, (x, y) => x === 5 && y === 1)
    assert.ok(path)
    assert.deepEqual(path.map((i) => xy(g, i)), [[4, 1], [5, 1]])
  })

  it('stops at a locked door until the player holds its key', () => {
    const g = gameOf(CORRIDOR)
    const beyond = (x: number, y: number) => x === 8 && y === 1
    assert.equal(bfs(g, 3.5, 1.5, beyond), null)
    g.player.keys.approval = true
    const path = bfs(g, 3.5, 1.5, beyond)
    assert.ok(path && walkable(g, 3.5, 1.5, path))
    assert.equal(path.length, 5)
  })

  it('returns null when the goal is farther than maxLen', () => {
    const g = gameOf(CORRIDOR)
    assert.equal(bfs(g, 3.5, 1.5, (x, y) => x === 1 && y === 1, 1), null)
    assert.equal(bfs(g, 3.5, 1.5, (x, y) => x === 1 && y === 1, 2)?.length, 2)
  })

  it('reaches both keys and the DEPLOY switch on floor 1 from the start', () => {
    const g = newGame(LEVEL1, { seed: 1 })
    const { x, y } = g.player
    for (let step = 0; step < 3; step++) {
      const { key, goal } = routeGoal(g)
      const path = bfs(g, x, y, goal)
      assert.ok(path && walkable(g, x, y, path), `no path to ${key}`)
      if (key === 'approval') g.player.keys.approval = true
      if (key === 'api') g.player.keys.api = true
    }
  })
})

describe('routeGoal', () => {
  it('goes for the Approval key, then the API key, then a tile beside DEPLOY', () => {
    const g = newGame(LEVEL1, { seed: 1 })
    const key = (id: string) => g.entities.find((e) => e.kind === 'key' && e.key === id)!
    const approval = key('approval')
    let r = routeGoal(g)
    assert.equal(r.key, 'approval')
    assert.ok(r.goal(Math.floor(approval.x), Math.floor(approval.y)))
    g.player.keys.approval = true
    const api = key('api')
    r = routeGoal(g)
    assert.equal(r.key, 'api')
    assert.ok(r.goal(Math.floor(api.x), Math.floor(api.y)))
    g.player.keys.api = true
    r = routeGoal(g)
    assert.equal(r.key, 'exit')
    const { x, y } = g.level.exit
    assert.ok([[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => r.goal(a, b)), 'a tile beside the switch')
    assert.equal(r.goal(x, y), false, 'not the switch tile itself')
  })
})

describe('detourPath', () => {
  /** A room with a context pickup 3 tiles east of the start. */
  const ROOM = [
    '####E####',
    '#.>..c..#',
    '#########',
  ]

  it('detours for context when it is low', () => {
    const g = gameOf(ROOM)
    g.player.context = 30
    const path = detourPath(g)
    assert.ok(path)
    assert.deepEqual(xy(g, path[path.length - 1]), [5, 1])
  })

  it('ignores context at full context and taken pickups', () => {
    const g = gameOf(ROOM)
    assert.equal(detourPath(g), null)
    g.player.context = 30
    for (const e of g.entities) e.active = false
    assert.equal(detourPath(g), null)
  })

  it('ignores a pickup farther than its detour is worth', () => {
    const g = gameOf(['#####E########', '#.>.........c#', '##############'])
    g.player.context = 70 // worth 4 steps; the pickup is 10 away
    assert.equal(detourPath(g), null)
    g.player.context = 30 // worth 30
    assert.ok(detourPath(g))
  })
})

describe('bestToolSlot', () => {
  it('takes the best owned tool while there are tokens, else the linter', () => {
    const g = gameOf(CORRIDOR)
    const p = g.player
    p.tokens = 20
    assert.equal(bestToolSlot(p), 2)
    p.tools.evals = true
    assert.equal(bestToolSlot(p), 3)
    p.tools.verifier = true
    assert.equal(bestToolSlot(p), 4)
    p.tokens = 0
    assert.equal(bestToolSlot(p), 1)
  })
})

describe('nearestProblem', () => {
  it('skips a Flaky Test while it is gone', () => {
    const g = gameOf(['#########E#', '#.>...u...#', '###########'])
    const a = g.actors[0]
    a.flicker = 0
    assert.equal(nearestProblem(g, 12, 1.8)?.actor, a)
    a.flicker = FLAKY_THERE
    assert.equal(nearestProblem(g, 12, 1.8), null)
  })
})

describe('navigate', () => {
  it('walks the route goal, dropping tiles already passed', () => {
    const g = newGame(LEVEL1, { seed: 1 })
    const nav = newNav()
    const first = navigate(g, nav, { refresh: 10, detours: false })
    assert.equal(first.key, 'approval')
    assert.ok(first.path && first.path.length > 1)
    assert.equal(first.atExit, false)
    const [next] = first.path
    g.player.x = (next % g.level.size) + 0.5
    g.player.y = Math.floor(next / g.level.size) + 0.5
    const second = navigate(g, nav, { refresh: 10, detours: false })
    assert.equal(second.path?.length, first.path.length - 1)
  })

  it('prefers an override goal, and a pickup only when detours are on', () => {
    const g = gameOf(['####E####', '#.>..c..#', '#########'])
    g.player.context = 30
    g.player.keys.approval = true // the route is just the exit on this map
    g.player.keys.api = true
    const far = { key: 'far', goal: (x: number, y: number) => x === 7 && y === 1 }
    assert.equal(navigate(g, newNav(), { refresh: 10, detours: true, override: far }).key, 'far')
    assert.equal(navigate(g, newNav(), { refresh: 10, detours: true }).key, `item${1 * g.level.size + 5}`)
    assert.equal(navigate(g, newNav(), { refresh: 10, detours: false }).key, 'exit')
  })

  it('reports atExit beside the DEPLOY switch with the keys in hand', () => {
    const g = newGame(LEVEL1, { seed: 1 })
    g.player.keys.approval = true
    g.player.keys.api = true
    const nav = newNav()
    const { path } = navigate(g, nav, { refresh: 10, detours: false })
    assert.ok(path && path.length)
    const last = path[path.length - 1]
    g.player.x = (last % g.level.size) + 0.5
    g.player.y = Math.floor(last / g.level.size) + 0.5
    const r = navigate(g, nav, { refresh: 10, detours: false })
    assert.equal(r.key, 'exit')
    assert.equal(r.atExit, true)
  })
})

describe('rooms', () => {
  // Bot logs name rooms by floor.ts ROOMS; a floor without an entry prints ?(x,y) everywhere.
  for (const { level } of FLOORS) {
    it(`${level.name}: the start, DEPLOY and every problem are in a named room`, () => {
      const g = newGame(level)
      const unnamed = [g.player, ...g.actors].map((a) => roomOf(level, a.x, a.y)).filter((r) => r.startsWith('?'))
      assert.deepEqual(unnamed, [], 'add the rooms to ROOMS in scripts/slop/floor.ts')
      assert.ok(!exitRoom(level).startsWith('?'), 'no named room beside DEPLOY')
    })
  }
})
