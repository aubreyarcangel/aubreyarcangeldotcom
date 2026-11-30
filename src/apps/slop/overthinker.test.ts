import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { damageProblem, enter, lineClear, notice, OVERTHINK_HIT, PONDER_FRAME, PROBLEM_SPECS } from './actors.ts'
import { blockedAt } from './rules.ts'
import type { Game } from './rules.ts'
import { getSprites } from './sprites.ts'
import { at, eventsOf, gameOf, run } from './testkit.ts'
import { buildExtras, createViewUi } from './view.ts'

// An open hall: the Overthinker at (10,2), the player at the start (2,2), a clear line between.
const HALL = ['############E#', '#............#', '#.>.......o..#', '#............#', '##############']
// The same hall with a pillar at (7,2): from (2,2) the line is blocked, from (2,1) it is clear.
const PILLAR = ['############E#', '#............#', '#.>....#..o..#', '#............#', '##############']
// Two corridors joined at the east end: the Overthinker at (2,3) has no line to the player at (2,1).
const BEND = ['##########E#', '#.>........#', '##########.#', '#.o........#', '############']

const problem = (g: Game) => g.actors[0]

describe('the Overthinker', () => {
  it("spawns from 'o' with 150 HP, moves at half Slop's pace and never flinches", () => {
    const g = gameOf(HALL)
    const a = problem(g)
    assert.equal(a.kind, 'overthinker')
    assert.equal(a.hp, 150)
    assert.equal(a.state, 'stand')
    const spec = PROBLEM_SPECS.overthinker
    assert.equal(spec.chaseSpeed, PROBLEM_SPECS.slop.chaseSpeed / 2)
    assert.deepEqual([spec.points, spec.dropsTokens, spec.feelsPain], [500, true, false])
  })

  it('walks four cycles, stops for 72 tics on the three thinking frames, then walks on', () => {
    const g = gameOf(BEND)
    g.player.context = 1e9
    const a = problem(g)
    notice(g, a)
    const frames: number[] = []
    for (let i = 0; i < 168; i++) {
      frames.push(a.frame)
      run(g, 1)
    }
    assert.equal(a.state, 'walk')
    assert.ok(frames.every((f) => f < PONDER_FRAME))
    assert.ok(a.x > 3, `walked to ${a.x}`)
    const [x, y] = [a.x, a.y]
    const thinking: number[] = []
    for (let i = 0; i < 72; i++) {
      thinking.push(a.frame)
      run(g, 1)
      if (i < 71) assert.deepEqual([a.x, a.y], [x, y], `moved while thinking, tic ${i}`)
    }
    assert.deepEqual([thinking[0], thinking[24], thinking[48]], [PONDER_FRAME, PONDER_FRAME + 1, PONDER_FRAME + 2])
    assert.equal(a.frame, 0)
    run(g, 12)
    assert.ok(a.x > x, 'walks on')
  })

  it('winds up for 100 tics in plain view, then lands one hit of 25 at any range, at most once in 140 tics', () => {
    for (const gap of [1, 8]) {
      const g = gameOf(HALL)
      at(g, 10.5 - gap, 2.5, 0)
      const a = problem(g)
      a.alerted = true
      enter(a, 'attack')
      run(g, 99)
      assert.equal(a.state, 'attack')
      assert.equal(a.frame, 0, 'still winding up')
      assert.equal(eventsOf(g, 'attack').length, 0)
      run(g, 1)
      assert.equal(a.frame, 1, 'release')
      assert.deepEqual(eventsOf(g, 'attack'), [{ type: 'attack', kind: 'overthinker', actor: 0, hit: true }])
      assert.equal(g.player.context, 100 - OVERTHINK_HIT)
      // A 40-tic follow-through, then at best a fresh 100-tic wind-up: hits come 140 tics apart at most.
      g.events.length = 0
      run(g, 139)
      assert.equal(eventsOf(g, 'attack').length, 0)
    }
  })

  it('misses if the player is out of its line of sight when the wind-up ends', () => {
    const g = gameOf(PILLAR)
    at(g, 2.5, 1.5, 0)
    const a = problem(g)
    a.alerted = true
    enter(a, 'attack')
    run(g, 60)
    at(g, 2.5, 2.5, 0) // behind the pillar
    assert.equal(lineClear(g, a.x, a.y, g.player.x, g.player.y), false)
    run(g, 40)
    assert.deepEqual(eventsOf(g, 'attack'), [{ type: 'attack', kind: 'overthinker', actor: 0, hit: false }])
    assert.equal(g.player.context, 100)
  })

  it('a sandbox halves the hit', () => {
    const g = gameOf(HALL)
    g.player.sandboxTics = 1000
    const a = problem(g)
    a.alerted = true
    enter(a, 'attack')
    run(g, 100)
    assert.equal(g.player.context, 100 - (OVERTHINK_HIT >> 1))
  })

  it('keeps winding up through tool hits, then resolves for 500 points and a token drop', () => {
    const g = gameOf(HALL)
    const a = problem(g)
    a.alerted = true
    enter(a, 'attack')
    run(g, 50)
    assert.equal(damageProblem(g, a, 63), false)
    assert.equal(damageProblem(g, a, 63), false)
    assert.deepEqual([a.state, a.hp], ['attack', 24])
    assert.equal(eventsOf(g, 'pain').length, 0)
    run(g, 50)
    assert.equal(g.player.context, 100 - OVERTHINK_HIT)
    assert.equal(damageProblem(g, a, 63), true)
    assert.equal(g.score, 500)
    assert.equal(a.state, 'resolving')
    assert.equal(blockedAt(g, 10.5, 2.5), false)
    assert.ok(g.entities.some((e) => e.kind === 'pickup' && e.item === 'tokens_drop'))
    run(g, 54)
    assert.equal(a.state, 'resolved')
  })

  it('draws a bubble that fills with dots while thinking', () => {
    const g = gameOf(HALL)
    const ui = createViewUi(1)
    const set = getSprites().problems.overthinker
    assert.equal(set.ponder?.length, 3)
    const a = problem(g)
    a.state = 'walk'
    for (let k = 0; k < 3; k++) {
      a.frame = PONDER_FRAME + k
      assert.equal(buildExtras(g, ui).sprites[0].surface, set.ponder![k])
    }
    a.frame = 3
    assert.equal(buildExtras(g, ui).sprites[0].surface, set.walk[3])
    const same = (p: number, q: number) => set.ponder![p].px.every((c, i) => c === set.ponder![q].px[i])
    assert.ok(!same(0, 1) && !same(1, 2), 'each thinking frame adds a dot')
    assert.ok(!set.attack[0].px.every((c, i) => c === set.walk[0].px[i]), 'the wind-up has its own frame')
  })
})
