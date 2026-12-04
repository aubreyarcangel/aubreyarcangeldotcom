import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { damageProblem, enter, lineClear, notice, PACK_RANGE, PROBLEM_SPECS } from './actors.ts'
import { blockedAt, stepTic } from './rules.ts'
import type { Game } from './rules.ts'
import { at, eventsOf, gameOf, input, openDoor, run, runUntil } from './testkit.ts'

// An open hall: the problem at (10,2) faces west down the long side, toward the start.
const hall = (c: string) => ['############E#', '#............#', `#.>.......${c}..#`, '#............#', '##############']
// The same hall with a pillar at (7,2) between the start and the problem.
const PILLAR = ['############E#', '#............#', '#.>....#..s..#', '#............#', '##############']
// Two rooms joined by a door at (6,2); the problem at (10,2) faces the door.
const rooms = (door: string, c: string) => [
  '##########E###',
  '#.....#......#',
  `#.>...${door}...${c}..#`,
  '#.....#......#',
  '##############',
]
// A problem shut in a one-tile closet at (6,1), out of reach and out of sight.
const CLOSET = ['#####E##', '#.>..#s#', '########']

const problem = (g: Game) => g.actors[0]
const unlimited = (g: Game) => {
  g.player.context = 1e9
}

describe('problem spawns', () => {
  it('stands on its spawn with the hit points of its kind, facing down the longest run', () => {
    for (const [c, kind, hp] of [
      ['s', 'slop', 25],
      ['h', 'hallucination', 50],
      ['l', 'loop', 1],
      ['n', 'subagent', 15],
      ['u', 'flakytest', 40],
    ] as const) {
      const g = gameOf(hall(c))
      const a = problem(g)
      assert.equal(a.kind, kind)
      assert.equal(a.hp, hp)
      assert.equal(a.state, 'stand')
      assert.equal(a.frame, 0)
      assert.deepEqual([a.x, a.y], [10.5, 2.5])
      assert.ok(Math.abs(a.facing - Math.PI) < 1e-9, 'faces west')
    }
  })
})

describe('sight', () => {
  it('notices the player in plain view after its reaction delay, and says so', () => {
    const g = gameOf(hall('s'))
    const t = runUntil(g, () => problem(g).state !== 'stand', 100)
    assert.ok(t > 0 && t <= 66, `reacted after ${t} tics`)
    assert.equal(problem(g).alerted, true)
    assert.deepEqual(eventsOf(g, 'alerted'), [{ type: 'alerted', kind: 'slop', actor: 0 }])
  })

  it('is blocked by walls', () => {
    const g = gameOf(PILLAR)
    run(g, 300)
    assert.equal(problem(g).state, 'stand')
    assert.equal(lineClear(g, 10.5, 2.5, 2.5, 2.5), false)
    assert.equal(lineClear(g, 10.5, 1.5, 2.5, 1.5), true)
  })

  it('is blocked by a closed door and not by an open one', () => {
    const g = gameOf(rooms('D', 's'))
    run(g, 300)
    assert.equal(problem(g).state, 'stand')
    openDoor(g, 0)
    assert.ok(runUntil(g, () => problem(g).alerted, 100) > 0)
  })

  it('only sees the side it faces, unless the player is very close', () => {
    const g = gameOf(hall('s'))
    at(g, 12.5, 2.5, 180) // behind it (it faces west)
    run(g, 300)
    assert.equal(problem(g).state, 'stand')
    at(g, 11.8, 2.5, 180) // within 1.5 tiles on both axes
    assert.ok(runUntil(g, () => problem(g).alerted, 100) > 0)
  })

  it('a hallucination reacts in 2 tics and raises no alert event', () => {
    const g = gameOf(hall('h'))
    run(g, 3)
    assert.equal(problem(g).state, 'walk')
    assert.equal(eventsOf(g, 'alerted').length, 0)
  })
})

describe('hearing', () => {
  const setUp = () => {
    const g = gameOf(rooms('D', 's'))
    const a = problem(g)
    a.dir = 0 // facing east, away from the player
    a.facing = 0
    at(g, 2.5, 2.5, 270) // aiming at the north wall: nothing to hit
    return g
  }
  const fireOnce = (g: Game) => {
    stepTic(g, input({ fire: true }))
    run(g, 30)
  }

  it('does not hear a tool through a closed door', () => {
    const g = setUp()
    fireOnce(g)
    run(g, 100)
    assert.equal(problem(g).state, 'stand')
    assert.equal(g.player.tokens, 7)
  })

  it('hears a token-using tool through an open door', () => {
    const g = setUp()
    openDoor(g, 0)
    run(g, 100)
    assert.equal(problem(g).state, 'stand', 'cannot see the player')
    fireOnce(g)
    assert.ok(runUntil(g, () => problem(g).alerted, 100) >= 0)
    assert.equal(problem(g).alerted, true)
  })

  it('does not hear a linter swing that resolves nothing', () => {
    const g = setUp()
    openDoor(g, 0)
    stepTic(g, input({ selectTool: 1 }))
    assert.equal(g.player.tool, 'linter')
    fireOnce(g)
    run(g, 100)
    assert.equal(problem(g).state, 'stand')
  })

  it('does not hear a linter hit either', () => {
    // A slop right in front of the player at (3,2); the listener at (10,2) faces east, away.
    const g = gameOf(['##########E###', '#.....#......#', '#.>s..D...s..#', '#.....#......#', '##############'])
    const [near, far] = g.actors
    near.hp = 1e9
    far.dir = 0
    far.facing = 0
    openDoor(g, 0)
    stepTic(g, input({ selectTool: 1 }))
    stepTic(g, input({ fire: true }))
    run(g, 30)
    assert.equal(eventsOf(g, 'toolHit').length, 1)
    run(g, 100)
    assert.equal(far.state, 'stand')
    assert.equal(far.alerted, false)
  })
})

describe('chasing', () => {
  it('opens a plain door to get at the player', () => {
    const g = gameOf(rooms('D', 's'))
    unlimited(g)
    notice(g, problem(g))
    const t = runUntil(g, () => problem(g).tx <= 6, 1500)
    assert.ok(t > 0, 'came through the door')
    assert.ok(eventsOf(g, 'door').some((e) => e.opening))
  })

  it('never opens a locked door', () => {
    const g = gameOf(rooms('Y', 's'))
    unlimited(g)
    notice(g, problem(g))
    run(g, 1000)
    assert.equal(g.doors[0].state, 'closed')
    assert.ok(problem(g).tx > 6)
  })

  it('loops cannot open doors at all', () => {
    const g = gameOf(rooms('D', 'l'))
    unlimited(g)
    notice(g, problem(g))
    run(g, 1000)
    assert.equal(g.doors[0].state, 'closed')
  })

  it('walks through the four walk frames with pauses (42-tic cycle) when stuck', () => {
    const g = gameOf(CLOSET)
    const a = problem(g)
    notice(g, a)
    const frames: number[] = []
    for (let i = 0; i < 42; i++) {
      frames.push(a.frame)
      run(g, 1)
    }
    assert.equal(a.state, 'walk')
    const runs = frames.reduce<[number, number][]>((acc, f) => {
      if (acc.length && acc.at(-1)![0] === f) acc.at(-1)![1]++
      else acc.push([f, 1])
      return acc
    }, [])
    assert.deepEqual(runs, [
      [0, 13],
      [1, 8],
      [2, 13],
      [3, 8],
    ])
  })

  it('never moves onto the player, and the player cannot walk into it', () => {
    const g = gameOf(hall('l'))
    unlimited(g)
    notice(g, problem(g))
    for (let i = 0; i < 600; i++) {
      stepTic(g, input())
      const a = problem(g)
      assert.ok(Math.abs(a.x - g.player.x) >= 1 - 1e-9 || Math.abs(a.y - g.player.y) >= 1 - 1e-9, `overlap at ${i}`)
    }
    const s = gameOf(hall('s'))
    s.actors[0].reaction = 1e9 // keep it standing
    run(s, 200, { forward: 1 })
    assert.ok(s.player.x <= 9.5 + 1e-9, `player at ${s.player.x}`)
    assert.equal(blockedAt(s, 10.5, 2.5), true)
  })
})

describe('problem attacks', () => {
  /** Hurt amounts and hits from one slop check at tile gap `gap`, over many seeds. */
  function checks(gap: number, seeds = 300) {
    const hurts: number[] = []
    let hits = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const g = gameOf(hall('s'), { seed })
      unlimited(g)
      at(g, 10.5 - gap, 2.5, 0)
      const a = problem(g)
      a.alerted = true
      enter(a, 'attack')
      run(g, 40)
      const ev = eventsOf(g, 'attack')
      assert.equal(ev.length, 1, 'one check after 40 tics')
      if (ev[0].hit) hits++
      for (const h of eventsOf(g, 'hurt')) hurts.push(h.amount)
    }
    return { hurts, hits }
  }

  it('slop damage falls off with distance: up to 63, then 31, then 15', () => {
    const near = checks(1)
    const mid = checks(3)
    const far = checks(8)
    assert.ok(Math.max(...near.hurts) <= 63 && Math.max(...near.hurts) > 31)
    assert.ok(Math.max(...mid.hurts) <= 31 && Math.max(...mid.hurts) > 15)
    assert.ok(Math.max(...far.hurts) <= 15)
    assert.ok(near.hits > far.hits, `${near.hits} vs ${far.hits}`)
    // Visible from 8 tiles: hit chance 256 - 8 * 16 = 128 in 256.
    assert.ok(far.hits > 110 && far.hits < 190, `${far.hits}`)
  })

  it('a loop closes in and costs up to 15 a hit', () => {
    const hurts: number[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const g = gameOf(hall('l'), { seed })
      unlimited(g)
      notice(g, problem(g))
      run(g, 500)
      assert.ok(eventsOf(g, 'attack').length > 0, `seed ${seed} attacked`)
      for (const h of eventsOf(g, 'hurt')) hurts.push(h.amount)
    }
    assert.ok(hurts.length > 20)
    assert.ok(Math.max(...hurts) <= 15)
  })

  it('a loop out of reach costs nothing', () => {
    const g = gameOf(hall('l'))
    const a = problem(g)
    a.alerted = true
    enter(a, 'attack')
    run(g, 50)
    assert.deepEqual(eventsOf(g, 'attack'), [{ type: 'attack', kind: 'loop', actor: 0, hit: false }])
    assert.equal(g.player.context, 100)
  })

  it('a loop in reach but behind a wall costs nothing', () => {
    // The loop at (2,1) and the player at (2.5,3.4) are within reach, with a wall row between.
    for (let seed = 1; seed <= 50; seed++) {
      const g = gameOf(['#####E#', '#.l...#', '#######', '#.>...#', '#######'], { seed })
      at(g, 2.5, 3.4, 0)
      const a = problem(g)
      a.alerted = true
      enter(a, 'attack')
      run(g, 30)
      assert.deepEqual(eventsOf(g, 'attack'), [{ type: 'attack', kind: 'loop', actor: 0, hit: false }], `seed ${seed}`)
      assert.equal(g.player.context, 100, `seed ${seed}`)
    }
  })
})

describe('resolving', () => {
  it('pain for 10 tics, then back to work', () => {
    const g = gameOf(CLOSET)
    const a = problem(g)
    notice(g, a)
    assert.equal(damageProblem(g, a, 5), false)
    assert.equal(a.hp, 20)
    assert.equal(a.state, 'pain')
    assert.equal(eventsOf(g, 'pain').length, 1)
    run(g, 9)
    assert.equal(a.state, 'pain')
    run(g, 1)
    assert.equal(a.state, 'walk')
  })

  it('takes double from a tool before it has noticed the player, and notices', () => {
    const g = gameOf(CLOSET)
    const a = problem(g)
    damageProblem(g, a, 5)
    assert.equal(a.hp, 15)
    assert.equal(a.alerted, true)
  })

  it('resolves into a tidy file: points, a token drop, three frames, then a non-blocking decoration', () => {
    for (const [c, kind] of [['s', 'slop'], ['h', 'hallucination'], ['l', 'loop'], ['n', 'subagent'], ['u', 'flakytest']] as const) {
      const g = gameOf(hall(c))
      const a = problem(g)
      notice(g, a)
      assert.equal(damageProblem(g, a, 100), true)
      assert.equal(g.score, PROBLEM_SPECS[kind].points)
      assert.equal(g.resolved, 1)
      assert.deepEqual(eventsOf(g, 'resolved'), [{ type: 'resolved', kind, actor: 0 }])
      assert.equal(a.state, 'resolving')
      assert.equal(blockedAt(g, 10.5, 2.5), false)
      const drop = g.entities.find((e) => e.kind === 'pickup' && e.item === 'tokens_drop')
      assert.equal(!!drop, kind !== 'loop')
      const per = kind === 'hallucination' ? 11 : kind === 'subagent' ? 10 : 15
      const frames: number[] = []
      for (let i = 0; i < per * 3; i++) {
        frames.push(a.frame)
        run(g, 1)
      }
      assert.deepEqual([frames[0], frames[per], frames[per * 2]], [0, 1, 2])
      assert.equal(a.state, 'resolved')
      run(g, 100)
      assert.equal(a.state, 'resolved')
      assert.equal(damageProblem(g, a, 100), false)
    }
    assert.deepEqual(
      [PROBLEM_SPECS.slop.points, PROBLEM_SPECS.hallucination.points, PROBLEM_SPECS.loop.points, PROBLEM_SPECS.trashmountain.points],
      [100, 400, 200, 5000],
    )
  })
})

describe('sub-agent packs', () => {
  // Three sub-agents close together, (1,1), (3,1) and (3,3), and one at (9,1) too far from them.
  const PACK = ['##########E#', '#n.n.....n.#', '#.>........#', '#..n.......#', '############']

  it('is small and quick: 15 hit points, 100 points, faster than slop', () => {
    const spec = PROBLEM_SPECS.subagent
    assert.deepEqual([spec.hp, spec.points, spec.dropsTokens], [15, 100, true])
    assert.ok(spec.chaseSpeed > PROBLEM_SPECS.slop.chaseSpeed)
  })

  it('packs the sub-agents near each other in one area, not across a wall or past PACK_RANGE', () => {
    assert.equal(PACK_RANGE, 3)
    assert.deepEqual(
      gameOf(PACK).actors.map((a) => a.pack),
      [0, 0, 2, 0],
    )
    // (3,1) is 2 tiles from (5,1) but on the other side of a wall; (5,1) and (9,1) are 4 apart.
    const g = gameOf(['#####E#####', '#.>n#n.s.n#', '#...#.....#', '###########'])
    assert.deepEqual(
      g.actors.map((a) => [a.kind, a.pack]),
      [
        ['subagent', 0],
        ['subagent', 1],
        ['slop', -1],
        ['subagent', 3],
      ],
    )
  })

  it('a pack notices together: one sees the player, all three come', () => {
    const g = gameOf(PACK)
    notice(g, g.actors[3])
    assert.deepEqual(
      g.actors.map((a) => a.alerted),
      [true, true, false, true],
    )
    assert.deepEqual(
      g.actors.map((a) => a.state),
      ['walk', 'walk', 'stand', 'walk'],
    )
  })

  it('a hit on one alerts its whole pack', () => {
    const g = gameOf(PACK)
    damageProblem(g, g.actors[1], 1)
    assert.deepEqual(
      g.actors.map((a) => a.alerted),
      [true, true, false, true],
    )
  })

  it('only the last of a pack to be resolved drops tokens', () => {
    const g = gameOf(PACK)
    const drops = () => g.entities.filter((e) => e.kind === 'pickup' && e.item === 'tokens_drop')
    for (const i of [3, 0]) {
      assert.equal(damageProblem(g, g.actors[i], 100), true)
      assert.equal(drops().length, 0, `actor ${i} still has a pack mate`)
    }
    // The lone one at (9,1) is a pack of one: it drops its own.
    damageProblem(g, g.actors[2], 100)
    assert.equal(drops().length, 1)
    damageProblem(g, g.actors[1], 100)
    assert.equal(drops().length, 2)
    assert.deepEqual([drops()[1].x, drops()[1].y], [3.5, 1.5], 'at the last one')
    assert.equal(g.score, 400)
    assert.equal(g.resolved, 4)
  })

  it('has a light ranged attack: up to 15 close, 7 at mid range, 3 far off', () => {
    const hurts = (gap: number) => {
      const out: number[] = []
      for (let seed = 1; seed <= 300; seed++) {
        const g = gameOf(hall('n'), { seed })
        unlimited(g)
        at(g, 10.5 - gap, 2.5, 0)
        const a = problem(g)
        a.alerted = true
        enter(a, 'attack')
        run(g, 30)
        assert.equal(eventsOf(g, 'attack').length, 1, 'one check 30 tics in')
        for (const h of eventsOf(g, 'hurt')) out.push(h.amount)
      }
      return out
    }
    const near = hurts(1)
    const mid = hurts(3)
    const far = hurts(8)
    assert.ok(Math.max(...near) <= 15 && Math.max(...near) > 7)
    assert.ok(Math.max(...mid) <= 7 && Math.max(...mid) > 3)
    assert.ok(Math.max(...far) <= 3)
  })
})
