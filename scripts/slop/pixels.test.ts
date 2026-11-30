import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SCREEN_H, SCREEN_W } from '../../src/apps/slop/art.ts'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { newGame } from '../../src/apps/slop/rules.ts'
import { getSprites } from '../../src/apps/slop/sprites.ts'
import { matchHurtTint, matchMessage, matchSprite, matchTool, paintLocal, surfaceOf, toolFrames } from './pixels.ts'

// The cold aisle runs east along rows 47-49 from x = 3.5 (as in frames.ts).
const game = newGame(LEVEL1, { seed: 1 })
game.player.x = 3.5
game.player.y = 48.5
game.player.angle = 0
const problems = getSprites().problems
const at = { x: 6.5, y: 47.3 }
const stand = [{ label: 'stand', surface: problems.slop.stand }]
const none = { skill: 0, sandbox: 0 }

describe('surfaceOf', () => {
  it('keeps canvas byte order and rejects a wrong size', () => {
    const bytes = new Uint8Array(SCREEN_W * SCREEN_H * 4)
    bytes.set([1, 2, 3, 255])
    assert.equal(surfaceOf(bytes).px[0], 0xff030201)
    assert.throws(() => surfaceOf(new Uint8Array(8)), /expected 320x200/)
  })
})

describe('matchSprite', () => {
  it('scores a frame that has the sprite near 1 and one that lacks it near 0', () => {
    const drawn = matchSprite(paintLocal(game, { sprites: [{ x: at.x, y: at.y, surface: problems.slop.stand }] }), game, at, stand)
    assert.ok(drawn.pixels > 200, `${drawn.pixels} pixels`)
    assert.equal(drawn.score, 1)
    const missing = matchSprite(paintLocal(game), game, at, stand)
    assert.equal(missing.score, 0)
    assert.equal(missing.empty, 1)
  })

  it('tells the sprite frames apart and names the one drawn', () => {
    const page = paintLocal(game, { sprites: [{ x: at.x, y: at.y, surface: problems.slop.resolved }] })
    const all = [...stand, { label: 'resolved', surface: problems.slop.resolved }]
    assert.equal(matchSprite(page, game, at, all).label, 'resolved')
    assert.ok(matchSprite(page, game, at, stand).score < 0.8)
  })
})

describe('matchTool', () => {
  it('finds the fire frame at its bob offset, and not the idle frame', () => {
    const t = toolFrames('unittest')
    const page = paintLocal(game, { toolView: t.fire[1], toolBob: { x: 4, y: 3 } })
    const fire = matchTool(page, t.fire[1])
    assert.equal(fire.score, 1)
    assert.deepEqual([fire.dx, fire.dy], [4, 3])
    assert.ok(matchTool(page, t.idle).score < 0.9)
    assert.ok(matchTool(paintLocal(game), t.fire[1]).score < 0.2)
  })
})

describe('matchHurtTint', () => {
  it('sees the hurt tint, not the pickup tint or none', () => {
    assert.ok(matchHurtTint(paintLocal(game, { hurtFlash: 0.3 }), game).score > 0.9)
    assert.equal(matchHurtTint(paintLocal(game), game).score, 0)
    assert.equal(matchHurtTint(paintLocal(game, { pickupFlash: 1 }), game).score, 0)
  })
})

describe('matchMessage', () => {
  it('finds the message ink and not a blank row or other words', () => {
    const page = paintLocal(game, { hud: { message: '+25 TOKENS' } })
    const hit = matchMessage(page, game, '+25 TOKENS', none)
    assert.ok(hit.pixels > 20)
    assert.equal(hit.score, 1)
    assert.equal(matchMessage(paintLocal(game), game, '+25 TOKENS', none).score, 0)
    assert.ok(matchMessage(page, game, 'COMPACTED CONTEXT', none).score < 0.5)
  })
})
