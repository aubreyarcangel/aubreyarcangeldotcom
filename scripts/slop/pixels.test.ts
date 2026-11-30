import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SCREEN_H, SCREEN_W } from '../../src/apps/slop/art.ts'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { newGame } from '../../src/apps/slop/rules.ts'
import { getSprites } from '../../src/apps/slop/sprites.ts'
import { createViewUi, buildExtras } from '../../src/apps/slop/view.ts'
import { hurtFlashOf, matchHurtTint, matchMessage, matchSprite, matchTool, paintLocal, SCENE_BOTTOM, SCENE_TOP, surfaceOf, toolFrames, viewSprites } from './pixels.ts'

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

describe('tinted frames', () => {
  const tint = { hurtFlash: 0.6, pickupFlash: 0.5 }

  it('matches a sprite under the flashes only when painted with them', () => {
    const page = paintLocal(game, { sprites: [{ x: at.x, y: at.y, surface: problems.slop.stand }], ...tint })
    assert.equal(matchSprite(page, game, at, stand, tint).score, 1)
    assert.ok(matchSprite(page, game, at, stand).score < 0.5)
  })

  it('matches a held tool under the flashes only when painted with them', () => {
    const t = toolFrames('unittest')
    const page = paintLocal(game, { toolView: t.fire[1], toolBob: { x: 2, y: 5 }, ...tint })
    const got = matchTool(page, game, t.fire[1], tint)
    assert.equal(got.score, 1)
    assert.deepEqual([got.dx, got.dy], [2, 5])
    assert.ok(matchTool(page, game, t.fire[1]).score < 0.5)
  })
})

describe('matchTool', () => {
  it('finds the fire frame at its bob offset, and not the idle frame', () => {
    const t = toolFrames('unittest')
    const page = paintLocal(game, { toolView: t.fire[1], toolBob: { x: 4, y: 3 } })
    const fire = matchTool(page, game, t.fire[1])
    assert.equal(fire.score, 1)
    assert.deepEqual([fire.dx, fire.dy], [4, 3])
    assert.ok(matchTool(page, game, t.idle).score < 0.9)
    assert.ok(matchTool(paintLocal(game), game, t.fire[1]).score < 0.2)
  })
})

describe('hurtFlashOf', () => {
  it('is what view.ts hands the painter', () => {
    const g = newGame(LEVEL1, { seed: 1 })
    for (const damageFlash of [0, 3, 12, 30, 60]) {
      g.player.damageFlash = damageFlash
      assert.equal(hurtFlashOf(damageFlash), buildExtras(g, createViewUi()).hurtFlash)
    }
  })
})

describe('matchHurtTint', () => {
  // A problem standing in the aisle, as the page draws every sprite of the state.
  const near = newGame(LEVEL1, { seed: 1 })
  Object.assign(near.player, { x: 3.5, y: 48.5, angle: 0 })
  Object.assign(near.actors[0], { x: at.x, y: at.y, state: 'stand', frame: 0, kind: 'slop' })
  const flash = hurtFlashOf(20)

  it('sees the hurt tint exactly, not the pickup tint or none', () => {
    const page = paintLocal(near, { sprites: viewSprites(near), hurtFlash: flash })
    const hit = matchHurtTint(page, near, flash)
    assert.ok(hit.pixels > 1000, `${hit.pixels} pixels`)
    assert.equal(hit.score, 1)
    assert.equal(hit.untinted, 0)
    const bare = matchHurtTint(paintLocal(near, { sprites: viewSprites(near) }), near, flash)
    assert.equal(bare.score, 0)
    assert.equal(bare.untinted, 1)
    assert.equal(matchHurtTint(paintLocal(near, { sprites: viewSprites(near), pickupFlash: 1 }), near, flash).score, 0)
  })

  it('judges a sprite against the frame with that sprite in it', () => {
    const sprite = viewSprites(near).find((s) => s.x === at.x && s.y === at.y)
    assert.ok(sprite)
    const page = paintLocal(near, { sprites: viewSprites(near), hurtFlash: flash })
    // The tint fully accounts for the sprite's pixels too, which a frame without sprites cannot.
    assert.equal(matchHurtTint(page, near, flash).score, 1)
    assert.ok(matchHurtTint(paintLocal(near, { hurtFlash: flash }), near, flash).score < 0.99)
  })

  it('knows the pickup flash that was up with it', () => {
    const page = paintLocal(near, { sprites: viewSprites(near), hurtFlash: flash, pickupFlash: 0.7 })
    assert.equal(matchHurtTint(page, near, flash, 0.7).score, 1)
    assert.ok(matchHurtTint(page, near, flash).score < 0.5)
  })
})

describe('the scene bounds', () => {
  it('clear the top HUD (both timers and a wide message) and the partner line', () => {
    const hud = { powerups: { skill: 0.9, sandbox: 0.9 }, message: 'COMPACTED CONTEXT: THE WINDOW WAS TOO SMALL FOR THIS ONE', partnerLine: 'Mind the cold aisle' }
    const full = paintLocal(game, { hud })
    const blank = paintLocal(game)
    let top = 0
    let bottom = 0
    for (let y = 0; y < SCENE_BOTTOM + 16; y++) {
      for (let x = 0; x < SCREEN_W; x++) {
        if (full.px[y * SCREEN_W + x] === blank.px[y * SCREEN_W + x]) continue
        if (y < SCENE_TOP) top = y
        else if (y >= SCENE_BOTTOM) bottom++
        else assert.fail(`HUD pixel inside the scene at ${x},${y}`)
      }
    }
    assert.ok(top >= 30, `the top HUD reaches row ${top}`)
    assert.ok(bottom > 0)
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
