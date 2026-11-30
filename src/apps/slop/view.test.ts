import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getArt } from './art.ts'
import { LEVEL1 } from './level1.ts'
import { idleInput, newGame, stepTic } from './rules.ts'
import { getSprites } from './sprites.ts'
import {
  GLANCE_HURT_TICS,
  HAPPY_FACE_TICS,
  HURT_FACE_TICS,
  PICKUP_FLASH_MS,
  buildExtras,
  chooseFace,
  createViewUi,
  decayFlash,
  nextToolSlot,
  noteEvents,
  resetViewUi,
} from './view.ts'

const fresh = () => ({ game: newGame(LEVEL1), ui: createViewUi(1) })

describe('buildExtras', () => {
  it('has a sprite for every problem and every active key or pickup', () => {
    const { game, ui } = fresh()
    const x = buildExtras(game, ui)
    const active = game.entities.filter((e) => e.active).length
    assert.equal(x.sprites.length, game.actors.length + active)
    const sp = getSprites()
    const a = game.actors[0]
    assert.equal(x.sprites[0].surface, sp.problems[a.kind].stand)
    assert.equal(x.sprites[0].x, a.x)
    const keyIndex = game.actors.length
    const k = game.entities[0]
    assert.equal(k.kind, 'key')
    if (k.kind === 'key') assert.equal(x.sprites[keyIndex].surface, getArt().keys[k.key])
  })

  it('maps problem states and dropped tokens to their frames', () => {
    const { game, ui } = fresh()
    const sp = getSprites()
    const a = game.actors[0]
    const set = sp.problems[a.kind]
    a.state = 'walk'
    a.frame = 2
    assert.equal(buildExtras(game, ui).sprites[0].surface, set.walk[2])
    a.state = 'attack'
    a.frame = 1
    assert.equal(buildExtras(game, ui).sprites[0].surface, set.attack[1])
    a.state = 'pain'
    let x = buildExtras(game, ui)
    assert.equal(x.sprites[0].surface, set.pain)
    assert.ok((x.sprites[0].flash ?? 0) > 0)
    a.state = 'resolving'
    a.frame = 2
    assert.equal(buildExtras(game, ui).sprites[0].surface, set.resolving[2])
    a.state = 'resolved'
    x = buildExtras(game, ui)
    assert.equal(x.sprites[0].surface, set.resolved)
    assert.equal(x.sprites[0].flash, 0)

    game.entities.push({ kind: 'pickup', item: 'tokens_drop', x: 3.5, y: 3.5, active: true, blocks: false })
    x = buildExtras(game, ui)
    assert.equal(x.sprites[x.sprites.length - 1].surface, sp.pickups.tokens_small)
  })

  it('skips taken pickups and reuses its objects', () => {
    const { game, ui } = fresh()
    const first = buildExtras(game, ui)
    const sprite0 = first.sprites[0]
    const before = first.sprites.length
    game.entities[1].active = false
    const second = buildExtras(game, ui)
    assert.equal(second, first)
    assert.equal(second.sprites[0], sprite0)
    assert.equal(second.hud, first.hud)
    assert.equal(second.sprites.length, before - 1)
  })

  it('shows the tool in hand, idle or mid-use, with its name', () => {
    const { game, ui } = fresh()
    const sp = getSprites()
    let x = buildExtras(game, ui)
    assert.equal(x.toolView, sp.tools.unittest.idle)
    assert.equal(x.hud.toolName, 'UNIT TEST')
    assert.equal(x.hud.activeTool, 1)
    assert.deepEqual([...x.hud.ownedTools], [true, true, false, false])
    game.player.toolFrame = 2
    x = buildExtras(game, ui)
    assert.equal(x.toolView, sp.tools.unittest.fire[2])
    game.player.tool = 'linter'
    game.player.toolFrame = -1
    x = buildExtras(game, ui)
    assert.equal(x.hud.toolName, 'LINTER')
    assert.equal(x.hud.toolIcon, sp.tools.linter.icon)
    assert.equal(x.hud.activeTool, 0)
  })

  it('bobs the tool only while moving', () => {
    const { game, ui } = fresh()
    const run = { ...idleInput(), forward: 1, run: true }
    let moved = false
    for (let i = 0; i < 40; i++) {
      stepTic(game, run)
      const b = buildExtras(game, ui).toolBob!
      if (b.x !== 0 || b.y !== 0) moved = true
    }
    assert.ok(moved)
    stepTic(game, idleInput())
    const b = buildExtras(game, ui).toolBob!
    assert.equal(b.x, 0)
    assert.equal(b.y, 0)
  })

  it('fills the HUD from the game', () => {
    const { game, ui } = fresh()
    game.score = 1234
    game.player.tokens = 17
    game.player.context = 64
    game.player.keys.approval = true
    game.player.skillTics = 1050
    game.message = 'GPU ACQUIRED'
    ui.partnerLine = 'READY WHEN YOU ARE'
    const h = buildExtras(game, ui).hud
    assert.equal(h.floor, 1)
    assert.equal(h.score, 1234)
    assert.equal(h.tokens, 17)
    assert.equal(h.context, 64)
    assert.equal(h.gpusTotal, game.gpusTotal)
    assert.equal(h.keys.approval, true)
    assert.equal(h.keys.api, false)
    assert.equal(h.powerups.skill, 0.5)
    assert.equal(h.powerups.sandbox, 0)
    assert.equal(h.message, 'GPU ACQUIRED')
    assert.equal(h.partnerLine, 'READY WHEN YOU ARE')
    game.message = ''
    assert.equal(buildExtras(game, ui).hud.message, null)
  })

  it('tints on damage and flashes on pickups, fading with time', () => {
    const { game, ui } = fresh()
    assert.equal(buildExtras(game, ui).hurtFlash, 0)
    game.player.damageFlash = 60
    assert.equal(buildExtras(game, ui).hurtFlash, 1)
    game.events.push({ type: 'pickup', item: 'gpu' })
    noteEvents(ui, game)
    assert.equal(buildExtras(game, ui).pickupFlash, 1)
    decayFlash(ui, PICKUP_FLASH_MS / 2)
    assert.equal(ui.pickupFlash, 0.5)
    decayFlash(ui, PICKUP_FLASH_MS)
    assert.equal(buildExtras(game, ui).pickupFlash, 0)
  })
})

describe('chooseFace', () => {
  const faces = getSprites().faces

  it('glances around slowly when nothing is happening', () => {
    const { game, ui } = fresh()
    const seen = new Set()
    for (let t = 0; t < 600; t += 10) {
      game.tic = t
      const f = chooseFace(game, ui)
      assert.ok(faces.normal.includes(f))
      seen.add(f)
    }
    assert.equal(seen.size, 3)
    game.tic = 0
    const a = chooseFace(game, ui)
    game.tic = 5
    assert.equal(chooseFace(game, ui), a)
  })

  it('winces after damage, then glances toward it', () => {
    const { game, ui } = fresh()
    game.tic = 1000
    game.player.hurtSide = -1
    game.events.push({ type: 'hurt', amount: 5, from: 0 })
    noteEvents(ui, game)
    assert.equal(chooseFace(game, ui), faces.hurt)
    game.tic += HURT_FACE_TICS
    assert.equal(chooseFace(game, ui), faces.normal[0])
    game.player.hurtSide = 1
    assert.equal(chooseFace(game, ui), faces.normal[2])
    game.tic = 1000 + GLANCE_HURT_TICS + 1
    assert.ok(faces.normal.includes(chooseFace(game, ui)))
  })

  it('looks worried under 25 context, happy after a resolve and on completion, blank at zero', () => {
    const { game, ui } = fresh()
    game.tic = 500
    game.player.context = 24
    assert.equal(chooseFace(game, ui), faces.low)
    game.player.context = 80
    game.events.push({ type: 'resolved', kind: 'slop', actor: 0 })
    noteEvents(ui, game)
    assert.equal(chooseFace(game, ui), faces.happy)
    resetViewUi(ui)
    assert.notEqual(chooseFace(game, ui), faces.happy)
    game.phase = 'complete'
    assert.equal(chooseFace(game, ui), faces.happy)
    game.player.context = 0
    assert.equal(chooseFace(game, ui), faces.blank)
  })
})

describe('chooseFace as the floor gets cleaner', () => {
  const faces = getSprites().faces
  /** A game with `resolved` of 9 problems resolved, at a tic with nothing else going on. */
  const cleaned = (resolved: number) => {
    const { game, ui } = fresh()
    game.problemsTotal = 9
    game.resolved = resolved
    game.tic = 5000
    return { game, ui }
  }

  it('rests neutral, then pleased, then cheerful as more problems are resolved', () => {
    for (const [resolved, set] of [
      [0, faces.normal],
      [2, faces.normal],
      [3, faces.pleased],
      [5, faces.pleased],
      [6, faces.cheerful],
      [9, faces.cheerful],
    ] as const) {
      const { game, ui } = cleaned(resolved)
      assert.ok(set.includes(chooseFace(game, ui)), `${resolved}/9`)
      // It keeps glancing around at every level.
      const seen = new Set<unknown>()
      for (let t = 0; t < 600; t += 10) {
        game.tic = 5000 + t
        seen.add(chooseFace(game, ui))
      }
      assert.equal(seen.size, 3, `${resolved}/9 glances`)
      for (const f of seen) assert.ok(set.includes(f as never))
    }
  })

  it('the resting faces are all different pictures', () => {
    const all = [...faces.normal, ...faces.pleased, ...faces.cheerful, faces.happy]
    const keys = new Set(all.map((f) => f.px.join(',')))
    assert.equal(keys.size, all.length)
  })

  it('keeps the short reactions on top of a cheerful resting face', () => {
    const { game, ui } = cleaned(9)
    game.events.push({ type: 'hurt', amount: 5, from: 0 })
    noteEvents(ui, game)
    assert.equal(chooseFace(game, ui), faces.hurt)
    game.tic += HURT_FACE_TICS
    game.player.hurtSide = 1
    assert.equal(chooseFace(game, ui), faces.cheerful[2], 'glances toward the hit')
    game.player.context = 20
    assert.equal(chooseFace(game, ui), faces.low)
    game.player.context = 80
    game.events.length = 0
    game.events.push({ type: 'resolved', kind: 'slop', actor: 0 })
    noteEvents(ui, game)
    assert.equal(chooseFace(game, ui), faces.happy)
    game.tic += HAPPY_FACE_TICS
    game.player.hurtSide = 0
    game.tic += GLANCE_HURT_TICS
    assert.ok(faces.cheerful.includes(chooseFace(game, ui)), 'back to cheerful, not neutral')
  })
})

describe('nextToolSlot', () => {
  it('cycles through owned tools only', () => {
    const { game } = fresh()
    assert.equal(nextToolSlot(game), 1)
    game.player.tool = 'linter'
    assert.equal(nextToolSlot(game), 2)
    game.player.tools.verifier = true
    game.player.tool = 'unittest'
    assert.equal(nextToolSlot(game), 4)
    game.player.tool = 'verifier'
    assert.equal(nextToolSlot(game), 1)
  })
})
