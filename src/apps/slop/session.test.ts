import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { MSG } from './common.ts'
import { PARTNER_LINES } from './partner.ts'
import { DIRS } from './rules.ts'
import type { Game } from './rules.ts'
import { LEVEL1 } from './level1.ts'
import { LEVEL2 } from './level2.ts'
import { LEVEL3 } from './level3.ts'
import type { SfxName, Sound } from './sound.ts'
import { DEBUG_KEY, startSession } from './session.ts'
import type { Dialogs, Session, SessionDebug, SessionEnv } from './session.ts'
import { at } from './testkit.ts'

/** The DOM the session touches, faked: a focused root, a canvas, frames run by hand, a clock moved by hand. */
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
  const frames = new Map<number, FrameRequestCallback>()
  let frameId = 0
  g.requestAnimationFrame = (cb: FrameRequestCallback) => {
    frames.set(++frameId, cb)
    return frameId
  }
  g.cancelAnimationFrame = (id: number) => frames.delete(id)
  let now = 1000
  performance.now = () => now

  const played: SfxName[] = []
  let soundOn = false
  let toggles = 0
  const sound: Sound = {
    enabled: () => soundOn,
    toggle: () => {
      toggles++
      return (soundOn = !soundOn)
    },
    unlock() {},
    play() {},
    playWhenReady: (name) => played.push(name),
    frame() {},
    stopAll() {},
    dispose() {},
  }
  const sessionRef: { current: Session | null } = { current: null }
  const dialogs: Dialogs[] = []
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
    onDialogs: (d: Dialogs) => dialogs.push(d),
  } as unknown as SessionEnv
  return {
    env,
    played,
    dialogs,
    toggles: () => toggles,
    /** Run the frames queued so far, `ms` apart on the clock. */
    runFrames(count = 2, ms = 50) {
      for (let i = 0; i < count; i++) {
        const due = [...frames.values()]
        frames.clear()
        now += ms
        due.forEach((f) => f(now))
      }
    },
    session: () => sessionRef.current!,
    debug: () => (root as unknown as Record<string, SessionDebug>)[DEBUG_KEY],
  }
}
type Env = ReturnType<typeof fakeEnv>

/** Start a session on a fake page, and put the globals back after each test. */
function useSession(): () => Env {
  let stop: (() => void) | null = null
  let env: Env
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
    delete (performance as { now?: unknown }).now
  })
  return () => env
}

/** Stand beside DEPLOY facing it, with nothing else on the floor. */
function faceDeploy(env: Env) {
  const g = env.session().game
  const { x, y } = g.level.exit
  const [dx, dy] = DIRS.find(([dx, dy]) => !g.level.walls[(y + dy) * g.level.size + x + dx])!
  g.actors = []
  at(g, x + dx + 0.5, y + dy + 0.5, (Math.atan2(-dy, -dx) * 180) / Math.PI)
}

/** Stand beside DEPLOY, press Use, and let the frame loop see it. */
function deploy(env: Env) {
  faceDeploy(env)
  env.session().use()
  env.runFrames()
  assert.equal(env.session().game.phase, 'complete')
}

/** What an input can change in play. */
const TAU = 2 * Math.PI
const observe = (g: Game) => ({
  // The game keeps the angle in 0..2pi; faceDeploy may set it outside.
  angle: Number((((g.player.angle % TAU) + TAU) % TAU).toFixed(9)),
  tokens: g.player.tokens,
  /** The tool in hand is in use. */
  using: g.player.toolFrame >= 0,
  tool: g.player.tool,
  phase: g.phase,
})
type Seen = ReturnType<typeof observe>

/** Every game input, with what it does when it acts (beside DEPLOY, holding the Unit Test). */
const INTENTS: { name: string; act: (s: Session) => void; acted: (before: Seen, after: Seen) => boolean }[] = [
  { name: 'a held key', act: (s) => s.hold('ArrowRight', true), acted: (b, a) => a.angle !== b.angle },
  { name: 'a new touch on the pad', act: (s) => s.move(0, 1, false, true), acted: (b, a) => a.angle !== b.angle },
  { name: 'a click', act: (s) => void s.fire('mouse', true), acted: (b, a) => a.using || a.tokens < b.tokens },
  { name: 'CHECK', act: (s) => void s.fire('touch', true), acted: (b, a) => a.using || a.tokens < b.tokens },
  { name: 'Use', act: (s) => s.use(), acted: (b, a) => b.phase === 'playing' && a.phase === 'complete' },
  { name: 'a tool key', act: (s) => s.pickTool(1), acted: (b, a) => a.tool !== b.tool },
  { name: 'TOOL', act: (s) => s.nextTool(), acted: (b, a) => a.tool !== b.tool },
]
/** Start keys and taps: they only get past the gate. */
const GATE_ONLY = [...INTENTS, { name: 'a start key or tap', act: (s: Session) => s.press(), acted: () => false }]

describe('session start sound', () => {
  const env = useSession()

  it('leaving the title plays it, waiting for audio to start', () => {
    assert.deepEqual(env().played, [])
    env().session().press()
    assert.equal(env().session().screen, 'playing')
    assert.deepEqual(env().played, ['menuStart'])
  })
  it('retrying after the context window is exceeded plays it', () => {
    const s = env().session()
    s.press()
    s.game.phase = 'exceeded'
    s.press()
    assert.equal(s.game.phase, 'playing')
    assert.deepEqual(env().played, ['menuStart', 'menuStart'])
  })
  it("the tally's Retry Floor plays it", () => {
    env().session().retry()
    assert.deepEqual(env().played, ['menuStart'])
  })
})

describe('session gate: what each input may do', () => {
  const env = useSession()
  const start = () => {
    env().session().press()
    faceDeploy(env())
  }

  for (const { name, act, acted } of GATE_ONLY) {
    it(`${name} starts the game from the title, and does nothing else`, () => {
      const s = env().session()
      const before = observe(s.game)
      act(s)
      assert.equal(s.screen, 'playing')
      env().runFrames()
      assert.equal(acted(before, observe(s.game)), false)
      assert.deepEqual(env().played, ['menuStart'])
    })
    it(`${name} retries after the context window is exceeded`, () => {
      const s = env().session()
      s.press()
      s.game.phase = 'exceeded'
      act(s)
      assert.equal(s.screen, 'playing')
      assert.deepEqual(env().played, ['menuStart', 'menuStart'])
    })
    it(`${name} resumes from a pause without also acting`, () => {
      start()
      const s = env().session()
      s.pause()
      assert.equal(s.screen, 'paused')
      const before = observe(s.game)
      act(s)
      assert.equal(s.screen, 'playing')
      env().runFrames()
      assert.equal(acted(before, observe(s.game)), false)
    })
    it(`${name} is ignored while help is up, on the title and in play`, () => {
      const s = env().session()
      s.openHelp()
      act(s)
      assert.equal(s.screen, 'title')
      s.closeHelp()
      start()
      s.openHelp()
      const before = observe(s.game)
      act(s)
      s.closeHelp()
      env().runFrames()
      assert.equal(acted(before, observe(s.game)), false)
    })
    it(`${name} is ignored while the tally is up`, () => {
      start()
      deploy(env())
      const s = env().session()
      const before = observe(s.game)
      act(s)
      env().runFrames()
      assert.deepEqual([s.screen, s.tallyOpen], ['complete', true])
      assert.deepEqual(observe(s.game), before)
    })
  }

  for (const { name, act, acted } of INTENTS) {
    it(`${name} acts in play`, () => {
      start()
      const s = env().session()
      const before = observe(s.game)
      act(s)
      env().runFrames()
      assert.equal(acted(before, observe(s.game)), true)
    })
  }

  it('a thumb already on the pad moves in play, but does not start, retry or resume', () => {
    const s = env().session()
    s.move(0, 1, false)
    assert.equal(s.screen, 'title')
    s.press()
    const before = observe(s.game)
    s.move(0, 1, false)
    env().runFrames()
    assert.notEqual(observe(s.game).angle, before.angle)
    s.pause()
    s.move(0, 1, false)
    assert.equal(s.screen, 'paused')
    s.press()
    s.game.phase = 'exceeded'
    s.move(0, 1, false)
    assert.equal(s.screen, 'exceeded')
  })
  it('a mouse button other than the left resumes from a pause, but does not leave the title', () => {
    const s = env().session()
    s.press(false)
    assert.equal(s.screen, 'title')
    s.press()
    s.pause()
    s.press(false)
    assert.equal(s.screen, 'playing')
  })
  it('a click fires only in play, and says so', () => {
    const s = env().session()
    assert.equal(s.fire('mouse', true), false)
    assert.equal(s.fire('mouse', true), true)
  })
  it('letting go of the pad, a key or CHECK stops it', () => {
    start()
    const s = env().session()
    s.move(0, 1, false)
    s.hold('ArrowLeft', true)
    s.fire('touch', true)
    env().runFrames()
    s.move(0, 0, false)
    s.hold('ArrowLeft', false)
    s.fire('touch', false)
    env().runFrames(1)
    const before = observe(s.game)
    env().runFrames(40)
    assert.equal(observe(s.game).angle, before.angle)
    assert.ok(observe(s.game).tokens >= before.tokens - 1, 'CHECK let go: at most the use under way finishes')
  })
})

describe('session sound, help and pause', () => {
  const env = useSession()

  it('sound turns on and off on the title, and in play says so', () => {
    const s = env().session()
    s.toggleSound()
    assert.equal(env().toggles(), 1)
    s.press()
    s.toggleSound()
    assert.equal(s.game.message, MSG.soundOff)
  })
  it('sound does nothing while the tally or help is up', () => {
    const s = env().session()
    s.press()
    s.openHelp()
    s.toggleSound()
    s.closeHelp()
    deploy(env())
    s.toggleSound()
    assert.equal(env().toggles(), 0)
  })
  it('help opens and closes, holds game time, and tells the shell', () => {
    const s = env().session()
    s.press()
    s.openHelp()
    assert.equal(s.helpOpen, true)
    assert.deepEqual(env().dialogs.at(-1), { tally: null, help: true })
    const tic = s.game.tic
    env().runFrames(5)
    assert.equal(s.game.tic, tic)
    s.closeHelp()
    assert.equal(s.helpOpen, false)
    assert.deepEqual(env().dialogs.at(-1), { tally: null, help: false })
    env().runFrames(5)
    assert.ok(s.game.tic > tic)
  })
  it('help does not open over the tally', () => {
    const s = env().session()
    s.press()
    deploy(env())
    s.openHelp()
    assert.equal(s.helpOpen, false)
    assert.equal(env().dialogs.at(-1)!.help, false)
  })
  it('the tally opens on DEPLOY and closes on Retry Floor, telling the shell', () => {
    const s = env().session()
    s.press()
    deploy(env())
    assert.equal(env().dialogs.at(-1)!.tally?.floor, 1)
    s.retry()
    assert.deepEqual([s.tallyOpen, env().dialogs.at(-1)!.tally], [false, null])
  })
  it('Esc pauses play and holds game time; a game input resumes it', () => {
    const s = env().session()
    s.pause()
    assert.equal(s.screen, 'title')
    s.press()
    s.pause()
    assert.equal(s.screen, 'paused')
    const tic = s.game.tic
    env().runFrames(5)
    assert.equal(s.game.tic, tic)
    s.press()
    assert.equal(s.screen, 'playing')
    env().runFrames(5)
    assert.ok(s.game.tic > tic)
  })
  it('the partner speaks up after 20 s without input, and any input restarts that clock', () => {
    const s = env().session()
    s.press()
    s.game.actors = []
    const idle = (): boolean => PARTNER_LINES.idle.includes(env().debug().ui.partnerLine ?? '')
    env().runFrames(15, 1000)
    s.press()
    env().runFrames(10, 1000)
    assert.equal(idle(), false)
    env().runFrames(12, 1000)
    assert.equal(idle(), true)
  })
})

describe('session floors', () => {
  const env = useSession()
  beforeEach(() => env().session().press())

  it("Floor 1's tally offers Next Floor and shows its own model line", () => {
    assert.equal(env().session().game.source, LEVEL1)
    deploy(env())
    const t = env().dialogs.at(-1)!.tally!
    assert.deepEqual([t.floor, t.floorName, t.hasNextFloor, t.model], [1, 'The Harness', true, 'MODEL: NUMBER ONE THIS WEEK'])
  })

  it('Next Floor starts Floor 2 with the loadout carried over', () => {
    const s = env().session()
    s.game.player.tokens = 33
    s.game.player.context = 20
    deploy(env())
    const score = s.game.score
    s.next()
    assert.deepEqual([s.floor, env().debug().ui.floor, s.tallyOpen, s.game.phase], [2, 2, false, 'playing'])
    assert.equal(s.game.source, LEVEL2)
    assert.deepEqual([s.game.score, s.game.player.tokens, s.game.player.context], [score, 33, 50])
    assert.deepEqual(env().played.at(-1), 'menuStart')
  })

  it("Floor 2's tally offers Next Floor; Retry Floor restarts Floor 2 as it began", () => {
    const s = env().session()
    deploy(env())
    s.next()
    const start = structuredClone(s.game.floorStart)
    s.game.player.tokens = 0
    deploy(env())
    const t = env().dialogs.at(-1)!.tally!
    assert.deepEqual([t.floor, t.floorName, t.hasNextFloor, t.model], [2, 'The Software Factory', true, 'MODEL: NEW, IMPROVED, BETA'])
    s.retry()
    assert.deepEqual([s.floor, s.tallyOpen, s.game.phase], [2, false, 'playing'])
    assert.equal(s.game.source, LEVEL2)
    assert.deepEqual([s.game.score, s.game.player.tokens], [start.score, start.tokens])
  })

  it("Floor 3 follows Floor 2, and its tally, the last, has no Next Floor", () => {
    const s = env().session()
    deploy(env())
    s.next()
    deploy(env())
    s.next()
    assert.deepEqual([s.floor, s.game.phase], [3, 'playing'])
    assert.equal(s.game.source, LEVEL3)
    deploy(env())
    const t = env().dialogs.at(-1)!.tally!
    assert.deepEqual([t.floor, t.floorName, t.hasNextFloor, t.model], [3, 'Production', false, 'MODEL: STILL NUMBER ONE'])
  })

  it('Next Floor does nothing on the last floor', () => {
    const s = env().session()
    for (let k = 0; k < 3; k++) {
      deploy(env())
      s.next()
    }
    assert.deepEqual([s.floor, s.game.phase], [3, 'complete'])
  })
})
