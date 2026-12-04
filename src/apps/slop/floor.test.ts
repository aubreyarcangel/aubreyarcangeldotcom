import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildAreas, isLive, lineClear, packsOf } from './actors.ts'
import { TIC_RATE, wrapAngle } from './common.ts'
import { FLOORS } from './floors.ts'
import { LEVEL1 } from './level1.ts'
import { LEVEL2 } from './level2.ts'
import { LEVEL3 } from './level3.ts'
import {
  carryOver,
  CARRY_MIN_CONTEXT,
  computeTally,
  hurtPlayer,
  newGame,
  playSeconds,
  reachable,
  restartFloor,
  startLoadout,
  stepTic,
  WALK_FORWARD,
} from './rules.ts'
import type { Game, KeyId, Level, PickupKind, Point, TicInput } from './rules.ts'
import { eventsOf, gameOf, input, mapOf, run } from './testkit.ts'
import { aimTarget } from './tools.ts'

const ROOM = ['#####E#####', '#.........#', '#.>g......#', '#........s#', '###########']

describe('context window exceeded', () => {
  it('ends the floor at 0% and restartFloor puts it back with the floor-start score', () => {
    const g = gameOf(ROOM, { loadout: { ...startLoadout(), score: 1000 } })
    g.actors[0].reaction = 1e9
    run(g, 12, { forward: 1 }) // take the GPU
    assert.equal(g.score, 1100)
    g.player.tokens = 3
    hurtPlayer(g, 150, g.actors[0])
    assert.equal(g.player.context, 0)
    assert.equal(g.phase, 'exceeded')
    assert.equal(eventsOf(g, 'exceeded').length, 1)
    const tic = g.tic
    run(g, 10, { forward: 1 })
    assert.equal(g.tic, tic, 'frozen')
    assert.equal(playSeconds(g), g.finishTic / TIC_RATE)
    g.aimAssist = 0.05
    restartFloor(g)
    assert.equal(g.phase, 'playing')
    assert.equal(g.score, 1000)
    assert.equal(g.floorStart.score, 1000)
    assert.deepEqual([g.player.context, g.player.tokens, g.player.tool, g.gpus, g.tic], [100, 8, 'unittest', 0, 0])
    assert.equal(g.entities.every((e) => e.active), true)
    assert.equal(g.actors[0].state, 'stand')
    assert.equal(g.aimAssist, 0.05)
    assert.deepEqual([g.player.x, g.player.y], [2.5, 2.5])
  })
})

describe('carrying a loadout to the next floor', () => {
  const finish = (g: Game) => {
    g.finishTic = 200 * TIC_RATE
    g.tally = computeTally(g)
    g.score = g.tally.score
    g.phase = 'complete'
  }
  const played = () => {
    const g = gameOf(ROOM, { loadout: { ...startLoadout(), score: 300 } })
    Object.assign(g.player, { context: 64, tokens: 41, chosenTool: 'evals', tool: 'evals', skillTics: 500, sandboxTics: 500 })
    g.player.tools.evals = true
    g.player.keys.approval = true
    finish(g)
    return g
  }

  it('keeps the score with its bonuses, the tokens, the tools and the tool chosen', () => {
    const g = played()
    const l = carryOver(g)
    assert.deepEqual(l, { score: g.score, context: 64, tokens: 41, tools: { linter: true, unittest: true, evals: true, verifier: false }, tool: 'evals' })
    const next = gameOf(ROOM, { loadout: l })
    assert.deepEqual([next.score, next.player.context, next.player.tokens, next.player.tool, next.player.chosenTool], [g.score, 64, 41, 'evals', 'evals'])
    assert.equal(next.player.tools.evals, true)
  })
  it(`raises context to at least ${CARRY_MIN_CONTEXT}`, () => {
    const g = played()
    g.player.context = 12
    assert.equal(carryOver(g).context, CARRY_MIN_CONTEXT)
  })
  it('keys and power-ups do not carry over', () => {
    const next = gameOf(ROOM, { loadout: carryOver(played()) })
    assert.deepEqual(next.player.keys, { approval: false, api: false })
    assert.deepEqual([next.player.skillTics, next.player.sandboxTics], [0, 0])
  })
  it('with no tokens the linter is in hand and the chosen tool comes back with tokens', () => {
    const g = played()
    g.player.tokens = 0
    const next = gameOf(ROOM, { loadout: carryOver(g) })
    assert.deepEqual([next.player.tool, next.player.chosenTool], ['linter', 'evals'])
  })
  it('the carried tools are a copy', () => {
    const g = played()
    const next = gameOf(ROOM, { loadout: carryOver(g) })
    next.player.tools.verifier = true
    assert.equal(g.player.tools.verifier, false)
    assert.equal(next.floorStart.tools.verifier, false)
  })
  it('restartFloor goes back to the loadout the floor started with', () => {
    const l = carryOver(played())
    const g = gameOf(ROOM, { loadout: l })
    Object.assign(g.player, { context: 0, tokens: 2, tool: 'linter' })
    g.player.tools.verifier = true
    g.score += 500
    restartFloor(g)
    assert.deepEqual([g.score, g.player.context, g.player.tokens, g.player.tool], [l.score, l.context, l.tokens, 'evals'])
    assert.deepEqual(g.player.tools, l.tools)
  })
})

describe('par', () => {
  it('comes from the level', () => {
    const lv = { ...mapOf(ROOM), parSeconds: 210 }
    const g = newGame(lv)
    g.finishTic = 200 * TIC_RATE
    const t = computeTally(g)
    assert.deepEqual([t.parSeconds, t.timeBonus], [210, 10 * 500])
  })
})

describe('level 1 pickups', () => {
  const lv = LEVEL1
  const count = (item: PickupKind) => lv.pickups.filter((p) => p.item === item).length
  const idx = (p: Point) => Math.floor(p.y) * lv.size + Math.floor(p.x)
  const all = reachable(lv, lv.start, { approval: true, api: true })
  // The two secret rooms sit behind the push walls: shut while the walls stay put.
  const sealed = reachable(lv, lv.start, { approval: true, api: true }, { pushWalls: false })
  const inSecret = (p: Point) => !sealed[idx(p)]

  it('has the planned counts', () => {
    assert.deepEqual(
      ['tokens', 'context', 'compaction', 'skill', 'sandbox', 'gpu', 'floppy', 'tool_evals', 'tool_verifier'].map((k) =>
        count(k as PickupKind),
      ),
      [10, 6, 1, 1, 1, 5, 2, 1, 1],
    )
    const g = newGame(lv)
    assert.equal(g.gpusTotal, 5)
    assert.equal(g.secretsTotal, 2)
    assert.equal(g.problemsTotal, lv.spawns.length)
  })

  it('everything is reachable with the keys; the two secret rooms only by pushing their walls', () => {
    for (const p of lv.pickups) assert.equal(all[idx(p)], 1, `${p.item} at ${p.x},${p.y}`)
    const hidden = lv.pickups.filter(inSecret)
    assert.deepEqual(hidden.map((p) => p.item).sort(), ['gpu', 'tool_verifier'])
    // ...and the two hidden items are in different secret rooms, each next to a push wall.
    const nearSecret = (p: Point) =>
      lv.secrets.findIndex((s) => Math.abs(s.x + 0.5 - p.x) <= 3 && Math.abs(s.y + 0.5 - p.y) <= 3)
    const rooms = hidden.map(nearSecret)
    assert.ok(rooms.every((r) => r >= 0))
    assert.notEqual(rooms[0], rooms[1])
    for (const s of lv.spawns) assert.ok(!inSecret(s), 'no problems in secrets')
  })

  it('the eval suite is past the first locked door', () => {
    const evals = lv.pickups.find((p) => p.item === 'tool_evals')!
    assert.equal(reachable(lv, lv.start, {})[idx(evals)], 0)
    assert.equal(reachable(lv, lv.start, { approval: true })[idx(evals)], 1)
  })

  it('pickups never share a tile with a key, a spawn or the start', () => {
    const taken = new Set([...lv.keys, ...lv.spawns, lv.start].map(idx))
    for (const p of lv.pickups) assert.ok(!taken.has(idx(p)), `${p.item} at ${p.x},${p.y}`)
  })
})

describe('level 2 layout', () => {
  const lv = LEVEL2
  const n = lv.size
  const count = (item: PickupKind) => lv.pickups.filter((p) => p.item === item).length
  const idx = (p: Point) => Math.floor(p.y) * n + Math.floor(p.x)
  const all = reachable(lv, lv.start, { approval: true, api: true })
  const sealed = reachable(lv, lv.start, { approval: true, api: true }, { pushWalls: false })
  const inSecret = (p: Point) => !sealed[idx(p)]

  it('has the planned counts and par', () => {
    assert.deepEqual(
      ['tokens', 'context', 'compaction', 'skill', 'sandbox', 'gpu', 'floppy', 'tool_evals', 'tool_verifier'].map((k) =>
        count(k as PickupKind),
      ),
      [10, 6, 1, 1, 1, 5, 1, 1, 1],
    )
    assert.equal(lv.secrets.length, 2)
    assert.equal(lv.parSeconds, 140)
  })

  it('everything is reachable with the keys; the floppy disk and SKILL.md only by pushing walls', () => {
    for (const p of [...lv.pickups, ...lv.keys, ...lv.spawns]) assert.equal(all[idx(p)], 1, `${p.x},${p.y}`)
    assert.deepEqual(lv.pickups.filter(inSecret).map((p) => p.item).sort(), ['floppy', 'skill'])
    for (const s of lv.spawns) assert.ok(!inSecret(s), 'no problems in secrets')
  })

  it('places the new problems: two packs of three, an Overthinker, two Green PRs and Trash Mountain', () => {
    const kinds: Record<string, number> = {}
    for (const sp of lv.spawns) kinds[sp.type] = (kinds[sp.type] ?? 0) + 1
    assert.deepEqual([kinds.subagent, kinds.overthinker, kinds.greenpr, kinds.trashmountain], [6, 1, 2, 1])
    const packs = packsOf(lv, buildAreas(lv)).filter((k) => k >= 0)
    assert.deepEqual(
      [...new Set(packs)].map((k) => packs.filter((x) => x === k).length),
      [3, 3],
    )
  })

  it('Trash Mountain stands in the release room, in view from the API-key door, with open floor around it', () => {
    const boss = lv.spawns.find((sp) => sp.type === 'trashmountain')!
    const door = lv.doors.find((d) => d.lock === 'api')!
    const g = newGame(lv)
    assert.ok(lineClear(g, door.x + 0.5, door.y + 0.5, boss.x, boss.y), 'seen from the door')
    for (let y = Math.floor(boss.y) - 1; y <= Math.floor(boss.y) + 1; y++)
      for (let x = Math.floor(boss.x) - 1; x <= Math.floor(boss.x) + 1; x++) assert.equal(lv.walls[y * n + x], 0, `wall at ${x},${y}`)
  })

  it('the eval suite is early: in reach of the start with no keys', () => {
    const evals = lv.pickups.find((p) => p.item === 'tool_evals')!
    assert.equal(reachable(lv, lv.start, {})[idx(evals)], 1)
  })

  it('the Approval, then the API key, then DEPLOY, each behind the one before', () => {
    const key = (k: KeyId) => idx(lv.keys.find((e) => e.key === k)!)
    const beside = (r: Uint8Array) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => r[(lv.exit.y + dy) * n + lv.exit.x + dx])
    const none = reachable(lv, lv.start, {})
    const approval = reachable(lv, lv.start, { approval: true })
    assert.deepEqual([none[key('approval')], none[key('api')], approval[key('api')]], [1, 0, 1])
    assert.deepEqual([beside(none), beside(approval), beside(all)], [false, false, true])
  })

  it('keeps the release room clear in front of DEPLOY (room for the finale)', () => {
    for (let y = lv.exit.y + 1; y <= lv.exit.y + 5; y++)
      for (let x = lv.exit.x - 3; x <= lv.exit.x + 3; x++) {
        const at = (p: Point) => Math.floor(p.x) === x && Math.floor(p.y) === y
        assert.equal(lv.walls[y * n + x], 0, `wall at ${x},${y}`)
        assert.ok(![...lv.pickups, ...lv.keys].some(at), `item at ${x},${y}`)
      }
  })

  it('pickups never share a tile with a key, a spawn or the start', () => {
    const taken = new Set([...lv.keys, ...lv.spawns, lv.start].map(idx))
    for (const p of lv.pickups) assert.ok(!taken.has(idx(p)), `${p.item} at ${p.x},${p.y}`)
  })
})

describe('level 3 layout', () => {
  const lv = LEVEL3
  const n = lv.size
  const count = (item: PickupKind) => lv.pickups.filter((p) => p.item === item).length
  const idx = (p: Point) => Math.floor(p.y) * n + Math.floor(p.x)
  const all = reachable(lv, lv.start, { approval: true, api: true })
  const sealed = reachable(lv, lv.start, { approval: true, api: true }, { pushWalls: false })
  const inSecret = (p: Point) => !sealed[idx(p)]

  it('has the planned counts and par', () => {
    assert.deepEqual(
      ['tokens', 'context', 'compaction', 'skill', 'sandbox', 'gpu', 'floppy', 'tool_evals', 'tool_verifier'].map((k) =>
        count(k as PickupKind),
      ),
      [15, 7, 1, 1, 1, 5, 1, 1, 1],
    )
    assert.equal(lv.secrets.length, 2)
    assert.equal(lv.parSeconds, 110)
  })

  it('everything is reachable with the keys; the floppy disk and SKILL.md only by pushing walls', () => {
    for (const p of [...lv.pickups, ...lv.keys, ...lv.spawns]) assert.equal(all[idx(p)], 1, `${p.x},${p.y}`)
    assert.deepEqual(lv.pickups.filter(inSecret).map((p) => p.item).sort(), ['floppy', 'skill'])
    for (const s of lv.spawns) assert.ok(!inSecret(s), 'no problems in secrets')
  })

  it('holds every kind of problem: eight Flaky Tests, two packs of three, two Overthinkers, three Green PRs, Trash Mountain', () => {
    const kinds: Record<string, number> = {}
    for (const sp of lv.spawns) kinds[sp.type] = (kinds[sp.type] ?? 0) + 1
    assert.deepEqual(
      [kinds.slop, kinds.hallucination, kinds.loop, kinds.subagent, kinds.overthinker, kinds.greenpr, kinds.trashmountain, kinds.flakytest],
      [8, 2, 5, 6, 2, 3, 1, 8],
    )
    const packs = packsOf(lv, buildAreas(lv)).filter((k) => k >= 0)
    assert.deepEqual(
      [...new Set(packs)].map((k) => packs.filter((x) => x === k).length),
      [3, 3],
    )
  })

  it('Trash Mountain stands in the incident room, in view just inside both doors in, with open floor around it', () => {
    const boss = lv.spawns.find((sp) => sp.type === 'trashmountain')!
    const g = newGame(lv)
    for (const [x, y] of [[10, 13], [38, 13]]) assert.ok(lineClear(g, x + 0.5, y + 0.5, boss.x, boss.y), `seen from ${x},${y}`)
    for (let y = Math.floor(boss.y) - 1; y <= Math.floor(boss.y) + 1; y++)
      for (let x = Math.floor(boss.x) - 1; x <= Math.floor(boss.x) + 1; x++) assert.equal(lv.walls[y * n + x], 0, `wall at ${x},${y}`)
  })

  it('the eval suite is early: in reach of the start with no keys', () => {
    const evals = lv.pickups.find((p) => p.item === 'tool_evals')!
    assert.equal(reachable(lv, lv.start, {})[idx(evals)], 1)
  })

  it('the Approval, then the API key, then DEPLOY, each behind the one before', () => {
    const key = (k: KeyId) => idx(lv.keys.find((e) => e.key === k)!)
    const beside = (r: Uint8Array) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => r[(lv.exit.y + dy) * n + lv.exit.x + dx])
    const none = reachable(lv, lv.start, {})
    const approval = reachable(lv, lv.start, { approval: true })
    assert.deepEqual([none[key('approval')], none[key('api')], approval[key('api')]], [1, 0, 1])
    assert.deepEqual([beside(none), beside(approval), beside(all)], [false, false, true])
  })

  it('pickups never share a tile with a key, a spawn or the start', () => {
    const taken = new Set([...lv.keys, ...lv.spawns, lv.start].map(idx))
    for (const p of lv.pickups) assert.ok(!taken.has(idx(p)), `${p.item} at ${p.x},${p.y}`)
  })
})

describe('the floor list', () => {
  it('runs Floor 1, Floor 2, then Floor 3, each with its own model line', () => {
    assert.deepEqual(FLOORS.map((f) => f.level), [LEVEL1, LEVEL2, LEVEL3])
    assert.equal(new Set(FLOORS.map((f) => f.model)).size, FLOORS.length)
    for (const f of FLOORS) assert.ok(f.model.length <= 28)
  })
})

describe('determinism', () => {
  const script = (i: number): Partial<TicInput> => ({
    forward: i % 200 < 120 ? 1 : -0.5,
    turn: i % 90 < 20 ? 1 : i % 90 > 80 ? -1 : 0,
    run: i % 300 > 150,
    fire: i % 50 < 30,
    use: i % 40 === 0,
    selectTool: i === 400 ? 1 : i === 800 ? 2 : 0,
  })
  const play = (seed: number) => {
    const g = newGame(LEVEL1, { seed })
    for (let i = 0; i < 1500; i++) stepTic(g, input(script(i)))
    return g
  }

  it('same seed and same inputs give the same state', () => {
    const a = play(42)
    const b = play(42)
    assert.deepEqual(a, b)
    assert.ok(a.events.some((e) => e.type === 'toolUsed'), 'the script did use tools')
  })

  it('a different seed plays out differently', () => {
    // A hall with problems in plain view, so chance decides their reactions,
    // their attacks and the tool rolls. The scripted floor run above meets none.
    const duel = (seed: number) => {
      const g = gameOf(['############E#', '#.......h....#', '#.>.......s..#', '#.........l..#', '##############'], { seed })
      g.player.context = 1e9
      for (let i = 0; i < 600; i++) stepTic(g, input({ fire: i % 30 < 15, turn: i % 120 < 10 ? 0.3 : 0 }))
      // What happened in play, leaving out the generator state itself.
      return {
        player: { context: g.player.context, tokens: g.player.tokens, angle: g.player.angle },
        actors: g.actors.map((a) => ({ x: a.x, y: a.y, hp: a.hp, state: a.state })),
        events: g.events,
      }
    }
    const a = duel(42)
    assert.deepEqual(a, duel(42))
    assert.notDeepEqual(a, duel(43))
  })
})

// ---------------------------------------------------------------- a bot that plays the floor

const DIRS4 = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const

/** Shortest 4-way tile path from `from` to any tile satisfying `goal`. */
function path(lv: Level, from: Point, goal: (x: number, y: number) => boolean, keys: Record<KeyId, boolean>): Point[] {
  const n = lv.size
  const prev = new Int32Array(n * n).fill(-2)
  const s = Math.floor(from.y) * n + Math.floor(from.x)
  prev[s] = -1
  const queue = [s]
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]
    const x = i % n
    const y = (i / n) | 0
    if (goal(x, y)) {
      const out: Point[] = []
      for (let j = i; j !== s; j = prev[j]) out.push({ x: j % n, y: (j / n) | 0 })
      return out.reverse()
    }
    for (const [dx, dy] of DIRS4) {
      const j = (y + dy) * n + x + dx
      if (prev[j] !== -2 || lv.walls[j]) continue
      const d = lv.doorAt[j]
      if (d >= 0 && lv.doors[d].lock && !keys[lv.doors[d].lock!]) continue
      prev[j] = i
      queue.push(j)
    }
  }
  throw new Error('no path')
}

/** The closest problem still in play, if any is within a few tiles. */
function nearestProblem(g: Game) {
  let best = null
  let bestD = 3
  for (const a of g.actors) {
    const d = Math.hypot(a.x - g.player.x, a.y - g.player.y)
    if (isLive(a) && d < bestD) [best, bestD] = [a, d]
  }
  return best
}

/**
 * Walk the floor: Approval, API key, then DEPLOY, opening doors on the way.
 * With `fight`, it also runs a tool at anything in its sights (and is kept
 * topped up, so this checks the route and the problems' blocking, not skill).
 */
function playFloor(g: Game, fight: boolean): boolean {
  const p = g.player
  let fireDown = false
  let tics = 0
  const step = (patch: Partial<TicInput>) => {
    if (fight) {
      p.context = 100
      p.tokens = 99
      const t = aimTarget(g)
      fireDown = !!t && t.ahead < 8 && !fireDown
    }
    stepTic(g, input({ ...patch, fire: fireDown }))
    if (++tics > 40000) throw new Error('bot timed out')
  }
  const face = (angle: number) => wrapAngle(angle - p.angle)
  const goTo = (t: Point) => {
    const tx = t.x + 0.5
    const ty = t.y + 0.5
    let stuck = 0
    while (Math.hypot(tx - p.x, ty - p.y) > 1e-6) {
      const d = Math.hypot(tx - p.x, ty - p.y)
      const before = [p.x, p.y]
      const blocker = fight && stuck > 20 ? nearestProblem(g) : null
      if (blocker) step({ turnDelta: face(Math.atan2(blocker.y - p.y, blocker.x - p.x)) })
      else step({ turnDelta: face(Math.atan2(ty - p.y, tx - p.x)), forward: Math.min(1, d / WALK_FORWARD) })
      if (before[0] === p.x && before[1] === p.y) {
        if (++stuck > 3000)
          throw new Error(
            `stuck at ${p.x},${p.y} heading ${t.x},${t.y}: ` +
              JSON.stringify(g.actors.filter((a) => Math.hypot(a.x - p.x, a.y - p.y) < 3).map((a) => [a.kind, a.state, a.x, a.y, a.tx, a.ty, a.dir])),
          )
      } else stuck = 0
      if (g.phase !== 'playing') return
    }
  }
  const walk = (goal: (x: number, y: number) => boolean) => {
    for (const t of path(g.level, p, goal, p.keys)) {
      const d = g.level.doorAt[t.y * g.level.size + t.x]
      const state = () => g.doors[d].state
      if (d >= 0 && state() !== 'open') {
        step({ turnDelta: face(Math.atan2(t.y + 0.5 - p.y, t.x + 0.5 - p.x)) })
        // Use it whenever it is shut or shutting; wait while it opens.
        while (state() !== 'open') step({ use: state() === 'closed' || state() === 'closing' })
      }
      goTo(t)
    }
  }
  const lv = g.level
  const at = (pt: Point) => (x: number, y: number) => x === Math.floor(pt.x) && y === Math.floor(pt.y)
  walk(at(lv.keys.find((k) => k.key === 'approval')!))
  walk(at(lv.keys.find((k) => k.key === 'api')!))
  walk((x, y) => Math.abs(x - lv.exit.x) + Math.abs(y - lv.exit.y) === 1)
  step({ turnDelta: face(Math.atan2(lv.exit.y + 0.5 - p.y, lv.exit.x + 0.5 - p.x)), use: true })
  return g.phase === 'complete'
}

describe('level 1 can be completed', () => {
  it('on foot, with the problems set aside', () => {
    const g = newGame(LEVEL1)
    g.actors = []
    assert.equal(playFloor(g, false), true)
    assert.deepEqual(g.player.keys, { approval: true, api: true })
    assert.ok(g.tally && g.tally.seconds > 0)
  })

  it('with every problem in place, resolving whatever gets in the way', () => {
    const g = newGame(LEVEL1, { seed: 7 })
    assert.equal(playFloor(g, true), true)
    assert.ok(g.resolved > 0, `resolved ${g.resolved}`)
    assert.equal(g.tally?.resolved, g.resolved)
  })
})
