import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatTime, percent, ratingFor } from './format.ts'
import { loadRecords, saveRecords } from './storage.ts'

const fake = (initial?: string) => {
  let v = initial
  return {
    getItem: () => v ?? null,
    setItem: (_k: string, x: string) => {
      v = x
    },
  }
}
const throwing = {
  getItem: (): string => {
    throw new Error('no')
  },
  setItem: (): void => {
    throw new Error('no')
  },
}

test('empty storage loads zeros', () => {
  assert.deepEqual(loadRecords(fake()), { best: 0, furthestFloor: 0 })
})
test('corrupt data loads zeros', () => {
  assert.deepEqual(loadRecords(fake('{nope')), { best: 0, furthestFloor: 0 })
  assert.deepEqual(loadRecords(fake('[1]')), { best: 0, furthestFloor: 0 })
  assert.deepEqual(loadRecords(fake('{"best":"x"}')), { best: 0, furthestFloor: 0 })
})
test('throwing storage never throws', () => {
  assert.deepEqual(loadRecords(throwing), { best: 0, furthestFloor: 0 })
  assert.equal(saveRecords(500, 1, throwing).isNewBest, true)
})
test('new best then not a best', () => {
  const s = fake()
  assert.deepEqual(saveRecords(1000, 1, s), { best: 1000, furthestFloor: 1, isNewBest: true })
  assert.deepEqual(saveRecords(400, 1, s), { best: 1000, furthestFloor: 1, isNewBest: false })
  assert.deepEqual(loadRecords(s), { best: 1000, furthestFloor: 1 })
})
test('furthest floor only goes up', () => {
  const s = fake()
  saveRecords(100, 3, s)
  assert.equal(saveRecords(50, 1, s).furthestFloor, 3)
  assert.equal(saveRecords(50, 4, s).furthestFloor, 4)
})
test('formatTime', () => {
  assert.equal(formatTime(161), '2:41')
  assert.equal(formatTime(180), '3:00')
  assert.equal(formatTime(-5), '0:00')
  assert.equal(formatTime(NaN), '0:00')
})
test('percent', () => {
  assert.equal(percent(4, 5), 80)
  assert.equal(percent(1, 2), 50)
  assert.equal(percent(0, 0), 100)
  assert.equal(percent(9, 5), 100)
})
test('ratingFor', () => {
  const base = {
    timeSeconds: 100, parSeconds: 180, resolved: 3, resolvedTotal: 3,
    gpus: 5, gpusTotal: 5, secrets: 2, secretsTotal: 2,
  }
  assert.equal(ratingFor(base), 'Perfect. Nothing left to review.')
  assert.equal(ratingFor({ ...base, secrets: 1 }), 'Under par. Standup will be short.')
  assert.equal(ratingFor({ ...base, timeSeconds: 181 }), 'Over par. The estimate was optimistic.')
  assert.equal(ratingFor({ ...base, timeSeconds: 180 }), 'Perfect. Nothing left to review.')
  assert.equal(ratingFor({ ...base, timeSeconds: 180, secrets: 1 }), 'On par. Exactly as estimated.')
  assert.equal(ratingFor({ ...base, timeSeconds: 179, secrets: 1 }), 'Under par. Standup will be short.')
})
