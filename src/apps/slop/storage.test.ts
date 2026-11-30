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
  assert.deepEqual(loadRecords(fake()), { best: 0, later: {}, furthestFloor: 0 })
})
test('corrupt data loads zeros', () => {
  assert.deepEqual(loadRecords(fake('{nope')), { best: 0, later: {}, furthestFloor: 0 })
  assert.deepEqual(loadRecords(fake('[1]')), { best: 0, later: {}, furthestFloor: 0 })
  assert.deepEqual(loadRecords(fake('{"best":"x"}')), { best: 0, later: {}, furthestFloor: 0 })
})
test('throwing storage never throws', () => {
  assert.deepEqual(loadRecords(throwing), { best: 0, later: {}, furthestFloor: 0 })
  assert.equal(saveRecords(500, 1, throwing).isNewBest, true)
})
test('new best then not a best', () => {
  const s = fake()
  assert.deepEqual(saveRecords(1000, 1, s), { best: 1000, isNewBest: true })
  assert.deepEqual(saveRecords(400, 1, s), { best: 1000, isNewBest: false })
  assert.deepEqual(loadRecords(s), { best: 1000, later: {}, furthestFloor: 1 })
})
test('furthest floor only goes up', () => {
  const s = fake()
  saveRecords(100, 3, s)
  saveRecords(50, 1, s)
  assert.equal(loadRecords(s).furthestFloor, 3)
  saveRecords(50, 4, s)
  assert.equal(loadRecords(s).furthestFloor, 4)
})
test('each floor keeps its own best; Floor 1 keeps the key it always had', () => {
  const s = fake('{"best":900,"furthestFloor":1}')
  assert.deepEqual(saveRecords(2500, 2, s), { best: 2500, isNewBest: true })
  assert.deepEqual(saveRecords(800, 1, s), { best: 900, isNewBest: false })
  assert.deepEqual(saveRecords(2000, 2, s), { best: 2500, isNewBest: false })
  assert.deepEqual(loadRecords(s), { best: 900, later: { 2: 2500 }, furthestFloor: 2 })
  assert.equal(JSON.parse(s.getItem()!).best, 900)
})
test('bad later-floor entries are dropped', () => {
  assert.deepEqual(loadRecords(fake('{"best":5,"later":{"2":"x","3":40,"1":99,"y":7}}')).later, { 3: 40 })
  assert.deepEqual(loadRecords(fake('{"later":[1,2]}')).later, {})
})
