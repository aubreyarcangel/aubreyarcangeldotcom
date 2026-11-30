import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { notice } from './actors.ts'
import { DEG } from './common.ts'
import { stepTic } from './rules.ts'
import type { Game, TicInput } from './rules.ts'
import { at, eventsOf, gameOf, input, run } from './testkit.ts'
import { AIM_HALF_ANGLE, aimTarget, aimTargets, COST_CENTS, LINTER_RANGE, TOOL_STEP_TICS } from './tools.ts'

const EMPTY = ['#####E#####', '#.........#', '#.>.......#', '#.........#', '###########']
const TARGET = ['############E#', '#............#', '#.>.......s..#', '#............#', '##############']
const withItem = (c: string) => ['#####E#####', '#.........#', `#.>${c}......#`, '#.........#', '###########']

/** Tics (after the press tic) at which each tool use went off, holding fire for `hold` tics. */
function fireTimes(g: Game, hold: number, patch: Partial<TicInput> = {}): number[] {
  const times: number[] = []
  for (let i = 0; i <= hold; i++) {
    const before = eventsOf(g, 'toolUsed').length
    stepTic(g, input({ fire: true, ...patch }))
    if (eventsOf(g, 'toolUsed').length > before) times.push(i)
  }
  return times
}

const install = (g: Game, slot: 3 | 4) => {
  g.player.tools[slot === 3 ? 'evals' : 'verifier'] = true
  stepTic(g, input({ selectTool: slot }))
}

describe('tool timing and tokens', () => {
  it('starts with the linter and unit tests, unit tests in hand, 8 tokens', () => {
    const g = gameOf(EMPTY)
    assert.deepEqual(g.player.tools, { linter: true, unittest: true, evals: false, verifier: false })
    assert.equal(g.player.tool, 'unittest')
    assert.equal(g.player.tokens, 8)
    assert.equal(g.player.toolFrame, -1)
  })

  it('unit tests: one run per press, 12 tics after it, four 6-tic frames', () => {
    const g = gameOf(EMPTY)
    const frames: number[] = []
    const times: number[] = []
    for (let i = 0; i < 60; i++) {
      g.events.length = 0
      stepTic(g, input({ fire: true }))
      frames.push(g.player.toolFrame)
      if (eventsOf(g, 'toolUsed').length) times.push(i)
    }
    assert.deepEqual(times, [2 * TOOL_STEP_TICS])
    assert.deepEqual(frames.slice(0, 25), [
      ...Array(6).fill(0),
      ...Array(6).fill(1),
      ...Array(6).fill(2),
      ...Array(6).fill(3),
      -1,
    ])
    assert.equal(g.player.tokens, 7)
    assert.equal(g.costCents, COST_CENTS.unittest)
    // Release and press again: another run.
    run(g, 1)
    assert.deepEqual(fireTimes(g, 30), [12])
    assert.equal(g.player.tokens, 6)
  })

  it('evals: automatic while held, one run every 12 tics', () => {
    const g = gameOf(EMPTY)
    install(g, 3)
    assert.equal(g.player.tool, 'evals')
    assert.deepEqual(fireTimes(g, 60), [12, 24, 36, 48, 60])
    assert.equal(g.player.tokens, 3)
  })

  it('formal verifier: automatic and faster, one run every 6 tics', () => {
    const g = gameOf(EMPTY)
    install(g, 4)
    assert.deepEqual(fireTimes(g, 42), [12, 18, 24, 30, 36, 42])
    assert.equal(g.player.tokens, 2)
    assert.equal(g.costCents, 6 * COST_CENTS.verifier)
  })

  it('the linter costs nothing', () => {
    const g = gameOf(EMPTY)
    stepTic(g, input({ selectTool: 1 }))
    assert.deepEqual(fireTimes(g, 30), [12])
    assert.equal(g.player.tokens, 8)
    assert.equal(g.costCents, 0)
  })

  it('out of tokens: says so, falls back to the linter, and returns on pickup', () => {
    const g = gameOf(withItem('t'))
    install(g, 3)
    g.player.tokens = 2
    assert.deepEqual(fireTimes(g, 40), [12, 24])
    assert.equal(g.player.tokens, 0)
    assert.equal(g.message, 'OUT OF TOKENS')
    assert.equal(g.player.tool, 'linter')
    // Still held: nothing new starts. Choosing a token tool with no tokens is refused.
    assert.deepEqual(fireTimes(g, 30), [])
    run(g, 1)
    stepTic(g, input({ selectTool: 2 }))
    assert.equal(g.player.tool, 'linter')
    // Walk onto the tokens: back to the eval suite.
    run(g, 12, { forward: 1 })
    assert.equal(g.player.tokens, 8)
    assert.equal(g.player.tool, 'evals')
    assert.ok(g.events.some((e) => e.type === 'outOfTokens'))
  })

  it('selecting needs the tool installed and is ignored mid-use; a chosen linter stays chosen', () => {
    const g = gameOf(withItem('t'))
    stepTic(g, input({ selectTool: 3 }))
    assert.equal(g.player.tool, 'unittest')
    stepTic(g, input({ fire: true }))
    stepTic(g, input({ selectTool: 1 }))
    assert.equal(g.player.tool, 'unittest')
    run(g, 30)
    stepTic(g, input({ selectTool: 1 }))
    assert.equal(g.player.tool, 'linter')
    run(g, 12, { forward: 1 })
    assert.equal(g.player.tokens, 15)
    assert.equal(g.player.tool, 'linter')
  })
})

describe('tool effects', () => {
  /** toolHit amounts (and misses) for one unit-test run at tile gap `gap`, over many seeds. */
  function runs(gap: number, seeds = 300) {
    const hits: number[] = []
    let misses = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const g = gameOf(TARGET, { seed })
      const a = g.actors[0]
      a.hp = 1e9
      a.reaction = 1e9
      a.alerted = true // the plain amounts, not doubled
      at(g, 10.5 - gap, 2.5, 0)
      fireTimes(g, 13)
      for (const e of g.events) {
        if (e.type === 'toolHit') hits.push(e.amount)
        if (e.type === 'toolMissed') misses++
      }
    }
    return { hits, misses }
  }

  it('unit-test damage: up to 63 within 2 tiles, 42 beyond, and misses grow with distance', () => {
    const near = runs(1)
    const mid = runs(3)
    const far = runs(8)
    assert.equal(near.misses, 0)
    assert.equal(mid.misses, 0)
    assert.ok(Math.max(...near.hits) <= 63 && Math.max(...near.hits) > 42)
    assert.ok(Math.max(...mid.hits) <= 42)
    assert.ok(Math.max(...far.hits) <= 42)
    // Beyond 4 tiles a run misses when rnd/12 < gap: 96 in 256 at 8 tiles.
    assert.ok(far.misses > 70 && far.misses < 160, `${far.misses}`)
  })

  it('a hit on an unalerted problem counts double and alerts it', () => {
    const g = gameOf(TARGET, { seed: 3 })
    const a = g.actors[0]
    a.reaction = 1e9
    a.hp = 1000
    at(g, 9.4, 2.5, 0)
    fireTimes(g, 13)
    const hit = eventsOf(g, 'toolHit')[0]
    assert.ok(hit)
    assert.ok(hit.amount > 0)
    assert.equal(hit.amount % 2, 0, 'doubled')
    assert.equal(a.hp, 1000 - hit.amount, 'the event reports what the problem lost')
    assert.equal(a.alerted, true)
  })

  it('linter: reaches 1.5 tiles, misses beyond', () => {
    const g = gameOf(TARGET, { seed: 5 })
    const a = g.actors[0]
    a.reaction = 1e9
    a.alerted = true
    a.hp = 1e9
    stepTic(g, input({ selectTool: 1 }))
    at(g, 10.5 - LINTER_RANGE + 0.2, 2.5, 0)
    fireTimes(g, 13)
    assert.equal(eventsOf(g, 'toolHit').length, 1)
    assert.ok(eventsOf(g, 'toolHit')[0].amount <= 15)
    run(g, 20)
    g.events.length = 0
    at(g, 7.5, 2.5, 0)
    fireTimes(g, 13)
    assert.equal(eventsOf(g, 'toolMissed').length, 1)
  })

  it('aim assist widens the target cone', () => {
    const g = gameOf(TARGET)
    at(g, 2.5, 2.5, 0)
    assert.equal(aimTarget(g)?.actor, g.actors[0])
    g.player.angle = (AIM_HALF_ANGLE + 3 * DEG) * -1
    assert.equal(aimTarget(g), null)
    g.aimAssist = 5 * DEG
    assert.equal(aimTarget(g)?.actor, g.actors[0])
    g.actors[0].state = 'resolved'
    assert.equal(aimTarget(g), null, 'resolved problems are not targets')
  })

  it('picks the nearest problem in the cone, behind nothing', () => {
    const g = gameOf(['############E#', '#............#', '#.>...s...s..#', '#............#', '##############'])
    at(g, 2.5, 2.5, 0)
    assert.equal(aimTarget(g)?.actor, g.actors[0])
    notice(g, g.actors[0])
    g.actors[0].state = 'resolving'
    assert.equal(aimTarget(g)?.actor, g.actors[1])
  })
})

describe('the eval suite covers the whole cone', () => {
  // Two sub-agents and a hallucination in a line 1, 2 and 3 tiles ahead, and a slop off to the side.
  const LINE = ['############E#', '#.......s....#', '#.>.nnh......#', '#............#', '##############']
  const ahead = (g: Game) => {
    at(g, 3.4, 2.5, 0)
    for (const a of g.actors) a.reaction = 1e9
  }

  it('aimTargets lists every problem in the cone, nearest first, and aimTarget is the first', () => {
    const g = gameOf(LINE)
    ahead(g)
    const kinds = aimTargets(g).map((t) => g.actors.indexOf(t.actor))
    assert.deepEqual(kinds, [1, 2, 3], 'the slop at (8,1) is outside the cone')
    assert.equal(aimTarget(g)?.actor, g.actors[1])
  })

  it('hits every problem in the cone, each at full effect; a unit test hits only the nearest', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = gameOf(LINE, { seed })
      ahead(g)
      for (const a of g.actors) a.hp = 1000
      install(g, 3)
      fireTimes(g, 13)
      const hits = eventsOf(g, 'toolHit')
      assert.deepEqual(
        hits.map((h) => h.actor),
        [1, 2, 3],
        `seed ${seed}`,
      )
      for (const h of hits) {
        // Each rolls its own amount and takes it doubled: none had noticed the player before the volley.
        assert.equal(h.amount % 2, 0, `seed ${seed} actor ${h.actor} doubled`)
        assert.ok(h.amount <= 2 * 63)
        assert.equal(g.actors[h.actor].hp, 1000 - h.amount)
      }
      assert.equal(g.player.tokens, 7, 'one token for the lot')

      const u = gameOf(LINE, { seed })
      ahead(u)
      fireTimes(u, 13)
      assert.deepEqual(
        eventsOf(u, 'toolHit').map((h) => h.actor),
        [1],
      )
    }
  })

  it('resolves a whole pack in one run, which drops its tokens once', () => {
    let swept = 0
    for (let seed = 1; seed <= 20; seed++) {
      const g = gameOf(['############E#', '#............#', '#.>.nnn......#', '#............#', '##############'], {
        seed,
      })
      ahead(g)
      for (const a of g.actors) a.hp = 1
      install(g, 3)
      fireTimes(g, 13)
      if (eventsOf(g, 'resolved').length < 3) continue
      swept++
      assert.equal(g.entities.filter((e) => e.kind === 'pickup' && e.item === 'tokens_drop').length, 1)
      assert.equal(g.score, 300)
    }
    assert.ok(swept > 10, `${swept} of 20 runs resolved all three`)
  })

  it('a run with nothing in the cone is one miss', () => {
    const g = gameOf(EMPTY)
    install(g, 3)
    fireTimes(g, 13)
    assert.equal(eventsOf(g, 'toolMissed').length, 1)
    assert.equal(eventsOf(g, 'toolHit').length, 0)
  })
})

describe('tool pickups', () => {
  it('the eval suite installs, adds 6 tokens and goes in hand', () => {
    const g = gameOf(withItem('e'))
    run(g, 12, { forward: 1 })
    assert.equal(g.player.tools.evals, true)
    assert.equal(g.player.tool, 'evals')
    assert.equal(g.player.tokens, 14)
    assert.equal(g.message, 'EVAL SUITE INSTALLED')
    assert.deepEqual(eventsOf(g, 'pickup'), [{ type: 'pickup', item: 'tool_evals' }])
  })

  it('found mid-use: the use in flight finishes as the tool that started it, then the switch', () => {
    const g = gameOf(withItem('e'))
    stepTic(g, input({ selectTool: 1 }))
    at(g, 2.9, 2.5, 0) // just short of the eval suite at (3,2)
    stepTic(g, input({ fire: true }))
    assert.equal(g.player.toolFrame, 0)
    let pickedUpMidUse = false
    while (g.player.toolFrame >= 0) {
      stepTic(g, input({ forward: 1 }))
      if (g.player.tools.evals && g.player.toolFrame >= 0) {
        pickedUpMidUse = true
        assert.equal(g.player.tool, 'linter', 'no switch while the linter is in use')
      }
    }
    assert.ok(pickedUpMidUse, 'the pickup happened during the use')
    assert.deepEqual(
      eventsOf(g, 'toolUsed').map((e) => e.tool),
      ['linter'],
    )
    assert.equal(g.player.tool, 'evals')
    assert.equal(g.player.tokens, 14, 'no token spent by the linter use')
  })

  it('a tool already installed, found with tokens full, stays on the floor', () => {
    const g = gameOf(withItem('e'))
    g.player.tools.evals = true
    g.player.tokens = 99
    run(g, 12, { forward: 1 })
    assert.equal(g.entities[0].active, true)
    assert.deepEqual(eventsOf(g, 'pickup'), [])
    assert.equal(g.message, '')
    // With room for tokens it is taken for them.
    g.player.tokens = 90
    run(g, 1)
    assert.equal(g.entities[0].active, false)
    assert.equal(g.player.tokens, 96)
  })

  it('the formal verifier installs; a lesser tool found later does not replace it', () => {
    const g = gameOf(['#####E#####', '#.........#', '#.>r.e....#', '#.........#', '###########'])
    run(g, 12, { forward: 1 })
    assert.equal(g.player.tool, 'verifier')
    assert.equal(g.message, 'FORMAL VERIFIER INSTALLED')
    run(g, 30, { forward: 1 })
    assert.equal(g.player.tools.evals, true)
    assert.equal(g.player.tool, 'verifier')
    assert.equal(g.player.tokens, 20)
  })
})
