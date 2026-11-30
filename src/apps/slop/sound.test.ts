import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MSG } from './common.ts'
import { LEVEL1 } from './level1.ts'
import { createPartner, PARTNER_LINES } from './partner.ts'
import { newGame, stepTic } from './rules.ts'
import type { GameEvent } from './rules.ts'
import {
  MAX_CUES_PER_FRAME,
  MIN_GAIN,
  SFX_NAMES,
  SOUND_KEY,
  createSound,
  createSoundMapper,
  cuesFor,
  loadSoundOn,
  placeSound,
  saveSoundOn,
} from './sound.ts'
import type { PlayOpts, Scene, SfxName, SfxPlayer } from './sound.ts'
import { at, input } from './testkit.ts'

/**
 * Player at the center of tile (10, 10) facing east (angle 0); actor 0 next
 * to it, actor 1 far east, actor 2 south. Door 0 is tile (12, 10),
 * straight ahead: like `Level.doors`, door x and y are tile indexes.
 */
const scene = (): Scene => ({
  player: { x: 10.5, y: 10.5, angle: 0, context: 80 },
  actors: [
    { x: 11.5, y: 10.5 },
    { x: 40.5, y: 10.5 },
    { x: 10.5, y: 14.5 },
  ],
  doors: [{ x: 12, y: 10 }],
})
const names = (events: GameEvent[], s = scene()) => events.flatMap((e) => cuesFor(e, s).map((c) => c.name))

describe('event to effect', () => {
  it('gives each tool its own sound', () => {
    assert.deepEqual(
      names([
        { type: 'toolUsed', tool: 'linter' },
        { type: 'toolUsed', tool: 'unittest' },
        { type: 'toolUsed', tool: 'evals' },
        { type: 'toolUsed', tool: 'verifier' },
        { type: 'toolMissed', tool: 'linter' },
        { type: 'toolChanged', tool: 'evals' },
        { type: 'outOfTokens' },
      ]),
      ['useLinter', 'useUnitTest', 'useEvals', 'useVerifier', 'toolMiss', 'toolSwitch', 'outOfTokens'],
    )
  })

  it('keeps the hallucination silent when it notices the player', () => {
    assert.deepEqual(
      names([
        { type: 'alerted', kind: 'slop', actor: 0 },
        { type: 'alerted', kind: 'hallucination', actor: 0 },
        { type: 'alerted', kind: 'loop', actor: 0 },
      ]),
      ['slopAlert', 'loopAlert'],
    )
  })

  it('maps problem attacks, pain and resolution', () => {
    assert.deepEqual(
      names([
        { type: 'attack', kind: 'slop', actor: 0, hit: true },
        { type: 'attack', kind: 'hallucination', actor: 0, hit: false },
        { type: 'attack', kind: 'loop', actor: 0, hit: true },
        { type: 'pain', kind: 'slop', actor: 0 },
        { type: 'resolved', kind: 'loop', actor: 0 },
        { type: 'toolHit', tool: 'linter', kind: 'slop', actor: 0, amount: 5 },
      ]),
      ['slopAttack', 'hallucinationAttack', 'loopAttack', 'problemPain', 'problemResolved', 'toolHit'],
    )
  })

  it('maps every pickup class', () => {
    const items = ['tokens', 'tokens_drop', 'context', 'compaction', 'skill', 'sandbox', 'gpu', 'floppy', 'tool_evals', 'tool_verifier'] as const
    assert.deepEqual(names([...items.map((item) => ({ type: 'pickup', item }) as const), { type: 'key', key: 'api' }]), [
      'pickupTokens', 'pickupTokens', 'pickupContext', 'pickupCompaction', 'pickupSkill', 'pickupSandbox',
      'pickupGpu', 'pickupFloppy', 'pickupTool', 'pickupTool', 'pickupKey',
    ])
  })

  it('maps doors, the player and the floor ending', () => {
    assert.deepEqual(
      names([
        { type: 'door', door: 0, opening: true },
        { type: 'door', door: 0, opening: false },
        { type: 'locked', door: 0, key: 'approval' },
        { type: 'hurt', amount: 10, from: 0 },
        { type: 'powerupEnded', item: 'skill' },
        { type: 'exceeded' },
        { type: 'exit' },
      ]),
      ['doorOpen', 'doorClose', 'doorLocked', 'hurt', 'powerupEnd', 'contextExceeded', 'deploy', 'floorComplete'],
    )
  })

  it('plays the jingle after the DEPLOY switch', () => {
    const [sw, jingle] = cuesFor({ type: 'exit' }, scene())
    assert.equal(sw.delay ?? 0, 0)
    assert.ok((jingle.delay ?? 0) > 0.3)
  })

  it('handles secret and push-wall events', () => {
    const s = scene()
    assert.deepEqual(cuesFor({ type: 'secret' }, s).map((c) => c.name), ['secretFound'])
    const placed = cuesFor({ type: 'pushwall', x: 30, y: 10 }, s)
    assert.deepEqual(placed.map((c) => c.name), ['wallSlide'])
    assert.ok(placed[0].gain! < 1 && placed[0].gain! >= 0.4)
  })

  it('only names effects that exist', () => {
    const all: GameEvent[] = [
      { type: 'toolUsed', tool: 'linter' },
      { type: 'pickup', item: 'gpu' },
      { type: 'exit' },
      { type: 'alerted', kind: 'loop', actor: 2 },
    ]
    for (const n of names(all)) assert.ok(SFX_NAMES.includes(n), n)
  })
})

describe('placement', () => {
  it('is full gain up close and fades with distance', () => {
    const s = scene()
    assert.equal(placeSound(s, 11.5, 10.5).gain, 1)
    const mid = placeSound(s, 20.5, 10.5).gain
    const far = placeSound(s, 40.5, 10.5).gain
    assert.ok(mid < 1 && far < mid && far > 0)
  })

  it('pans to the side the sound is on', () => {
    const s = scene() // facing east; +y is to the right (as actors.ts hurtSide)
    assert.ok(placeSound(s, 10.5, 14.5).pan > 0.5)
    assert.ok(placeSound(s, 10.5, 6.5).pan < -0.5)
    assert.ok(Math.abs(placeSound(s, 15.5, 10.5).pan) < 0.01)
  })

  it('places door and push-wall sounds at the center of their tile', () => {
    const s = scene() // door 0 is tile (12, 10), straight ahead
    for (const c of [
      ...cuesFor({ type: 'door', door: 0, opening: true }, s),
      ...cuesFor({ type: 'pushwall', x: 12, y: 10 }, s),
    ])
      assert.ok(Math.abs(c.pan!) < 1e-9, `${c.name} pan ${c.pan}`)
    // A real level 1 door, heard from the tile in front of it, facing its center.
    const g = newGame(LEVEL1)
    const d = g.doors[0]
    const px = d.vertical ? d.x - 0.5 : d.x + 0.5
    const py = d.vertical ? d.y + 0.5 : d.y + 1.5
    at(g, px, py, (Math.atan2(d.y + 0.5 - py, d.x + 0.5 - px) * 180) / Math.PI)
    const [open] = cuesFor({ type: 'door', door: 0, opening: true }, g)
    assert.ok(Math.abs(open.pan!) < 1e-9, `level 1 door pan ${open.pan}`)
  })

  it('places problem sounds at the problem', () => {
    const near = cuesFor({ type: 'attack', kind: 'slop', actor: 0, hit: true }, scene())[0]
    const far = cuesFor({ type: 'attack', kind: 'slop', actor: 1, hit: true }, scene())[0]
    assert.equal(near.gain, 1)
    assert.ok(far.gain! < 0.3)
    const right = cuesFor({ type: 'attack', kind: 'slop', actor: 2, hit: true }, scene())[0]
    assert.ok(right.pan! > 0.5)
  })

  it('keeps the player own feedback audible', () => {
    const hit = cuesFor({ type: 'toolHit', tool: 'linter', kind: 'slop', actor: 1, amount: 1 }, scene())[0]
    assert.ok(hit.gain! >= 0.5)
    const done = cuesFor({ type: 'resolved', kind: 'slop', actor: 1 }, scene())[0]
    assert.ok(done.gain! >= 0.6)
  })
})

describe('mapper rate limits', () => {
  it('turns six problems noticing at once into one sound', () => {
    const m = createSoundMapper()
    const s = scene()
    const ev: GameEvent[] = Array.from({ length: 6 }, (_, i) => ({ type: 'alerted', kind: 'slop', actor: i % 3 }))
    const out = m.frame(ev, s, 80, 1000)
    assert.deepEqual(out.map((c) => c.name), ['slopAlert'])
    assert.equal(out[0].gain, 1) // the nearest one
    assert.deepEqual(m.frame(ev, s, 80, 1100), [])
    assert.equal(m.frame(ev, s, 80, 1500).length, 1)
  })

  it('caps effects per frame, loudest first', () => {
    const m = createSoundMapper()
    const ev: GameEvent[] = [
      { type: 'attack', kind: 'slop', actor: 1, hit: true },
      { type: 'toolUsed', tool: 'linter' },
      { type: 'pickup', item: 'gpu' },
      { type: 'pickup', item: 'context' },
      { type: 'door', door: 0, opening: true },
      { type: 'key', key: 'api' },
    ]
    const out = m.frame(ev, scene(), 80, 0)
    assert.equal(out.length, MAX_CUES_PER_FRAME)
    assert.ok(!out.some((c) => c.name === 'slopAttack'))
  })

  it('skips sounds too far away to hear', () => {
    const m = createSoundMapper()
    const s = scene()
    s.actors = [{ x: 500, y: 10 }]
    assert.deepEqual(m.frame([{ type: 'alerted', kind: 'slop', actor: 0 }], s, 80, 0), [])
  })

  it('allocates nothing on a quiet frame', () => {
    const m = createSoundMapper()
    const s = scene()
    const quiet = m.frame([], s, 80, 0)
    assert.equal(quiet.length, 0)
    assert.equal(m.frame([], s, 80, 16), quiet, 'the same empty list every time')
    assert.notEqual(m.frame([{ type: 'toolUsed', tool: 'linter' }], s, 80, 32), quiet)
  })

  it('warns once when context drops below the low mark', () => {
    const m = createSoundMapper()
    const s = scene()
    s.player.context = 20
    assert.deepEqual(m.frame([], s, 30, 0).map((c) => c.name), ['lowContext'])
    assert.deepEqual(m.frame([], s, 20, 5000), [])
    s.player.context = 0
    assert.deepEqual(m.frame([], s, 30, 9000), [])
  })
})

class FakePlayer implements SfxPlayer {
  played: [SfxName, PlayOpts | undefined][] = []
  unlocks = 0
  stops = 0
  disposed = 0
  play(name: SfxName, opts?: PlayOpts) {
    this.played.push([name, opts])
  }
  /** Audio runs at once, so a waiting call runs right away. */
  unlock(then?: () => void) {
    this.unlocks++
    then?.()
  }
  stopAll() {
    this.stops++
  }
  dispose() {
    this.disposed++
  }
}
const memStore = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('sound switch', () => {
  it('is off by default and touches no audio while off', () => {
    const p = new FakePlayer()
    const snd = createSound(p, memStore())
    assert.equal(snd.enabled(), false)
    snd.unlock()
    snd.play('menuStart')
    snd.frame([{ type: 'exit' }], scene(), 80, 0)
    assert.equal(p.unlocks, 0)
    assert.deepEqual(p.played, [])
  })

  it('toggles, saves the choice and plays mapped events', () => {
    const p = new FakePlayer()
    const store = memStore()
    const snd = createSound(p, store)
    assert.equal(snd.toggle(), true)
    assert.equal(store.m.get(SOUND_KEY), 'on')
    assert.equal(p.unlocks, 1)
    snd.frame([{ type: 'toolUsed', tool: 'verifier' }], scene(), 80, 0)
    assert.deepEqual(p.played.map(([n]) => n), ['toolSwitch', 'useVerifier'])
    assert.equal(snd.toggle(), false)
    assert.equal(store.m.get(SOUND_KEY), 'off')
    assert.equal(p.stops, 1)
    assert.equal(createSound(new FakePlayer(), store).enabled(), false)
  })

  it('remembers on, and survives broken storage', () => {
    assert.equal(loadSoundOn(memStore({ [SOUND_KEY]: 'on' })), true)
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    assert.equal(loadSoundOn(broken), false)
    assert.doesNotThrow(() => saveSoundOn(true, broken))
    assert.equal(loadSoundOn(undefined), false)
  })

  it('keeps its status messages in the MSG table', () => {
    assert.equal(MSG.soundOn, 'SOUND ON')
    assert.equal(MSG.soundOff, 'SOUND OFF')
  })
})

describe('secret walls in real play', () => {
  it('a level 1 push plays the wall slide (placed) and the secret chime, with the status line and partner cue', () => {
    const lv = LEVEL1
    assert.ok(lv.secrets.length > 0)
    for (const s of lv.secrets) {
      const g = newGame(lv)
      g.actors = []
      // Stand on the open side of the wall, facing it.
      const west = lv.walls[s.y * lv.size + s.x + 1] === 0
      at(g, west ? s.x + 1.5 : s.x - 0.5, s.y + 0.5, west ? 180 : 0)
      stepTic(g, input({ use: true }))
      const cues = createSoundMapper().frame(g.events, g, g.player.context, 0)
      const slide = cues.find((c) => c.name === 'wallSlide')
      assert.ok(slide, `wall slide at ${s.x},${s.y}`)
      assert.ok(slide.gain! >= MIN_GAIN && slide.gain! <= 1 && Number.isFinite(slide.pan), 'placed by distance')
      assert.ok(cues.some((c) => c.name === 'secretFound'), `secret chime at ${s.x},${s.y}`)
      assert.equal(g.message, MSG.secret)
      // Slop.tsx cues the partner once per 'secret' event.
      assert.equal(g.events.filter((e) => e.type === 'secret').length, 1)
      assert.ok(PARTNER_LINES.secret.includes(createPartner(1).cue('secret', 0)!))
    }
  })
})
