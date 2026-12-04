import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  BOSS_MAX_SPAWNED,
  BOSS_SPAWN_TICS,
  BOSS_SPAWN_TICS_HALF,
  damageProblem,
  notice,
  PROBLEM_SPECS,
} from './actors.ts'
import { MSG } from './common.ts'
import { createPartner, PARTNER_LINES } from './partner.ts'
import { isLive } from './presence.ts'
import { computeTally, pressUse } from './rules.ts'
import type { Actor, Game } from './rules.ts'
import { cuesFor } from './sound.ts'
import { getSprites, TRASH_SCALE } from './sprites.ts'
import { at, eventsOf, gameOf, run } from './testkit.ts'
import { AIM_HALF_ANGLE, aimTarget } from './tools.ts'
import { buildExtras, createViewUi, restingFaces } from './view.ts'

// A hall with Trash Mountain at (8,3), a slop at (2,1) and DEPLOY at (13,0); the player starts at (2,5).
const HALL = [
  '#############E##',
  '#.s............#',
  '#..............#',
  '#.......x......#',
  '#..............#',
  '#.>............#',
  '################',
]
// The same pile walled in on three sides and below: only its north tile is free.
const NOOK = [
  '#############E##',
  '#.......s......#',
  '#..............#',
  '#......#x#.....#',
  '#......###.....#',
  '#.>............#',
  '################',
]
// The pile in a room of its own behind a shut door at (5,3).
const SHUT = [
  '#############E##',
  '#....#.........#',
  '#....#.........#',
  '#.>..D..x......#',
  '#....#.........#',
  '#....#.........#',
  '################',
]

const boss = (g: Game) => g.actors.find((a) => a.kind === 'trashmountain')!
const spawned = (g: Game) => g.actors.filter((a) => a.parent >= 0)
const liveSpawned = (g: Game) => spawned(g).filter(isLive)
/** Plenty of context, so nothing ends the floor while the test watches. */
const sturdy = (g: Game) => {
  g.player.context = 1e9
}
/** The pile noticed the player and has `left` tics to its next slop. */
function awake(g: Game, left = BOSS_SPAWN_TICS): Actor {
  const b = boss(g)
  notice(g, b)
  b.spawnTics = left
  g.events.length = 0
  return b
}
const tidy = (a: Actor) => !isLive(a)

describe('Trash Mountain on the map', () => {
  it("is the map's 'x', with 600 hit points, worth 5000, and counts as one problem", () => {
    const g = gameOf(HALL)
    const b = boss(g)
    assert.equal(b.hp, 600)
    assert.deepEqual([b.x, b.y], [8.5, 3.5])
    assert.equal(b.parent, -1)
    assert.equal(PROBLEM_SPECS.trashmountain.points, 5000)
    assert.equal(g.problemsTotal, 2)
  })
})

describe('Trash Mountain at work', () => {
  it('is hit anywhere on its wide body, not only at its center', () => {
    const g = gameOf(HALL)
    const b = g.actors.find((a) => a.kind === 'trashmountain')!
    // 4 tiles away, aimed 0.6 tiles to one side: outside the aim cone, inside the body.
    at(g, b.x - 4, b.y + 0.6, 0)
    assert.ok(Math.atan2(0.6, 4) > AIM_HALF_ANGLE)
    assert.equal(aimTarget(g)?.actor, b)
    at(g, b.x - 4, b.y + 1, 0)
    assert.equal(aimTarget(g), null, 'past its edge')
  })

  it('never moves, and turns to face the player', () => {
    const g = gameOf(HALL)
    sturdy(g)
    const b = awake(g)
    for (const [x, y] of [
      [2.5, 5.5],
      [13.5, 1.5],
      [14.5, 5.5],
    ]) {
      at(g, x, y)
      run(g, 300)
      assert.deepEqual([b.x, b.y, b.tx, b.ty], [8.5, 3.5, 8, 3])
      const want = Math.atan2(y - b.y, x - b.x)
      assert.ok(Math.abs(b.facing - want) < 1e-9, `faces (${x}, ${y})`)
    }
  })

  it('stands still until it notices the player, then spawns a slop next to itself every 6 s', () => {
    const g = gameOf(SHUT)
    sturdy(g)
    run(g, BOSS_SPAWN_TICS * 2)
    assert.equal(boss(g).state, 'stand', 'the player is out of its sight')
    assert.equal(spawned(g).length, 0)
    const b = awake(g)
    run(g, BOSS_SPAWN_TICS - 1)
    assert.equal(spawned(g).length, 0)
    run(g, 1)
    assert.equal(spawned(g).length, 1)
    const s = spawned(g)[0]
    assert.equal(s.kind, 'slop')
    assert.equal(s.parent, g.actors.indexOf(b))
    assert.ok(s.alerted, 'comes straight for the player')
    // It set off at once, but has not left the tile it appeared on yet.
    const gap = Math.max(Math.abs(Math.floor(s.x) - b.tx), Math.abs(Math.floor(s.y) - b.ty))
    assert.equal(gap, 1, 'on a tile next to the pile')
    assert.deepEqual(eventsOf(g, 'alerted').at(-1), { type: 'alerted', kind: 'slop', actor: g.actors.indexOf(s) })
    run(g, BOSS_SPAWN_TICS)
    assert.equal(spawned(g).length, 2)
  })

  it('keeps at most four of its slop alive, and spawns again once one is resolved', () => {
    const g = gameOf(HALL)
    sturdy(g)
    awake(g)
    run(g, BOSS_SPAWN_TICS * (BOSS_MAX_SPAWNED + 3))
    assert.equal(liveSpawned(g).length, BOSS_MAX_SPAWNED)
    damageProblem(g, liveSpawned(g)[0], 1000)
    run(g, BOSS_SPAWN_TICS)
    assert.equal(liveSpawned(g).length, BOSS_MAX_SPAWNED)
    assert.equal(spawned(g).length, BOSS_MAX_SPAWNED + 1)
  })

  it('spawns only onto free floor beside it, and waits when there is none', () => {
    const g = gameOf(NOOK)
    sturdy(g)
    awake(g, 1)
    run(g, 1)
    const s = spawned(g)[0]
    assert.deepEqual([Math.floor(s.x), Math.floor(s.y)], [8, 2], 'its only free neighbor')
    // That tile is taken now (the slop is still there or on its way out): with the player on it, nothing spawns.
    damageProblem(g, s, 1000)
    at(g, 8.5, 2.5)
    boss(g).spawnTics = 1
    run(g, 1)
    assert.equal(spawned(g).length, 1)
  })

  it('throws no files above half; below half it throws them and spawns every 4 s', () => {
    const g = gameOf(HALL)
    sturdy(g)
    at(g, 8.5, 5.5)
    const b = awake(g)
    run(g, 2000)
    assert.equal(
      eventsOf(g, 'attack').filter((e) => e.kind === 'trashmountain').length,
      0,
      'no throws while above half',
    )
    b.hp = 299
    g.events.length = 0
    const before = g.player.context
    run(g, 2000)
    const throws = eventsOf(g, 'attack').filter((e) => e.kind === 'trashmountain')
    assert.ok(throws.length >= 3, `${throws.length} throws`)
    assert.ok(throws.some((e) => e.hit) && g.player.context < before)
    b.spawnTics = BOSS_SPAWN_TICS_HALF
    for (const s of liveSpawned(g)) damageProblem(g, s, 1000)
    const n = spawned(g).length
    run(g, BOSS_SPAWN_TICS_HALF)
    assert.equal(spawned(g).length, n + 1)
  })

  it('reports dropping below half once', () => {
    const g = gameOf(HALL)
    const b = awake(g)
    damageProblem(g, b, 290)
    assert.deepEqual(eventsOf(g, 'bossHalf'), [])
    damageProblem(g, b, 20)
    assert.deepEqual(eventsOf(g, 'bossHalf'), [{ type: 'bossHalf', kind: 'trashmountain', actor: g.actors.indexOf(b) }])
    damageProblem(g, b, 20)
    assert.equal(eventsOf(g, 'bossHalf').length, 1)
  })

  it('dropping below half brings its next spawn within 4 s', () => {
    const g = gameOf(HALL)
    const b = awake(g)
    b.spawnTics = BOSS_SPAWN_TICS
    damageProblem(g, b, 310)
    assert.equal(b.spawnTics, BOSS_SPAWN_TICS_HALF)
  })
})

describe('resolving Trash Mountain and its slop', () => {
  it('a spawned slop drops tokens, but gives no points and leaves Resolved and the partner face alone', () => {
    const g = gameOf(HALL)
    sturdy(g)
    awake(g, 1)
    run(g, 1)
    const s = spawned(g)[0]
    const score = g.score
    const faces = restingFaces(g)
    damageProblem(g, s, 1000)
    assert.equal(g.score, score)
    assert.equal(g.resolved, 0)
    assert.equal(restingFaces(g), faces)
    assert.ok(g.entities.some((e) => e.kind === 'pickup' && e.item === 'tokens_drop' && e.active))
    assert.deepEqual(eventsOf(g, 'resolved').at(-1), { type: 'resolved', kind: 'slop', actor: g.actors.indexOf(s) })
    const t = computeTally(g)
    assert.deepEqual([t.resolved, t.problems], [0, 2])
  })

  it('resolves for 5000, says BACKLOG CLEARED and takes every slop it spawned with it', () => {
    const g = gameOf(HALL)
    sturdy(g)
    const b = awake(g)
    run(g, BOSS_SPAWN_TICS * 3)
    const mine = liveSpawned(g)
    assert.equal(mine.length, 3)
    const drops = g.entities.length
    g.events.length = 0
    damageProblem(g, b, 1000)
    assert.equal(b.state, 'resolving')
    assert.equal(g.score, 5000)
    assert.equal(g.resolved, 1)
    assert.equal(g.message, MSG.backlogCleared)
    assert.ok(mine.every(tidy), 'its slop go with it')
    assert.equal(g.entities.length, drops + 1, 'one token drop, from the pile alone')
    assert.deepEqual(eventsOf(g, 'resolved'), [{ type: 'resolved', kind: 'trashmountain', actor: g.actors.indexOf(b) }])
    assert.equal(tidy(g.actors[0]), false, 'the slop from the map stays')
    // Both placed problems resolved is 100%, whatever the pile spawned.
    damageProblem(g, g.actors[0], 1000)
    const t = computeTally(g)
    assert.deepEqual([t.resolved, t.problems, t.resolvedPct], [2, 2, 100])
    assert.equal(restingFaces(g), getSprites().faces.cheerful)
    const n = g.actors.length
    run(g, BOSS_SPAWN_TICS * 2)
    assert.equal(g.actors.length, n, 'nothing spawns once it is resolved')
  })

  it('never stands between the player and DEPLOY', () => {
    const g = gameOf(HALL)
    sturdy(g)
    awake(g)
    run(g, BOSS_SPAWN_TICS * 2)
    at(g, 13.5, 1.5, 270)
    pressUse(g)
    assert.equal(g.phase, 'complete')
    assert.deepEqual([g.tally!.resolved, g.tally!.problems], [0, 2])
  })
})

describe('Trash Mountain on screen and in sound', () => {
  it('stands taller and wider than a tile until it is a tidy file', () => {
    const g = gameOf(HALL)
    const ui = createViewUi()
    const b = boss(g)
    const sprite = () => buildExtras(g, ui).sprites[g.actors.indexOf(b)]
    assert.ok(TRASH_SCALE > 1)
    assert.equal(sprite().scale, TRASH_SCALE)
    assert.equal(buildExtras(g, ui).sprites[0].scale, 1, 'the slop is one tile')
    damageProblem(g, b, 1000)
    run(g, 200)
    assert.equal(b.state, 'resolved')
    assert.equal(sprite().scale, 1)
    assert.equal(sprite().surface, getSprites().problems.trashmountain.resolved)
    assert.ok(buildExtras(g, ui).sprites.every((s, i) => i === g.actors.indexOf(b) || s.scale === 1))
  })

  it('has its partner lines and a sound for dropping below half', () => {
    assert.deepEqual(PARTNER_LINES.bossSighted, ['NOBODY REVIEWED ANY OF IT'])
    assert.deepEqual(PARTNER_LINES.bossHalf, ['THAT IS A LOT OF FILES'])
    const p = createPartner(1)
    p.cue('resolved', 0)
    assert.equal(p.cue('bossSighted', 1), 'NOBODY REVIEWED ANY OF IT', 'shown over a line already up')
    assert.equal(p.cue('bossHalf', 2), 'THAT IS A LOT OF FILES')
    const g = gameOf(HALL)
    assert.equal(cuesFor({ type: 'bossHalf', kind: 'trashmountain', actor: 1 }, g)[0].name, 'problemPain')
  })
})
