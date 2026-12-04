import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { DIRS } from './rules.ts'
import { LEVEL1 } from './level1.ts'
import { LEVEL2 } from './level2.ts'
import { LEVEL3 } from './level3.ts'
import type { SfxName, Sound } from './sound.ts'
import { startSession } from './session.ts'
import type { Session, SessionEnv, TallyView } from './session.ts'
import { at } from './testkit.ts'

/** The DOM the session touches, faked: a focused root, a canvas, frames run by hand. */
function fakeEnv() {
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} })
  const root = { ...listeners(), contains: () => true, focus() {}, parentElement: null }
  const canvas = {
    ...listeners(),
    getContext: () => ({
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
    }),
  }
  const g = globalThis as Record<string, unknown>
  g.document = { ...listeners(), activeElement: null, hidden: false, pointerLockElement: null, exitPointerLock() {} }
  const frames: FrameRequestCallback[] = []
  g.requestAnimationFrame = (cb: FrameRequestCallback) => frames.push(cb)
  g.cancelAnimationFrame = () => {}

  const played: SfxName[] = []
  const sound: Sound = {
    enabled: () => true,
    toggle: () => true,
    unlock() {},
    play() {},
    playWhenReady: (name) => played.push(name),
    frame() {},
    stopAll() {},
    dispose() {},
  }
  const sessionRef: { current: Session | null } = { current: null }
  const tallies: (TallyView | null)[] = []
  const env = {
    id: 'slop',
    root,
    canvas,
    sound,
    subscribe: () => () => {},
    modalEvents: { ModalVisibilityChanged: 'v', MinimizeModal: 'm', RestoreModal: 'r' },
    sessionRef,
    touchRef: { current: false },
    unlockedAt: { current: 0 },
    setTally: (t: TallyView | null) => tallies.push(t),
  } as unknown as SessionEnv
  let now = 1000
  /** Run the frames queued so far, 50 ms apart. */
  const runFrames = (count = 2) => {
    for (let i = 0; i < count; i++) frames.splice(0).forEach((f) => f((now += 50)))
  }
  return { env, played, tallies, runFrames, session: () => sessionRef.current! }
}

/** Stand beside DEPLOY facing it, press Use, and let the frame loop see it. */
function deploy(env: ReturnType<typeof fakeEnv>) {
  const g = env.session().game
  const { x, y } = g.level.exit
  const [dx, dy] = DIRS.find(([dx, dy]) => !g.level.walls[(y + dy) * g.level.size + x + dx])!
  g.actors = []
  at(g, x + dx + 0.5, y + dy + 0.5, (Math.atan2(-dy, -dx) * 180) / Math.PI)
  env.session().useQueued = true
  env.runFrames()
  assert.equal(g.phase, 'complete')
}

describe('session start sound', () => {
  let stop: (() => void) | null = null
  let env: ReturnType<typeof fakeEnv>
  beforeEach(() => {
    env = fakeEnv()
    stop = startSession(env.env)
  })
  afterEach(() => {
    stop?.()
    const g = globalThis as Record<string, unknown>
    delete g.document
    delete g.requestAnimationFrame
    delete g.cancelAnimationFrame
  })

  it('leaving the title plays it, waiting for audio to start', () => {
    assert.deepEqual(env.played, [])
    env.session().advance()
    assert.equal(env.session().mode, 'game')
    assert.deepEqual(env.played, ['menuStart'])
  })
  it('retrying after the context window is exceeded plays it', () => {
    const s = env.session()
    s.advance()
    s.game.phase = 'exceeded'
    s.exceededAt = -Infinity
    s.advance()
    assert.equal(s.game.phase, 'playing')
    assert.deepEqual(env.played, ['menuStart', 'menuStart'])
  })
  it("the tally's Retry Floor plays it", () => {
    env.session().retry()
    assert.deepEqual(env.played, ['menuStart'])
  })
})

describe('session floors', () => {
  let stop: (() => void) | null = null
  let env: ReturnType<typeof fakeEnv>
  beforeEach(() => {
    env = fakeEnv()
    stop = startSession(env.env)
    env.session().advance()
  })
  afterEach(() => {
    stop?.()
    const g = globalThis as Record<string, unknown>
    delete g.document
    delete g.requestAnimationFrame
    delete g.cancelAnimationFrame
  })

  it("Floor 1's tally offers Next Floor and shows its own model line", () => {
    assert.equal(env.session().game.source, LEVEL1)
    deploy(env)
    const t = env.tallies.at(-1)!
    assert.deepEqual([t.floor, t.floorName, t.hasNextFloor, t.model], [1, 'The Harness', true, 'MODEL: NUMBER ONE THIS WEEK'])
  })

  it('Next Floor starts Floor 2 with the loadout carried over', () => {
    const s = env.session()
    s.game.player.tokens = 33
    s.game.player.context = 20
    deploy(env)
    const score = s.game.score
    s.next()
    assert.deepEqual([s.floor, s.ui.floor, s.tallyOpen, s.game.phase], [2, 2, false, 'playing'])
    assert.equal(s.game.source, LEVEL2)
    assert.deepEqual([s.game.score, s.game.player.tokens, s.game.player.context], [score, 33, 50])
    assert.deepEqual(env.played.at(-1), 'menuStart')
  })

  it("Floor 2's tally offers Next Floor; Retry Floor restarts Floor 2 as it began", () => {
    const s = env.session()
    deploy(env)
    s.next()
    const start = structuredClone(s.game.floorStart)
    s.game.player.tokens = 0
    deploy(env)
    const t = env.tallies.at(-1)!
    assert.deepEqual([t.floor, t.floorName, t.hasNextFloor, t.model], [2, 'The Software Factory', true, 'MODEL: NEW, IMPROVED, BETA'])
    s.retry()
    assert.deepEqual([s.floor, s.tallyOpen, s.game.phase], [2, false, 'playing'])
    assert.equal(s.game.source, LEVEL2)
    assert.deepEqual([s.game.score, s.game.player.tokens], [start.score, start.tokens])
  })

  it("Floor 3 follows Floor 2, and its tally, the last, has no Next Floor", () => {
    const s = env.session()
    deploy(env)
    s.next()
    deploy(env)
    s.next()
    assert.deepEqual([s.floor, s.game.phase], [3, 'playing'])
    assert.equal(s.game.source, LEVEL3)
    deploy(env)
    const t = env.tallies.at(-1)!
    assert.deepEqual([t.floor, t.floorName, t.hasNextFloor, t.model], [3, 'Production', false, 'MODEL: STILL NUMBER ONE'])
  })

  it('Next Floor does nothing on the last floor', () => {
    const s = env.session()
    for (let k = 0; k < 3; k++) {
      deploy(env)
      s.next()
    }
    assert.deepEqual([s.floor, s.game.phase], [3, 'complete'])
  })
})
