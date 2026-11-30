import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type { SfxName, Sound } from './sound.ts'
import { startSession } from './session.ts'
import type { Session, SessionEnv } from './session.ts'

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
    setTally() {},
  } as unknown as SessionEnv
  return { env, played, session: () => sessionRef.current! }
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
