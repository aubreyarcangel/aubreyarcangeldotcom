/// <reference lib="dom" />
// sfx.ts is typed against Web Audio, which comes with the DOM lib the test project leaves out.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { TestContext } from 'node:test'
import { createSfx, MAX_VOICES, WHEN_RUNNING_MS } from './sfx.ts'
import { SOUND_KEY, createSound } from './sound.ts'

// A stand-in for AudioContext: just enough of Web Audio for createSfx, and a
// record of what it was asked to do.

const param = () => ({
  value: 0,
  setValueAtTime() {},
  linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {},
})

class FakeNode {
  disconnected = 0
  /** Everything this node was connected to. */
  targets: unknown[] = []
  connect(to: unknown) {
    this.targets.push(to)
  }
  disconnect() {
    this.disconnected++
  }
}

class FakeSource extends FakeNode {
  frequency = param()
  type = ''
  buffer: unknown = null
  loop = false
  onended: (() => void) | null = null
  started: number[] = []
  /** Every stop() call's argument; `undefined` is a stop right now (a stolen or stopped voice). */
  stops: (number | undefined)[] = []
  start(t?: number) {
    this.started.push(t!)
  }
  stop(t?: number) {
    this.stops.push(t)
  }
  get cutShort() {
    return this.stops.includes(undefined)
  }
}

type State = 'suspended' | 'running' | 'interrupted' | 'closed'

class FakeContext {
  static made: FakeContext[] = []
  /** Make the next context's create<Name>() throw this many times (a Safari quirk stand-in). */
  static throwFrom: { method: string; times: number } | null = null
  /** `hangResumes` for each new context. */
  static hangFirst = 0
  state: State
  currentTime = 1
  sampleRate = 64
  destination = new FakeNode()
  sources: FakeSource[] = []
  nodes: FakeNode[] = []
  resumes = 0
  closes = 0
  /** This many coming resume() calls never settle, as on iOS when WebKit did not count the event as a gesture. */
  hangResumes = 0
  /** Settles the latest resume() that did not hang: the clock runs (or not, on failure). */
  settle: (ok: boolean) => void = () => {}
  private listeners: (() => void)[] = []

  constructor() {
    this.state = FakeContext.startRunning ? 'running' : 'suspended'
    this.hangResumes = FakeContext.hangFirst
    FakeContext.made.push(this)
  }
  static startRunning = true

  addEventListener(type: string, fn: () => void) {
    if (type === 'statechange') this.listeners.push(fn)
  }
  /** The browser (or the system) moves the context to `s`. */
  setState(s: State) {
    if (this.state === s) return
    this.state = s
    for (const fn of this.listeners) fn()
  }
  resume() {
    this.resumes++
    if (this.hangResumes > 0) {
      this.hangResumes--
      return new Promise<void>(() => {})
    }
    return new Promise<void>((resolve, reject) => {
      this.settle = (ok) => {
        if (ok) {
          this.setState('running')
          resolve()
        } else reject(new Error('not allowed'))
      }
    })
  }
  close() {
    this.closes++
    this.state = 'closed'
    return Promise.resolve()
  }
  private node<T extends FakeNode>(n: T): T {
    this.nodes.push(n)
    return n
  }
  private maybeThrow(method: string) {
    const t = FakeContext.throwFrom
    if (t && t.method === method && t.times > 0) {
      t.times--
      throw new Error(`${method} failed`)
    }
  }
  private source<T extends FakeSource>(s: T): T {
    this.sources.push(s)
    return this.node(s)
  }
  createGain() {
    return Object.assign(this.node(new FakeNode()), { gain: param() })
  }
  createBiquadFilter() {
    this.maybeThrow('createBiquadFilter')
    return Object.assign(this.node(new FakeNode()), { type: '', frequency: param(), Q: param() })
  }
  createWaveShaper() {
    return Object.assign(this.node(new FakeNode()), { curve: null, oversample: 'none' })
  }
  createStereoPanner() {
    return Object.assign(this.node(new FakeNode()), { pan: param() })
  }
  createOscillator() {
    return this.source(new FakeSource())
  }
  createBufferSource() {
    return this.source(new FakeSource())
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length)
    return { length, getChannelData: () => data }
  }
}

/** A player on fresh fake contexts that start in `start` state. */
function setUp(start: 'running' | 'suspended' = 'running') {
  FakeContext.made = []
  FakeContext.throwFrom = null
  FakeContext.hangFirst = 0
  FakeContext.startRunning = start === 'running'
  const sfx = createSfx(FakeContext as unknown as new () => AudioContext)
  const ctx = () => FakeContext.made.at(-1)!
  /** Play one effect; returns the sources it started. */
  const play = () => {
    const c = ctx()
    const before = c ? c.sources.length : 0
    sfx.play('toolHit')
    return c ? c.sources.slice(before) : []
  }
  return { sfx, ctx, play }
}

/** Let promise callbacks run (setImmediate, so it works with mocked setTimeout). */
const settled = () => new Promise((r) => setImmediate(r))
/**
 * Stand in for the browser's user activation for one test: `isActive` says
 * whether the event being handled counts as a gesture.
 */
function userActivation(t: TestContext): { isActive: boolean } {
  const act = { isActive: true }
  Object.defineProperty(navigator, 'userActivation', { value: act, configurable: true })
  t.after(() => {
    delete (navigator as { userActivation?: unknown }).userActivation
  })
  return act
}
/** Sources started by the effects, leaving out the one-sample silent warm-ups. */
const effectSources = (c: FakeContext) => c.sources.filter((s) => s.buffer === null || (s.buffer as { length: number }).length > 1)
const isWarmUp = (s: FakeSource) => s.buffer !== null && (s.buffer as { length: number }).length === 1

describe('sfx player', () => {
  it('makes no context and plays nothing before unlock()', () => {
    const { sfx, play } = setUp()
    assert.deepEqual(play(), [])
    assert.equal(FakeContext.made.length, 0)
    sfx.unlock()
    assert.equal(FakeContext.made.length, 1)
    assert.ok(play().length > 0)
  })

  it('schedules nothing while a resume() is pending against a stopped clock', async () => {
    const { sfx, ctx, play } = setUp('suspended')
    sfx.unlock()
    assert.equal(ctx().resumes, 1)
    assert.deepEqual(play(), [], 'nothing saved up while suspended')
    sfx.unlock()
    assert.equal(ctx().resumes, 2, 'every gesture asks again (resume() is idempotent)')
    assert.deepEqual(play(), [], 'still nothing saved up')
    ctx().settle(false)
    await settled()
    assert.deepEqual(play(), [], 'still suspended after a refused resume')
    sfx.unlock()
    assert.equal(ctx().resumes, 3, 'tries again on the next gesture')
    ctx().settle(true)
    await settled()
    const started = play()
    assert.ok(started.length > 0, 'plays once the clock runs')
    assert.ok(started.every((s) => s.started[0] >= ctx().currentTime))
  })

  it(`plays at most ${MAX_VOICES} effects at once, stopping the oldest for a new one`, () => {
    const { sfx, play } = setUp()
    sfx.unlock()
    const voices = Array.from({ length: MAX_VOICES }, play)
    assert.ok(voices.flat().every((s) => !s.cutShort))
    const extra = play()
    assert.ok(extra.length > 0)
    assert.ok(voices[0].every((s) => s.cutShort), 'the oldest stops')
    assert.ok(voices.slice(1).flat().every((s) => !s.cutShort), 'the rest play on')
    play()
    assert.ok(voices[1].every((s) => s.cutShort), 'then the next oldest')
  })

  it('frees a voice when it ends, so it no longer counts toward the cap', () => {
    const { sfx, ctx, play } = setUp()
    sfx.unlock()
    const nodesBefore = ctx().nodes.length
    const first = play()
    const firstNodes = ctx().nodes.slice(nodesBefore)
    const ender = first.find((s) => s.onended)
    assert.ok(ender, 'its last source reports the end')
    ender.onended!()
    assert.ok(firstNodes.every((n) => n.disconnected > 0), 'its nodes are disconnected')
    assert.ok(first.every((s) => s.onended === null))
    // A full set of new voices does not stop anything: the ended one is gone.
    const next = Array.from({ length: MAX_VOICES }, play)
    assert.ok(next.flat().every((s) => !s.cutShort))
  })

  it('stopAll() stops every voice', () => {
    const { sfx, play } = setUp()
    sfx.unlock()
    const voices = [play(), play()]
    sfx.stopAll()
    assert.ok(voices.flat().every((s) => s.cutShort))
  })

  it('dispose() closes the context, and a later unlock() makes a new one', () => {
    const { sfx, ctx, play } = setUp()
    sfx.unlock()
    const first = ctx()
    const voice = play()
    sfx.dispose()
    assert.equal(first.closes, 1)
    assert.ok(voice.every((s) => s.cutShort))
    const before = first.sources.length
    sfx.play('toolHit')
    assert.equal(first.sources.length, before, 'nothing plays after dispose')
    sfx.unlock()
    assert.equal(FakeContext.made.length, 2)
    assert.notEqual(ctx(), first)
    assert.ok(play().length > 0)
  })

  it('unlock() replaces a context the browser closed', () => {
    const { sfx, ctx, play } = setUp()
    sfx.unlock()
    const first = ctx()
    play()
    first.state = 'closed'
    sfx.unlock()
    assert.equal(FakeContext.made.length, 2)
    assert.notEqual(ctx(), first)
    assert.ok(play().length > 0)
  })

  it("a closed context's resume() settling late neither plays nor runs the new context's waiting call", async () => {
    const { sfx, ctx, play } = setUp('suspended')
    sfx.unlock()
    const first = ctx()
    first.state = 'closed'
    let ran = 0
    sfx.unlock(() => ran++)
    const second = ctx()
    assert.notEqual(second, first)
    assert.equal(second.resumes, 1)
    first.settle(true)
    await settled()
    assert.equal(ran, 0, 'the old context starting is not the new one starting')
    assert.deepEqual(play(), [], 'the new context is still suspended')
    second.settle(true)
    await settled()
    assert.equal(ran, 1)
  })
})

// iOS Safari: each of these is a way the game could stay silent for a whole session.
describe('sfx player on iOS-like contexts', () => {
  it('a resume() that never settles does not block the next gesture', async () => {
    const { sfx, ctx, play } = setUp('suspended')
    FakeContext.hangFirst = 1
    sfx.unlock() // WebKit did not count this event as a gesture: its resume() never settles
    const c = ctx()
    assert.equal(c.resumes, 1)
    sfx.unlock()
    assert.equal(c.resumes, 2, 'a later gesture asks again')
    c.settle(true)
    await settled()
    assert.ok(play().length > 0, 'and sound plays once that one is honored')
  })

  it('saved on, the first gesture (a pointerup) hangs, a later tap starts sound', async () => {
    FakeContext.made = []
    FakeContext.throwFrom = null
    FakeContext.startRunning = false
    FakeContext.hangFirst = 1
    const store = new Map([[SOUND_KEY, 'on']])
    const snd = createSound(createSfx(FakeContext as unknown as new () => AudioContext), {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
    })
    assert.equal(snd.enabled(), true)
    assert.equal(FakeContext.made.length, 0, 'no context before a gesture')
    snd.unlock() // the root's pointerup after reload: hangs
    const c = FakeContext.made[0]
    assert.equal(c.resumes, 1)
    snd.unlock() // touchend or click of the same tap, or the next tap
    assert.equal(c.resumes, 2)
    c.settle(true)
    await settled()
    const before = effectSources(c).length
    snd.play('toolHit')
    assert.ok(effectSources(c).length > before, 'sound plays')
    assert.equal(FakeContext.made.length, 1, 'one context')
  })

  it('an interrupted context (call, app switch) resumes on the next gesture, even if the first try hangs', async () => {
    const { sfx, ctx, play } = setUp('running')
    sfx.unlock()
    const c = ctx()
    assert.ok(play().length > 0)
    c.setState('interrupted')
    assert.deepEqual(play(), [], 'nothing piles up while interrupted')
    c.hangResumes = 1
    sfx.unlock()
    assert.equal(c.resumes, 1, 'the next gesture resumes')
    sfx.unlock()
    assert.equal(c.resumes, 2, 'and the one after, if that one hung')
    c.settle(true)
    await settled()
    assert.ok(play().length > 0)
  })

  it('starts a one-sample silent source inside the gesture while the context is not running', () => {
    const { sfx, ctx } = setUp('suspended')
    sfx.unlock()
    const warm = ctx().sources.filter(isWarmUp)
    assert.equal(warm.length, 1)
    assert.equal(warm[0].started.length, 1, 'started')
    assert.ok(warm[0].targets.includes(ctx().destination), 'straight to the output')
  })

  it('unlock(then) runs `then` once the context reports running, via statechange alone', () => {
    const { sfx, ctx } = setUp('suspended')
    let ran = 0
    sfx.unlock(() => ran++)
    const c = ctx()
    assert.equal(ran, 0, 'not while suspended')
    // Some WebKit versions start the clock without settling the resume() promise.
    c.setState('running')
    assert.equal(ran, 1)
    c.setState('suspended')
    c.setState('running')
    assert.equal(ran, 1, 'only once')
  })

  it('unlock(then) on a running context runs `then` right away', () => {
    const { sfx } = setUp('running')
    let ran = 0
    sfx.unlock(() => ran++)
    assert.equal(ran, 1)
  })

  it('a plain unlock() leaves a waiting `then` in place; a newer `then` replaces it', async () => {
    const { sfx, ctx } = setUp('suspended')
    const ran: string[] = []
    sfx.unlock(() => ran.push('a'))
    sfx.unlock()
    sfx.unlock(() => ran.push('b'))
    ctx().settle(true)
    await settled()
    assert.deepEqual(ran, ['b'])
  })

  it(`drops a waiting \`then\` if the context is not running within ${WHEN_RUNNING_MS} ms, and on dispose()`, (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { sfx, ctx } = setUp('suspended')
    let ran = 0
    sfx.unlock(() => ran++)
    t.mock.timers.tick(WHEN_RUNNING_MS + 1)
    ctx().setState('running')
    assert.equal(ran, 0, 'too late: dropped')
    ctx().setState('suspended')
    const c = ctx()
    sfx.unlock(() => ran++)
    sfx.dispose()
    c.setState('running')
    assert.equal(ran, 0, 'dispose() drops it too')
  })

  it('stopAll() stops what plays but keeps a waiting `then`, as a pause kicked by the same tap must not lose it', () => {
    const { sfx, ctx } = setUp('suspended')
    let ran = 0
    sfx.unlock(() => ran++)
    sfx.stopAll() // the window takes focus a moment after the tap: one kick while still paused
    ctx().setState('running')
    assert.equal(ran, 1)
  })

  /** createSound over createSfx over fresh fake contexts, sound saved as `saved`. */
  const soundOn = (saved: 'on' | 'off') => {
    FakeContext.made = []
    FakeContext.throwFrom = null
    FakeContext.hangFirst = 0
    FakeContext.startRunning = false
    const store = new Map<string, string>([[SOUND_KEY, saved]])
    return createSound(createSfx(FakeContext as unknown as new () => AudioContext), {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
    })
  }

  it('turning sound on plays its blip as soon as the context runs', async () => {
    const snd = soundOn('off')
    assert.equal(snd.toggle(), true)
    const c = FakeContext.made[0]
    assert.equal(effectSources(c).length, 0, 'not yet: the clock is stopped')
    c.settle(true)
    await settled()
    assert.ok(effectSources(c).length > 0, 'the blip plays once it runs')
  })

  it(`turning sound on drops the blip if the context is not running within ${WHEN_RUNNING_MS} ms, or if sound went off again`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const snd = soundOn('off')
    snd.toggle()
    const c = FakeContext.made[0]
    t.mock.timers.tick(WHEN_RUNNING_MS + 1)
    c.settle(true)
    await settled()
    assert.equal(effectSources(c).length, 0, 'a late blip would be a surprise: dropped')

    const snd2 = soundOn('off')
    snd2.toggle()
    snd2.toggle()
    const c2 = FakeContext.made[0]
    c2.settle(true)
    await settled()
    assert.equal(effectSources(c2).length, 0, 'off again before it ran: no blip')
  })

  it('saved on, the first tap that starts the game still plays its start sound once the context runs', async () => {
    const snd = soundOn('on')
    // The canvas pointerdown advances the title before the root's unlock runs.
    snd.playWhenReady('menuStart')
    const c = FakeContext.made[0]
    assert.ok(c, 'the start sound itself asks for audio')
    assert.equal(effectSources(c).length, 0, 'not yet: the clock is stopped')
    snd.unlock() // the root's own handlers for the same tap
    c.settle(true)
    await settled()
    assert.ok(effectSources(c).length > 0, 'the start sound plays once it runs')
  })

  it('playWhenReady() plays at once on a running context, and nothing while sound is off', async () => {
    const snd = soundOn('on')
    snd.unlock()
    const c = FakeContext.made[0]
    c.settle(true)
    await settled()
    const before = effectSources(c).length
    snd.playWhenReady('menuStart')
    assert.ok(effectSources(c).length > before, 'plays right away')
    const off = soundOn('off')
    off.playWhenReady('menuStart')
    assert.equal(FakeContext.made.length, 0, 'off: no context, no sound')
  })

  it('saved on, a phone tap that starts the game keeps its start sound for the touchend that starts audio', async (t) => {
    const act = userActivation(t)
    const snd = soundOn('on')
    act.isActive = false // a touch's pointerdown is not a gesture to the browser
    snd.playWhenReady('menuStart')
    assert.equal(FakeContext.made.length, 0, 'no audio outside a gesture')
    act.isActive = true // its touchend is
    snd.unlock()
    const c = FakeContext.made[0]
    assert.ok(c, 'the touchend makes the context')
    c.settle(true)
    await settled()
    assert.ok(effectSources(c).length > 0, 'the start sound plays once it runs')
  })

  it('unlock(then) on a running context runs `then` at once, even outside a gesture', async (t) => {
    const act = userActivation(t)
    const { sfx } = setUp('running')
    sfx.unlock()
    act.isActive = false // a key-up, such as the Space that presses Retry Floor
    let ran = 0
    sfx.unlock(() => ran++)
    assert.equal(ran, 1)
  })

  it('a later unlock() runs a waiting `then` on a context that started without an event or a settled resume()', () => {
    const { sfx, ctx } = setUp('suspended')
    let ran = 0
    sfx.unlock(() => ran++)
    const c = ctx()
    c.state = 'running' // no statechange, and the resume() promise never settles
    assert.equal(ran, 0)
    sfx.unlock()
    assert.equal(ran, 1)
  })

  it('an effect whose scheduling throws does not break later effects', () => {
    const { sfx, ctx, play } = setUp('running')
    sfx.unlock()
    const c = ctx()
    const nodesBefore = c.nodes.length
    // toolHit's second layer is filtered noise: its filter fails once.
    FakeContext.throwFrom = { method: 'createBiquadFilter', times: 1 }
    let bad: FakeSource[] = []
    assert.doesNotThrow(() => {
      bad = play()
    })
    assert.ok(bad.every((s) => s.cutShort || s.started.length === 0), 'nothing half-built keeps playing')
    assert.ok(c.nodes.slice(nodesBefore).every((n) => n.disconnected > 0), 'its nodes are let go')
    const good = play()
    assert.ok(good.length > 0 && good.every((s) => !s.cutShort), 'the next effect plays')
  })
})

describe('sfx player and the iPhone silent switch', () => {
  /** Give the global navigator Safari's audioSession for one test. */
  const withAudioSession = (t: TestContext, set?: (type: string) => void) => {
    const session = {
      current: 'auto',
      get type() {
        return this.current
      },
      set type(v: string) {
        set?.(v)
        this.current = v
      },
    }
    Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true })
    t.after(() => {
      delete (navigator as { audioSession?: unknown }).audioSession
    })
    return session
  }

  it('makes sound media (plays in silent mode) before the context exists, and hands it back on dispose()', (t) => {
    const madeAtSet: number[] = []
    const session = withAudioSession(t, () => madeAtSet.push(FakeContext.made.length))
    const { sfx } = setUp('running')
    const made = FakeContext.made.length
    sfx.unlock()
    assert.equal(session.type, 'playback')
    assert.deepEqual(madeAtSet, [made], 'set once, before the context is made')
    sfx.dispose()
    assert.equal(session.type, 'auto')
  })

  it('a browser that refuses the session type still gets sound', (t) => {
    withAudioSession(t, () => {
      throw new Error('refused')
    })
    const { sfx, play } = setUp('running')
    assert.doesNotThrow(() => sfx.unlock())
    assert.ok(play().length > 0)
  })
})
