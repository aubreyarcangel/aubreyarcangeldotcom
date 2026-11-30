/// <reference lib="dom" />
// sfx.ts is typed against Web Audio, which comes with the DOM lib the test project leaves out.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createSfx, MAX_VOICES } from './sfx.ts'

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
  connect() {}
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
  start(t: number) {
    this.started.push(t)
  }
  stop(t?: number) {
    this.stops.push(t)
  }
  get cutShort() {
    return this.stops.includes(undefined)
  }
}

class FakeContext {
  static made: FakeContext[] = []
  state: 'suspended' | 'running' | 'closed'
  currentTime = 1
  sampleRate = 64
  destination = new FakeNode()
  sources: FakeSource[] = []
  nodes: FakeNode[] = []
  resumes = 0
  closes = 0
  /** Settles the latest resume(): the clock runs (or not, on failure). */
  settle: (ok: boolean) => void = () => {}

  constructor() {
    this.state = FakeContext.startRunning ? 'running' : 'suspended'
    FakeContext.made.push(this)
  }
  static startRunning = true

  resume() {
    this.resumes++
    return new Promise<void>((resolve, reject) => {
      this.settle = (ok) => {
        if (ok) {
          this.state = 'running'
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
  private source<T extends FakeSource>(s: T): T {
    this.sources.push(s)
    return this.node(s)
  }
  createGain() {
    return Object.assign(this.node(new FakeNode()), { gain: param() })
  }
  createBiquadFilter() {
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
    return { getChannelData: () => data }
  }
}

/** A player on fresh fake contexts that start in `start` state. */
function setUp(start: 'running' | 'suspended' = 'running') {
  FakeContext.made = []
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

/** Let promise callbacks run. */
const settled = () => new Promise((r) => setTimeout(r, 0))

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
    assert.equal(ctx().resumes, 1, 'one resume at a time')
    ctx().settle(false)
    await settled()
    assert.deepEqual(play(), [], 'still suspended after a refused resume')
    sfx.unlock()
    assert.equal(ctx().resumes, 2, 'tries again on the next gesture')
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

  it("a closed context's resume() settling late leaves the new context's resume alone", async () => {
    const { sfx, ctx } = setUp('suspended')
    sfx.unlock()
    const first = ctx()
    first.state = 'closed'
    sfx.unlock()
    const second = ctx()
    assert.notEqual(second, first)
    assert.equal(second.resumes, 1)
    first.settle(true)
    await settled()
    sfx.unlock()
    assert.equal(second.resumes, 1, 'its own resume is still pending')
  })
})
