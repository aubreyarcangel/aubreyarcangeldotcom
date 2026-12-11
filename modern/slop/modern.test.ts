import { it } from 'node:test'
import assert from 'node:assert/strict'
import { names, accents, toolColors } from './atlas.ts'
import { TOOL_SLOTS } from './tools.ts'
import { PROBLEM_SPECS } from './actors.ts'
import { createSound, SOUND_KEY } from './sound.ts'
import { LEVEL1 } from './level1.ts'
import { newGame } from './rules.ts'

it('provides artwork and effect colors for every problem and device', () => {
  assert.deepEqual(names.slice().sort(), Object.keys(PROBLEM_SPECS).sort())
  assert.equal(accents.length, names.length)
  assert.equal(toolColors.length, TOOL_SLOTS.length)
})

it('starts the score on a fresh installation and respects a saved mute', () => {
  const records = new Map<string, string>()
  const store = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => {
      records.set(key, value)
    },
  }
  let frames = 0
  const player = {
    play() {},
    unlock() {},
    stopAll() {},
    dispose() {},
    score() {
      frames++
    },
  }
  const audio = createSound(player, store, true)
  const game = newGame(LEVEL1)
  audio.frame([], game, 100, 0)
  assert.equal(frames, 1)
  audio.toggle()
  assert.equal(records.get(SOUND_KEY), 'off')
  createSound(player, store, true).frame([], game, 100, 50)
  assert.equal(frames, 1)
})

import { FLOORS } from './floors.ts'
import { nearby, readLog, openLog } from './log.ts'
import { floorIndex } from './universe.ts'
it('leaves access doors alone and lets a player inspect each shift’s notice board', () => {
  FLOORS.forEach(({ level }, i) => {
    assert.equal(floorIndex(level.name), i)
    const g = newGame(level)
    g.player.y = [51.5, 50.5, 50.5][i]
    assert.equal(openLog(g), false)
    g.player.x -= 2
    assert.ok(nearby(g))
    assert.ok(openLog(g))
    assert.ok(readLog(g))
    g.tic += 420
    assert.equal(readLog(g), undefined)
  })
})
