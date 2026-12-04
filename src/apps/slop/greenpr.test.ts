import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { damageProblem, enter, PROBLEM_SPECS, REVEAL_TILES } from './actors.ts'
import { MSG } from './common.ts'
import { isDisguised } from './presence.ts'
import { blockedAt, stepTic } from './rules.ts'
import type { Game } from './rules.ts'
import { getSprites } from './sprites.ts'
import { at, eventsOf, gameOf, input, run } from './testkit.ts'

// An open hall: the Green PR at (10,2), the player at the far end facing it.
const HALL = ['############E#', '#............#', '#.>.......w..#', '#............#', '##############']
// The same, with a wall at (9,2) between the player at (8,2) and the Green PR.
const WALLED = ['############E#', '#.......#....#', '#.>.....##w..#', '#.......#....#', '##############']

const pr = (g: Game) => g.actors[0]

/** Press fire once with tool `slot` in hand, then let the use finish. */
function useTool(g: Game, slot: 1 | 2 | 3 | 4): void {
  if (slot === 3) g.player.tools.evals = true
  if (slot === 4) g.player.tools.verifier = true
  stepTic(g, input({ selectTool: slot }))
  stepTic(g, input({ fire: true }))
  run(g, 30)
}

describe('Green PR', () => {
  it("spawns from 'w' disguised: 40 HP, standing, walked over, and counted as unresolved", () => {
    const g = gameOf(HALL)
    const a = pr(g)
    assert.equal(a.kind, 'greenpr')
    assert.equal(a.hp, 40)
    assert.equal(a.state, 'stand')
    assert.equal(isDisguised(a), true)
    assert.equal(blockedAt(g, 10.5, 2.5), false)
    assert.equal(g.problemsTotal, 1)
    assert.equal(g.resolved, 0)
    assert.deepEqual(
      [PROBLEM_SPECS.greenpr.points, PROBLEM_SPECS.greenpr.dropsTokens],
      [300, true],
    )
  })

  it('neither sees nor hears the player from further away', () => {
    const g = gameOf(HALL)
    run(g, 300)
    assert.equal(pr(g).state, 'stand')
    // A unit test that misses (aimed at the north wall) makes the noise slop would hear.
    at(g, 2.5, 2.5, 270)
    useTool(g, 2)
    run(g, 100)
    assert.equal(isDisguised(pr(g)), true)
    assert.equal(eventsOf(g, 'alerted').length, 0)
  })

  it(`shows itself when the player comes within ${REVEAL_TILES} tiles, and blocks from then on`, () => {
    const g = gameOf(HALL)
    at(g, 7.5, 2.5, 0) // 3 tiles
    run(g, 50)
    assert.equal(isDisguised(pr(g)), true)
    at(g, 8.5, 2.5, 180) // 2 tiles, facing away
    run(g, 1)
    assert.equal(isDisguised(pr(g)), false)
    assert.equal(pr(g).state, 'walk')
    assert.deepEqual(eventsOf(g, 'alerted'), [{ type: 'alerted', kind: 'greenpr', actor: 0 }])
    assert.equal(blockedAt(g, 10.5, 2.5), true)
  })

  it('stays disguised within 2 tiles when a wall is between', () => {
    const g = gameOf(WALLED)
    at(g, 8.5, 2.5, 0)
    run(g, 200)
    assert.equal(isDisguised(pr(g)), true)
  })

  it('ignores the Unit Test and the Linter, which still cost what they cost, and says so once', () => {
    const g = gameOf(HALL, { seed: 4 })
    at(g, 7.5, 2.5, 0)
    useTool(g, 2)
    assert.equal(g.player.tokens, 7, 'the use spends its token')
    assert.ok(g.costCents > 0)
    assert.deepEqual(eventsOf(g, 'toolHit').map((e) => e.amount), [0])
    assert.equal(pr(g).hp, 40)
    assert.equal(isDisguised(pr(g)), true, 'passing the checks gives nothing away')
    assert.equal(g.message, MSG.checksPass)

    g.message = ''
    useTool(g, 2)
    assert.equal(g.message, '', 'once per Green PR')

    at(g, 9.4, 2.5, 0) // in the linter's reach (and so found out)
    run(g, 1)
    useTool(g, 1)
    assert.equal(eventsOf(g, 'toolHit').filter((e) => e.tool === 'linter').length, 1)
    assert.equal(pr(g).hp, 40)
    assert.equal(eventsOf(g, 'pain').length, 0)
  })

  it('a Unit Test or Linter use goes past a disguised one to a problem behind it', () => {
    const g = gameOf(['############E#', '#............#', '#.>....w.s...#', '#............#', '##############'], { seed: 4 })
    const [prA, slop] = g.actors
    slop.reaction = 1e9
    at(g, 5.5, 2.5, 0)
    useTool(g, 2)
    assert.deepEqual(eventsOf(g, 'toolHit').map((e) => e.kind), ['slop'])
    assert.equal(prA.checksPassed, false)
    assert.equal(g.message, '')
  })

  it('a second Green PR says so again the first time it is checked', () => {
    const g = gameOf(['############E#', '#.........w..#', '#.>.......w..#', '#............#', '##############'])
    at(g, 7.5, 2.5, 0)
    useTool(g, 2)
    assert.equal(g.message, MSG.checksPass)
    g.message = ''
    at(g, 7.5, 1.5, 0)
    useTool(g, 2)
    assert.equal(g.message, MSG.checksPass)
    assert.deepEqual(g.actors.map((a) => a.checksPassed), [true, true])
  })

  it('the Eval Suite finds it out and resolves it: 300 points and a token drop', () => {
    const g = gameOf(HALL, { seed: 2 })
    at(g, 7.5, 2.5, 0)
    g.player.context = 1e9
    for (let i = 0; i < 6 && pr(g).state !== 'resolving'; i++) useTool(g, 3)
    assert.ok(eventsOf(g, 'toolHit').some((e) => e.tool === 'evals' && e.amount > 0))
    assert.equal(pr(g).state, 'resolving')
    assert.equal(isDisguised(pr(g)), false)
    assert.equal(g.score, 300)
    assert.equal(g.resolved, 1)
    assert.ok(g.entities.some((e) => e.kind === 'pickup' && e.item === 'tokens_drop'))
  })

  it('the Formal Verifier works on it too', () => {
    const g = gameOf(HALL, { seed: 2 })
    at(g, 7.5, 2.5, 0)
    g.player.context = 1e9
    useTool(g, 4)
    assert.ok(eventsOf(g, 'toolHit').some((e) => e.tool === 'verifier' && e.amount > 0))
    assert.ok(pr(g).hp < 40)
    assert.equal(isDisguised(pr(g)), false)
  })

  it('attacks from range once found out', () => {
    let hurt = 0
    for (let seed = 1; seed <= 20; seed++) {
      const g = gameOf(HALL, { seed })
      at(g, 8.5, 2.5, 0)
      const a = pr(g)
      a.alerted = true
      enter(a, 'attack')
      run(g, 40)
      assert.equal(eventsOf(g, 'attack').length, 1)
      hurt += eventsOf(g, 'hurt').length
    }
    assert.ok(hurt > 10, `${hurt} hits in 20`)
  })

  it('a tool that works on it takes double while it is disguised', () => {
    const g = gameOf(HALL)
    damageProblem(g, pr(g), 5)
    assert.equal(pr(g).hp, 30)
  })
})

describe('Green PR sprites', () => {
  const set = getSprites().problems.greenpr
  const diff = Array.from(set.stand.px).flatMap((c, i) => (c === set.resolved.px[i] ? [] : [i]))

  it('stands as a resolved file that differs only in its tick', () => {
    assert.ok(diff.length > 0, 'there is a tell')
    for (const i of diff) {
      const x = i % 64
      const y = Math.floor(i / 64)
      assert.ok(x >= 39 && x <= 53 && y >= 45 && y <= 57, `differs at ${x},${y}, outside the tick badge`)
    }
  })
})
