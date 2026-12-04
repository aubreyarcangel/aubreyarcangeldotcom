import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { enter, notice, PROBLEM_SPECS } from './actors.ts'
import { FLAKY_BLINK, FLAKY_CYCLE, FLAKY_GONE, FLAKY_TELL, FLAKY_THERE, isGone, isShown } from './presence.ts'
import { blockedAt, stepTic } from './rules.ts'
import type { Game } from './rules.ts'
import { getSprites } from './sprites.ts'
import { at, eventsOf, gameOf, input, run } from './testkit.ts'
import { buildExtras, createViewUi } from './view.ts'

// An open hall: the Flaky Test at (10,2), the player at the far end facing it.
const HALL = ['############E#', '#............#', '#.>.......u..#', '#............#', '##############']
// A Flaky Test at (5,2) with a slop behind it at (6,2), the player at (4,2) facing them.
const LINED = ['############E#', '#............#', '#.>..us......#', '#............#', '##############']
// Four Flaky Tests, each shut in a closet of its own.
const CLOSETS = ['###########E#', '#u#u#u#u#.>.#', '#############']
// A one-tile-wide corridor: the player at (2,1), a Flaky Test at (6,1), a slop at (9,1).
const CORRIDOR = ['#############', '#.>...u..s..E', '#############']

const flaky = (g: Game) => g.actors[0]
/** A tic into the gone part of the cycle, with room to spare before it comes back. */
const GONE_AT = FLAKY_THERE + 5

/** Press fire once with tool `slot` in hand, then let the use finish; keep the first actor's flicker at `flicker`. */
function applyTool(g: Game, slot: 1 | 2 | 3 | 4, flicker: number): void {
  if (slot === 3) g.player.tools.evals = true
  if (slot === 4) g.player.tools.verifier = true
  const hold = () => {
    flaky(g).flicker = flicker
  }
  hold()
  stepTic(g, input({ selectTool: slot }))
  hold()
  stepTic(g, input({ fire: true }))
  for (let i = 0; i < 30; i++) {
    hold()
    stepTic(g, input())
  }
}

/** Run `tics` tics with the first actor's flicker held at `flicker` (gone or there for as long as needed). */
function runHeld(g: Game, tics: number, flicker: number): void {
  for (let i = 0; i < tics; i++) {
    flaky(g).flicker = flicker
    stepTic(g, input())
  }
}

describe('Flaky Test', () => {
  it("spawns from 'u': 40 HP, 250 points, drops tokens, Slop's pace, opens plain doors", () => {
    const g = gameOf(HALL)
    const a = flaky(g)
    assert.equal(a.kind, 'flakytest')
    assert.equal(a.hp, 40)
    assert.equal(a.state, 'stand')
    const spec = PROBLEM_SPECS.flakytest
    assert.deepEqual(
      [spec.points, spec.dropsTokens, spec.opensDoors, spec.chaseSpeed],
      [250, true, true, PROBLEM_SPECS.slop.chaseSpeed],
    )
  })

  it(`is there for ${FLAKY_THERE} tics and gone for ${FLAKY_GONE}, round and round`, () => {
    assert.equal(FLAKY_CYCLE, 175)
    const g = gameOf(CLOSETS)
    const a = flaky(g)
    a.flicker = 0
    const gone: boolean[] = []
    for (let i = 0; i < FLAKY_CYCLE * 3; i++) {
      gone.push(isGone(a))
      run(g, 1)
    }
    // Run lengths of the same state, from the first tic.
    const runs: [boolean, number][] = []
    for (const v of gone) {
      if (runs.length && runs[runs.length - 1][0] === v) runs[runs.length - 1][1]++
      else runs.push([v, 1])
    }
    assert.deepEqual(runs, [
      [false, FLAKY_THERE],
      [true, FLAKY_GONE],
      [false, FLAKY_THERE],
      [true, FLAKY_GONE],
      [false, FLAKY_THERE],
      [true, FLAKY_GONE],
    ])
  })

  it('starts each one at its own point in the cycle, from the seed', () => {
    const starts = (seed: number) => gameOf(CLOSETS, { seed }).actors.map((a) => a.flicker)
    for (let seed = 1; seed <= 5; seed++) {
      const s = starts(seed)
      assert.deepEqual(starts(seed), s, 'the same seed, the same starts')
      assert.ok(s.every((f) => f >= 0 && f < FLAKY_CYCLE))
      assert.ok(new Set(s).size > 1, `seed ${seed}: all four in step (${s})`)
    }
    assert.notDeepEqual(starts(1), starts(2))
    // A floor with none draws nothing from the generator.
    assert.equal(gameOf(['#####E#', '#.>.s.#', '#######'], { seed: 7 }).rng, 7)
  })

  it(`flickers over the last ${FLAKY_TELL} tics before it goes, drawn only on alternate ${FLAKY_BLINK}-tic steps`, () => {
    const a = flaky(gameOf(HALL))
    const shown = (f: number) => {
      a.flicker = f
      return isShown(a)
    }
    const tell = FLAKY_THERE - FLAKY_TELL
    for (let f = 0; f < tell; f++) assert.equal(shown(f), true, `tic ${f}`)
    const window = Array.from({ length: FLAKY_TELL }, (_, k) => shown(tell + k))
    assert.deepEqual(
      window,
      Array.from({ length: FLAKY_TELL }, (_, k) => Math.floor(k / FLAKY_BLINK) % 2 === 0),
    )
    assert.ok(window.includes(false) && window.includes(true))
    for (let f = FLAKY_THERE; f < FLAKY_CYCLE; f++) assert.equal(shown(f), false, `tic ${f}`)
    // Only while it is in play: resolving, it is drawn whatever the cycle says.
    a.flicker = GONE_AT
    enter(a, 'resolving')
    assert.equal(isShown(a), true)
  })

  it('is left out of the drawn sprites while not shown', () => {
    const g = gameOf(HALL)
    const ui = createViewUi(1)
    const a = flaky(g)
    a.flicker = 0
    assert.equal(buildExtras(g, ui).sprites[0].surface, getSprites().problems.flakytest.stand)
    const drawn = buildExtras(g, ui).sprites.length
    a.flicker = GONE_AT
    assert.equal(buildExtras(g, ui).sprites.length, drawn - 1)
  })

  it('cannot be reached by a tool while gone: a use goes past it to the problem behind', () => {
    const g = gameOf(LINED, { seed: 3 })
    // Neither notices the player by itself, so both stay where they stand.
    for (const a of g.actors) a.reaction = 1e9
    at(g, 4.5, 2.5, 0)
    applyTool(g, 2, GONE_AT)
    assert.deepEqual(eventsOf(g, 'toolHit').map((e) => e.kind), ['slop'])
    assert.equal(flaky(g).hp, 40)

    g.events.length = 0
    applyTool(g, 2, 0)
    assert.deepEqual(eventsOf(g, 'toolHit').map((e) => e.kind), ['flakytest'])
  })

  it('with nothing behind it, a use aimed at it while gone misses', () => {
    const g = gameOf(HALL, { seed: 3 })
    at(g, 8.5, 2.5, 0)
    applyTool(g, 2, GONE_AT)
    assert.equal(eventsOf(g, 'toolHit').length, 0)
    assert.equal(eventsOf(g, 'toolMissed').length, 1)
  })

  it("is left out of the Eval Suite's cone while gone", () => {
    const hit = (flicker: number) => {
      const g = gameOf(LINED, { seed: 3 })
      for (const a of g.actors) a.reaction = 1e9
      at(g, 4.5, 2.5, 0)
      applyTool(g, 3, flicker)
      return eventsOf(g, 'toolHit').map((e) => e.kind)
    }
    assert.deepEqual(hit(GONE_AT), ['slop'])
    assert.deepEqual(hit(0), ['flakytest', 'slop'])
  })

  it('lands no attack while gone, even one already under way', () => {
    let hurtThere = 0
    for (let seed = 1; seed <= 20; seed++) {
      for (const goneMidway of [false, true]) {
        const g = gameOf(HALL, { seed })
        at(g, 8.5, 2.5, 0)
        const a = flaky(g)
        notice(g, a)
        enter(a, 'attack')
        // The attack's hit is due 40 tics in; gone from tic 10, or there throughout.
        a.flicker = goneMidway ? FLAKY_THERE - 10 : 0
        g.events.length = 0
        run(g, 40)
        if (goneMidway) {
          assert.equal(isGone(a), true)
          assert.deepEqual([eventsOf(g, 'attack').length, eventsOf(g, 'hurt').length], [0, 0], `seed ${seed}`)
        } else {
          assert.equal(eventsOf(g, 'attack').length, 1)
          hurtThere += eventsOf(g, 'hurt').length
        }
      }
    }
    assert.ok(hurtThere > 10, `${hurtThere} hits in 20 while there`)
  })

  it('starts no attack while gone, with a clear line to the player', () => {
    const g = gameOf(HALL, { seed: 2 })
    at(g, 7.5, 2.5, 0)
    g.player.context = 1e9
    notice(g, flaky(g))
    for (let i = 0; i < FLAKY_GONE - 10; i++) {
      flaky(g).flicker = GONE_AT
      run(g, 1)
      assert.notEqual(flaky(g).state, 'attack')
    }
    assert.equal(eventsOf(g, 'hurt').length, 0)
  })

  it('is walked through while gone and solid while there', () => {
    const g = gameOf(HALL)
    const a = flaky(g)
    a.flicker = GONE_AT
    assert.equal(blockedAt(g, 10.5, 2.5), false)
    a.flicker = 0
    assert.equal(blockedAt(g, 10.5, 2.5), true)
  })

  it('does not hold a player it comes back around: they can walk out of it', () => {
    const g = gameOf(HALL)
    const a = flaky(g)
    a.reaction = 1e9
    at(g, 10.5, 2.5, 180)
    a.flicker = FLAKY_CYCLE - 1
    run(g, 1)
    assert.equal(isGone(a), false)
    run(g, 20, { forward: 1 })
    assert.ok(g.player.x < 9.5, `the player is still at ${g.player.x}`)
  })

  it('does not let a player it comes back around walk further in, or through it', () => {
    const g = gameOf(HALL)
    const a = flaky(g)
    a.reaction = 1e9
    at(g, 10.2, 2.5, 0)
    a.flicker = FLAKY_CYCLE - 1
    run(g, 1)
    assert.equal(isGone(a), false)
    assert.equal(blockedAt(g, 10.3, 2.5), true, 'closer to its middle')
    assert.equal(blockedAt(g, 10.1, 2.5), false, 'back out the way they came')
    run(g, 20, { forward: 1 })
    assert.ok(g.player.x < a.x, `walked through to ${g.player.x}`)
  })

  it('lets other problems pass through it while gone, and blocks them while there', () => {
    const passes = (flicker: number) => {
      const g = gameOf(CORRIDOR)
      g.player.context = 1e9
      const a = flaky(g)
      const slop = g.actors[1]
      a.reaction = 1e9 // stays put on its spawn tile
      notice(g, slop)
      let passed = false
      for (let i = 0; i < 400 && !passed; i++) {
        a.flicker = flicker
        // Keep the slop walking (no attacks), so it is only the way through that counts.
        if (slop.state === 'attack') enter(slop, 'walk')
        stepTic(g, input())
        passed = slop.x < a.x
      }
      return passed
    }
    assert.equal(passes(GONE_AT), true)
    assert.equal(passes(0), false)
  })

  it('keeps noticing and chasing while gone, so it can come back close by', () => {
    const g = gameOf(HALL)
    at(g, 2.5, 2.5, 0)
    g.player.context = 1e9
    const a = flaky(g)
    runHeld(g, 30, GONE_AT)
    assert.equal(a.alerted, true, 'noticed the player while gone')
    const start = a.x
    runHeld(g, 200, GONE_AT)
    assert.ok(a.x < start - 2, `moved from ${start} to ${a.x}`)
    assert.ok(eventsOf(g, 'alerted').length === 1)
  })
})
