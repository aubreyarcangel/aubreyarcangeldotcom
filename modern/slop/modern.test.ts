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

import { hint, report, broadcast, clearLog } from './log.ts'
import { sight } from './visibility.ts'
import { stepTic, idleInput } from './rules.ts'

it('reveals the cache route in order and keeps the original secret interaction', () => {
  const g = newGame(LEVEL1)
  const use = (x: number) => {
    g.player.x = x
    g.player.y = 52
    assert.ok(openLog(g))
  }
  use(8.5)
  assert.match(hint(g)!, /VERIFY/)
  use(4.5)
  assert.match(hint(g)!, /MATCH BADGE/)
  use(8.5)
  assert.match(hint(g)!, /CACHE ROUTE/)
  Object.assign(g.player, { x: 19.5, y: 53.5, angle: 0 })
  assert.match(hint(g)!, /EAST/)
  assert.equal(openLog(g), false)
  stepTic(g, { ...idleInput(), use: true })
  assert.ok(g.pushwall)
  report(g)
  assert.equal(hint(g), undefined)
  assert.match(broadcast(g)!, /Unlisted/)
  clearLog(g)
  assert.equal(broadcast(g), undefined)
})
it('includes the cold aisle in the 3D visibility mask only when its door opens', () => {
  const g = newGame(LEVEL1)
  const mask = new Uint8Array(g.level.walls.length)
  const index = (y: number) => y * g.level.size + 6
  sight(g, mask)
  assert.equal(mask[index(50)], 2)
  assert.equal(mask[index(48)], 0)
  g.doors[g.level.doorAt[index(50)]].steps = 64
  sight(g, mask)
  assert.equal(mask[index(48)], 2)
})
