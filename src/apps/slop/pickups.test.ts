import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hurtPlayer, POWERUP_TICS, SKILL_SPEED, WALK_FORWARD } from './rules.ts'
import type { Game, PickupKind } from './rules.ts'
import { at, eventsOf, gameOf, run } from './testkit.ts'

/** A room with item `c` one tile east of the start, and a slop far off to the east. */
const room = (c: string) => ['#############E#', '#.............#', `#.>${c}..........#`, '#............s#', '###############']
/** Walk onto the item; true if it was taken. */
function walkOn(g: Game, item: PickupKind): boolean {
  g.actors[0].reaction = 1e9 // keep the slop standing
  run(g, 12, { forward: 1 })
  const e = g.entities.find((x) => x.kind === 'pickup' && x.item === item)!
  return !e.active
}

describe('pickups', () => {
  it('tokens: +8, capped at 99, left on the floor when full', () => {
    let g = gameOf(room('t'))
    assert.equal(walkOn(g, 'tokens'), true)
    assert.equal(g.player.tokens, 16)
    assert.equal(g.message, '+8 TOKENS')
    assert.deepEqual(eventsOf(g, 'pickup'), [{ type: 'pickup', item: 'tokens' }])
    g = gameOf(room('t'))
    g.player.tokens = 95
    assert.equal(walkOn(g, 'tokens'), true)
    assert.equal(g.player.tokens, 99)
    assert.equal(g.message, '+4 TOKENS')
    g = gameOf(room('t'))
    g.player.tokens = 99
    assert.equal(walkOn(g, 'tokens'), false)
    assert.equal(g.message, '')
  })

  it('dropped tokens: +4', () => {
    const g = gameOf(room('.'))
    g.entities.push({ kind: 'pickup', item: 'tokens_drop', x: 3.5, y: 2.5, active: true, blocks: false })
    assert.equal(walkOn(g, 'tokens_drop'), true)
    assert.equal(g.player.tokens, 12)
  })

  it('context: +20%, capped, left on the floor when full', () => {
    let g = gameOf(room('c'))
    assert.equal(walkOn(g, 'context'), false)
    g = gameOf(room('c'))
    g.player.context = 50
    assert.equal(walkOn(g, 'context'), true)
    assert.equal(g.player.context, 70)
    assert.equal(g.message, 'CONTEXT +20%')
    g = gameOf(room('c'))
    g.player.context = 90
    walkOn(g, 'context')
    assert.equal(g.player.context, 100)
    assert.equal(g.message, 'CONTEXT +10%')
  })

  it('compaction: back to 100%, left on the floor when full', () => {
    let g = gameOf(room('z'))
    assert.equal(walkOn(g, 'compaction'), false)
    g = gameOf(room('z'))
    g.player.context = 7
    assert.equal(walkOn(g, 'compaction'), true)
    assert.equal(g.player.context, 100)
    assert.equal(g.message, 'COMPACTED. CONTEXT RESTORED')
  })

  it('GPU: counts toward the ratio and scores 100; floppy backup scores 500', () => {
    let g = gameOf(room('g'))
    assert.equal(g.gpusTotal, 1)
    walkOn(g, 'gpu')
    assert.deepEqual([g.gpus, g.score, g.message], [1, 100, 'GPU ACQUIRED'])
    g = gameOf(room('f'))
    walkOn(g, 'floppy')
    assert.deepEqual([g.score, g.message], [500, 'BACKUP FOUND +500'])
  })

  it('SKILL.md: 1.3x movement for 30 s, then back to normal', () => {
    const g = gameOf(room('m'))
    walkOn(g, 'skill')
    assert.equal(g.message, 'SKILL.MD LOADED: FASTER')
    assert.ok(g.player.skillTics > POWERUP_TICS - 12 && g.player.skillTics <= POWERUP_TICS)
    at(g, 4.5, 2.5, 0)
    run(g, 1, { forward: 1 })
    assert.ok(Math.abs(g.player.x - 4.5 - WALK_FORWARD * SKILL_SPEED) < 1e-9)
    run(g, g.player.skillTics - 1)
    assert.equal(g.player.skillTics, 1)
    run(g, 1)
    assert.equal(g.player.skillTics, 0)
    assert.deepEqual(eventsOf(g, 'powerupEnded'), [{ type: 'powerupEnded', item: 'skill' }])
    at(g, 4.5, 2.5, 0)
    run(g, 1, { forward: 1 })
    assert.ok(Math.abs(g.player.x - 4.5 - WALK_FORWARD) < 1e-9)
  })

  it('sandbox: halves context lost for 30 s', () => {
    const g = gameOf(room('b'))
    walkOn(g, 'sandbox')
    assert.equal(g.message, 'SANDBOX ON: PROTECTED')
    hurtPlayer(g, 21, g.actors[0])
    assert.equal(g.player.context, 90)
    run(g, POWERUP_TICS)
    assert.equal(g.player.sandboxTics, 0)
    hurtPlayer(g, 21, g.actors[0])
    assert.equal(g.player.context, 69)
  })
})

describe('context already full', () => {
  it('says so when walking onto a context or compaction pickup at 100%, once per visit', () => {
    for (const c of ['c', 'z']) {
      const g = gameOf(room(c))
      g.actors[0].reaction = 1e9
      run(g, 12, { forward: 1 }) // onto the item at (3,2)
      assert.equal(Math.floor(g.player.x), 3)
      assert.equal(g.message, 'CONTEXT ALREADY FULL')
      assert.equal(g.entities[0].active, true, 'the pickup stays on the floor')
      // Standing on it, the message runs out and does not come back.
      g.message = ''
      run(g, 200)
      assert.equal(g.message, '')
      // Step off and back on: once more.
      run(g, 14, { forward: -1 })
      assert.equal(Math.floor(g.player.x), 2)
      run(g, 14, { forward: 1 })
      assert.equal(Math.floor(g.player.x), 3)
      assert.equal(g.message, 'CONTEXT ALREADY FULL')
    }
  })

  it('stays quiet for other pickups left on the floor', () => {
    const g = gameOf(room('t'))
    g.player.tokens = 99
    g.actors[0].reaction = 1e9
    run(g, 12, { forward: 1 })
    assert.equal(g.message, '')
  })
})

describe('context', () => {
  it('warns once when crossing below 25%', () => {
    const g = gameOf(room('.'))
    g.player.context = 30
    hurtPlayer(g, 4, g.actors[0])
    assert.equal(g.message, '')
    hurtPlayer(g, 4, g.actors[0])
    assert.equal(g.message, 'LOW CONTEXT')
    g.message = ''
    hurtPlayer(g, 4, g.actors[0])
    assert.equal(g.message, '')
  })

  it('flashes, and remembers which side the hit came from', () => {
    const g = gameOf(room('.'))
    at(g, 6.5, 2.5, 0) // facing east; the slop is to the south-east
    g.actors[0].x = 6.5
    g.actors[0].y = 3.5 // due south: to the player's right
    hurtPlayer(g, 10, g.actors[0])
    assert.equal(g.player.damageFlash, 10)
    assert.equal(g.player.hurtSide, 1)
    assert.ok(Math.abs(g.player.hurtFrom - Math.PI / 2) < 1e-9)
    assert.deepEqual(eventsOf(g, 'hurt'), [{ type: 'hurt', amount: 10, from: g.player.hurtFrom }])
    run(g, 4)
    assert.equal(g.player.damageFlash, 6)
  })
})
