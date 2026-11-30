import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEG } from './common.ts'
import { LEVEL1 } from './level1.ts'
import {
  DOOR_HOLD_TICS,
  DOOR_STEPS,
  MAX_CATCHUP_TICS,
  PLAYER_RADIUS,
  RUN_BACK,
  RUN_FORWARD,
  RUN_TURN_DEG,
  WALK_BACK,
  WALK_FORWARD,
  WALK_TURN_DEG,
  blockedAt,
  facingDir,
  idleInput,
  newGame,
  parseLevel,
  reachable,
  stepTic,
  takeTics,
  targetTile,
} from './rules.ts'
import type { Game, KeyId, Point, TicInput } from './rules.ts'

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`)

/** A test map: `rows` drawn from the top-left, the rest solid. */
function mapOf(rows: string[]) {
  const all = Array.from({ length: 64 }, (_, y) => (rows[y] ?? '').padEnd(64, ' '))
  return parseLevel('test', all)
}

const input = (patch: Partial<TicInput> = {}): TicInput => ({ ...idleInput(), ...patch })
const run = (g: Game, tics: number, patch: Partial<TicInput> = {}) => {
  for (let i = 0; i < tics; i++) stepTic(g, input(patch))
}
const at = (g: Game, x: number, y: number, angleDeg = 0) => {
  g.player.x = x
  g.player.y = y
  g.player.angle = angleDeg * DEG
}

// Two rooms joined by a vertical door at (6,2), an Approval-locked horizontal
// door at (2,4) to a room below holding the Approval, and DEPLOY at (8,4).
const ROOM = [
  '########### ',
  '#.....#...# ',
  '#.>...D...# ',
  '#.....#...# ',
  '##Y#####E## ',
  '#....a....# ',
  '########### ',
]

describe('level 1', () => {
  const lv = LEVEL1
  const idx = (p: Point) => Math.floor(p.y) * lv.size + Math.floor(p.x)
  const key = (k: KeyId) => lv.keys.find((x) => x.key === k)!
  const exitApproach = () =>
    [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ].map(([dx, dy]) => (lv.exit.y + dy) * lv.size + lv.exit.x + dx)

  it('parses with one of each key, two locked doors, two secrets and ~20 spawns', () => {
    assert.equal(lv.keys.length, 2)
    assert.equal(lv.doors.filter((d) => d.lock === 'approval').length, 1)
    assert.equal(lv.doors.filter((d) => d.lock === 'api').length, 1)
    assert.equal(lv.secrets.length, 2)
    assert.ok(lv.spawns.length >= 18 && lv.spawns.length <= 26, `${lv.spawns.length} spawns`)
    for (const t of ['slop', 'hallucination', 'loop']) assert.ok(lv.spawns.some((s) => s.type === t))
  })

  it('without keys: the Approval is reachable, the API key is not', () => {
    const r = reachable(lv, lv.start, {})
    assert.equal(r[idx(key('approval'))], 1)
    assert.equal(r[idx(key('api'))], 0)
    assert.ok(!exitApproach().some((i) => r[i]))
  })

  it('with the Approval: the API key is reachable, the exit is not', () => {
    const r = reachable(lv, lv.start, { approval: true })
    assert.equal(r[idx(key('api'))], 1)
    assert.ok(!exitApproach().some((i) => r[i]))
  })

  it('with both keys: a tile next to the DEPLOY switch is reachable', () => {
    const r = reachable(lv, lv.start, { approval: true, api: true })
    assert.ok(exitApproach().some((i) => r[i]))
  })

  it('puts a standing problem on every spawn (they block); secrets are still walls', () => {
    const g = newGame(lv)
    assert.equal(g.actors.length, lv.spawns.length)
    for (const s of lv.spawns) assert.equal(blockedAt(g, s.x, s.y), true, `spawn at ${s.x},${s.y}`)
    for (const a of g.actors) assert.equal(a.state, 'stand')
    for (const s of lv.secrets) assert.ok(lv.walls[s.y * lv.size + s.x] > 0)
  })
})

describe('movement', () => {
  it('walks, runs and backs up at the per-tic speeds', () => {
    const g = newGame(mapOf(ROOM))
    const cases: [Partial<TicInput>, number][] = [
      [{ forward: 1 }, WALK_FORWARD],
      [{ forward: 1, run: true }, RUN_FORWARD],
      [{ forward: -1 }, -WALK_BACK],
      [{ forward: -1, run: true }, -RUN_BACK],
    ]
    for (const [patch, expected] of cases) {
      at(g, 3, 2.5)
      run(g, 1, patch)
      close(g.player.x - 3, expected)
      close(g.player.y, 2.5)
    }
    close(WALK_FORWARD, 0.080108642578125)
    close(RUN_FORWARD, 0.16021728515625)
    close(WALK_BACK, 0.05340576171875)
    close(RUN_BACK, 0.1068115234375)
  })

  it('strafes at the forward speed, to the right of facing', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 3, 2.5, 0) // facing east: right is south
    run(g, 1, { strafe: 1 })
    close(g.player.y - 2.5, WALK_FORWARD)
    close(g.player.x, 3)
  })

  it('turns 1.75 degrees per tic walking and 3.5 running', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 3, 2.5, 10)
    run(g, 1, { turn: 1 })
    close(g.player.angle, (10 + WALK_TURN_DEG) * DEG)
    run(g, 1, { turn: -1, run: true })
    close(g.player.angle, (10 + WALK_TURN_DEG - RUN_TURN_DEG) * DEG)
    assert.equal(WALK_TURN_DEG, 1.75)
    assert.equal(RUN_TURN_DEG, 3.5)
  })

  it('stops at walls one radius short', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 2, 2.5, 180)
    run(g, 40, { forward: 1 })
    assert.ok(g.player.x >= 1 + PLAYER_RADIUS - 1e-9)
    assert.ok(g.player.x < 1 + PLAYER_RADIUS + WALK_FORWARD)
  })

  it('slides along a wall when moving into it at an angle', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 3, 1 + PLAYER_RADIUS + 0.001, -45) // hugging the north wall, heading north-east
    const y0 = g.player.y
    run(g, 5, { forward: 1 })
    assert.ok(g.player.x > 3.2, 'moved east along the wall')
    close(g.player.y, y0)
  })

  it('cannot pass a closed door', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 4.5, 2.5, 0)
    run(g, 60, { forward: 1 })
    assert.ok(g.player.x < 6 - PLAYER_RADIUS + 1e-9, `x=${g.player.x}`)
  })
})

describe('doors', () => {
  const door = (g: Game) => g.doors[g.level.doorAt[2 * 64 + 6]]

  it('opens over 64 tics, holds 300, then closes over 64', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 5.5, 2.5, 0)
    stepTic(g, input({ use: true }))
    run(g, DOOR_STEPS - 2)
    assert.equal(door(g).state, 'opening')
    assert.equal(blockedAt(g, 6.5, 2.5), true, 'partly open still blocks')
    run(g, 1)
    assert.equal(door(g).state, 'open')
    assert.equal(blockedAt(g, 6.5, 2.5), false)
    at(g, 3.5, 2.5)
    run(g, DOOR_HOLD_TICS - 1)
    assert.equal(door(g).state, 'open')
    run(g, 1)
    assert.equal(door(g).state, 'closing')
    run(g, DOOR_STEPS - 1)
    assert.equal(door(g).state, 'closing')
    run(g, 1)
    assert.equal(door(g).state, 'closed')
  })

  it('stays open while someone stands in the doorway', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 5.5, 2.5, 0)
    stepTic(g, input({ use: true }))
    run(g, DOOR_STEPS)
    at(g, 6.5, 2.5)
    run(g, DOOR_HOLD_TICS + 50)
    assert.equal(door(g).state, 'open')
    at(g, 3.5, 2.5)
    run(g, 1)
    assert.equal(door(g).state, 'closing')
  })

  it('walks through once open', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 5.5, 2.5, 0)
    stepTic(g, input({ use: true }))
    run(g, DOOR_STEPS)
    run(g, 40, { forward: 1 })
    assert.ok(g.player.x > 7.5)
  })

  it('refuses a locked door without its key, opens it with the key', () => {
    const g = newGame(mapOf(ROOM))
    const locked = g.doors[g.level.doorAt[4 * 64 + 2]]
    at(g, 2.5, 3.5, 90)
    stepTic(g, input({ use: true }))
    assert.equal(locked.state, 'closed')
    assert.equal(g.message, 'NEEDS APPROVAL')
    assert.deepEqual(g.events.at(-1), { type: 'locked', door: g.level.doorAt[4 * 64 + 2], key: 'approval' })
    g.player.keys.approval = true
    stepTic(g, input({ use: true }))
    assert.equal(locked.state, 'opening')
    assert.equal(g.message, 'LOOKS GOOD TO ME')
  })

  it('says LOOKS GOOD TO ME or APPROVED when a door opens with its key, and nothing for a plain door', () => {
    for (const [c, key, said] of [
      ['Y', 'approval', 'LOOKS GOOD TO ME'],
      ['I', 'api', 'APPROVED'],
    ] as const) {
      const g = newGame(mapOf(['#######E#', `#.>.${c}...#`, '#########']))
      at(g, 3.5, 1.5, 0)
      g.player.keys[key] = true
      stepTic(g, input({ use: true }))
      assert.equal(g.doors[0].state, 'opening')
      assert.equal(g.message, said, c)
    }
    const g = newGame(mapOf(ROOM))
    at(g, 5.5, 2.5, 0)
    stepTic(g, input({ use: true }))
    assert.equal(door(g).state, 'opening')
    assert.equal(g.message, '')
  })

  it('a used open door closes; a used closing door reopens', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 5.5, 2.5, 0)
    stepTic(g, input({ use: true }))
    run(g, DOOR_STEPS)
    stepTic(g, input({ use: true }))
    assert.equal(door(g).state, 'closing')
    run(g, 10)
    stepTic(g, input({ use: true }))
    assert.equal(door(g).state, 'opening')
  })
})

describe('keys, use and exit', () => {
  it('picks up a key by walking onto its tile', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 4.5, 5.5, 0)
    run(g, 1)
    assert.equal(g.player.keys.approval, false)
    run(g, 12, { forward: 1 })
    assert.equal(g.player.keys.approval, true)
    assert.equal(g.entities[0].active, false)
    assert.equal(g.message, 'APPROVAL OBTAINED')
    assert.deepEqual(g.events.at(-1), { type: 'key', key: 'approval' })
  })

  it('quantizes facing to the nearest cardinal direction', () => {
    assert.equal(facingDir(0), 0)
    assert.equal(facingDir(44 * DEG), 0)
    assert.equal(facingDir(46 * DEG), 1)
    assert.equal(facingDir(180 * DEG), 2)
    assert.equal(facingDir(-80 * DEG), 3)
    assert.equal(facingDir(316 * DEG), 0)
    const p = { x: 3.9, y: 2.1, angle: 100 * DEG, keys: { approval: false, api: false } }
    assert.deepEqual(targetTile(p), { x: 3, y: 3 })
    p.angle = 200 * DEG
    assert.deepEqual(targetTile(p), { x: 2, y: 2 })
  })

  it('flipping DEPLOY completes the floor and freezes the clock', () => {
    const g = newGame(mapOf(ROOM))
    at(g, 8.5, 3.5, 90)
    run(g, 10)
    stepTic(g, input({ use: true }))
    assert.equal(g.phase, 'complete')
    assert.equal(g.finishTic, 10)
    run(g, 5, { forward: 1 })
    assert.equal(g.tic, 11)
  })
})

describe('clock', () => {
  it('steps whole 70 Hz tics and carries the remainder', () => {
    const c = { acc: 0 }
    assert.equal(takeTics(c, 1000), 10) // capped
    assert.equal(takeTics(c, 1000 / 70 / 2), 0)
    assert.equal(takeTics(c, 1000 / 70 / 2), 1)
    let total = 0
    for (let i = 0; i < 60; i++) total += takeTics(c, 1000 / 60)
    assert.ok(total === 70 || total === 69, `${total}`)
    assert.equal(MAX_CATCHUP_TICS, 10)
  })
})
