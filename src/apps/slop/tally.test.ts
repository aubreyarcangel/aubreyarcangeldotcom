import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatTime, ratingFor } from './format.ts'
import { TIC_RATE } from './common.ts'
import { computeTally, percent, stepTic } from './rules.ts'
import type { Game } from './rules.ts'
import { gameOf, input, run } from './testkit.ts'

const ROOM = ['#####E#####', '#.........#', '#.>g......#', '#........s#', '###########']
const fake = (patch: Partial<Game>) => Object.assign(gameOf(ROOM), patch)

describe('percent', () => {
  it('rounds down, so 100% means all', () => {
    assert.equal(percent(4, 5), 80)
    assert.equal(percent(2, 3), 66)
    assert.equal(percent(199, 200), 99)
    assert.equal(percent(5, 5), 100)
    assert.equal(percent(9, 5), 100)
  })
  it('a category with nothing in it is complete', () => {
    assert.equal(percent(0, 0), 100)
  })
})

describe('computeTally', () => {
  it('par bonus per whole second under 180, 10000 per full ratio, parts and sum', () => {
    const t = computeTally(fake({ finishTic: 150 * TIC_RATE + 69, resolved: 1, problemsTotal: 1, gpus: 1, gpusTotal: 2, secretsFound: 0, secretsTotal: 2, score: 700 }))
    assert.ok(t.seconds > 150.98 && t.seconds < 151)
    // 29.01 s under par: 29 whole seconds.
    assert.deepEqual([t.parSeconds, t.timeBonus], [180, 29 * 500])
    assert.deepEqual([t.resolvedPct, t.resolvedBonus, t.gpuPct, t.gpuBonus, t.secretPct, t.secretBonus], [100, 10000, 50, 0, 0, 0])
    assert.equal(t.bonus, t.timeBonus + t.resolvedBonus + t.gpuBonus + t.secretBonus)
    assert.deepEqual([t.baseScore, t.score], [700, 700 + 14500 + 10000])
  })

  it('compares unrounded time with par: 180.9 s is over', () => {
    const over = computeTally(fake({ finishTic: Math.round(180.9 * TIC_RATE) }))
    assert.ok(over.seconds > over.parSeconds)
    assert.equal(over.timeBonus, 0)
    assert.equal(ratingFor({ ...over, timeSeconds: over.seconds, resolvedPct: 0, gpuPct: 0, secretPct: 0 }), 'Over par. The estimate was optimistic.')
    assert.equal(formatTime(over.seconds), '3:01')
    const exact = computeTally(fake({ finishTic: 180 * TIC_RATE }))
    assert.deepEqual([exact.seconds, exact.timeBonus], [180, 0])
  })

  it('a 100% bonus is the time bonus plus the ratio bonuses even when over par', () => {
    const t = computeTally(fake({ finishTic: 200 * TIC_RATE, resolved: 3, problemsTotal: 3, gpus: 2, gpusTotal: 3, secretsFound: 1, secretsTotal: 1 }))
    assert.deepEqual([t.timeBonus, t.resolvedBonus, t.gpuPct, t.gpuBonus, t.secretBonus, t.bonus], [0, 10000, 66, 0, 10000, 20000])
  })

  it('an empty category reads 100% and earns its bonus', () => {
    const t = computeTally(fake({ finishTic: 200 * TIC_RATE, gpus: 0, gpusTotal: 0 }))
    assert.deepEqual([t.gpuPct, t.gpuBonus], [100, 10000])
  })

  it('flipping DEPLOY sets the tally on the game and adds the bonus to the score', () => {
    const g = gameOf(['#####E#####', '#.........#', '#.>.......#', '###########'])
    g.player.x = 5.5
    g.player.y = 1.5
    g.player.angle = -Math.PI / 2
    run(g, 70)
    g.score = 300
    stepTic(g, input({ use: true }))
    assert.equal(g.phase, 'complete')
    assert.ok(g.tally)
    assert.equal(g.tally.seconds, g.finishTic / TIC_RATE)
    assert.equal(g.tally.timeBonus, Math.floor(180 - g.tally.seconds) * 500)
    assert.equal(g.score, 300 + g.tally.bonus)
  })
})

describe('formatTime', () => {
  it('shows m:ss, rounded up', () => {
    assert.equal(formatTime(161), '2:41')
    assert.equal(formatTime(160.2), '2:41')
    assert.equal(formatTime(180), '3:00')
    assert.equal(formatTime(180.01), '3:01')
    assert.equal(formatTime(-5), '0:00')
    assert.equal(formatTime(NaN), '0:00')
  })
})

describe('ratingFor', () => {
  const base = { timeSeconds: 100, parSeconds: 180, resolvedPct: 100, gpuPct: 100, secretPct: 100 }
  it('picks the line from the tally percentages and the unrounded time', () => {
    assert.equal(ratingFor(base), 'Perfect. Nothing left to review.')
    assert.equal(ratingFor({ ...base, secretPct: 50 }), 'Under par. Standup will be short.')
    assert.equal(ratingFor({ ...base, timeSeconds: 180.5 }), 'Over par. The estimate was optimistic.')
    assert.equal(ratingFor({ ...base, timeSeconds: 180 }), 'Perfect. Nothing left to review.')
    assert.equal(ratingFor({ ...base, timeSeconds: 180, secretPct: 50 }), 'On par. Exactly as estimated.')
    assert.equal(ratingFor({ ...base, timeSeconds: 179.5, secretPct: 50 }), 'On par. Exactly as estimated.')
    assert.equal(ratingFor({ ...base, timeSeconds: 179, secretPct: 50 }), 'Under par. Standup will be short.')
  })
  it('2 of 3 is not 100%, so no Perfect', () => {
    assert.equal(ratingFor({ ...base, resolvedPct: percent(2, 3) }), 'Under par. Standup will be short.')
  })
})
