import assert from 'node:assert/strict'
import { test } from 'node:test'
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
