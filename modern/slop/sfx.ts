import {soundtrack} from './score.ts'
/**
 * Slop 3D sound effects, synthesized with Web Audio: oscillators, filtered
 * noise and envelopes in the spirit of an early PC sound card. No files, no
 * samples. Nothing touches Web Audio until unlock() runs inside a user
 * gesture; without Web Audio every call is a quiet no-op.
 */
import type { PlayOpts, SfxName, SfxPlayer } from './sound.ts'

/**
 * One layer of an effect. An oscillator by default; with `n` set it is
 * noise through a filter of that type. hz to toHz is an exponential sweep of
 * the pitch (or of the filter cutoff for noise).
 */
export interface Part {
  /** Start offset, seconds. */
  at?: number
  dur: number
  /** Oscillator wave, default square. */
  wave?: OscillatorType
  /** Noise through this filter instead of an oscillator. */
  noise?: BiquadFilterType
  /** Pitch (or the noise filter's cutoff) in Hz at the start, and at the end if it sweeps. */
  hz: number
  toHz?: number
  /** Filter Q, for noise. */
  q?: number
  /** Peak gain, default 0.4. */
  gain?: number
  /** Attack, seconds, default 0.004. */
  attack?: number
  /** Vibrato: rate in Hz, depth in Hz. */
  vibrato?: [number, number]
}

/** Notes in a row, one Part each. */
function seq(freqs: number[], step: number, dur: number, wave: OscillatorType, gain: number, at = 0): Part[] {
  return freqs.map((f, i) => ({ at: at + i * step, dur, wave, hz: f, gain }))
}
/** A soft low knock (latches, stamps, switches). */
const knock = (at: number, gain: number): Part[] => [
  { at, dur: 0.12, wave: 'triangle', hz: 170, toHz: 55, gain },
  { at, dur: 0.05, noise: 'lowpass', hz: 1400, toHz: 250, gain: gain * 0.5 },
]
/** Little noise ticks, like a drive head seeking. */
const ticks = (count: number, step: number, f: number, gain: number, at = 0): Part[] =>
  Array.from({ length: count }, (_, i) => ({ at: at + i * step, dur: 0.018, noise: 'bandpass' as const, hz: f, q: 4, gain }))

export const RECIPES: Record<SfxName, Part[]> = {
  // Tools
  useLinter: [
    {dur:.24,wave:"sawtooth",hz:110,toHz:43,gain:.18},
    { dur: 0.14, noise: 'bandpass', hz: 900, toHz: 5200, q: 1.6, gain: 0.55, attack: 0.03 },
    { at: 0.03, dur: 0.08, wave: 'triangle', hz: 1400, toHz: 2400, gain: 0.08 },
  ],
  useUnitTest: [
    {dur:.32,wave:"sine",hz:340,toHz:38,gain:.86},
    {dur:.2,noise:"bandpass",hz:3400,toHz:290,gain:.45,q:2},
    {at:.04,dur:.23,wave:"triangle",hz:740,toHz:122,gain:.23},
    { dur: 0.012, wave: 'square', hz: 2200, gain: 0.25 },
    { at: 0.025, dur: 0.06, wave: 'square', hz: 1320, gain: 0.2 },
  ],
  useEvals: [
    ...seq([145,217,290],.044,.27,"triangle",.45),
    ...seq([988, 1175, 988], 0.045, 0.03, 'square', 0.18),
    ...ticks(3, 0.045, 3000, 0.35),
  ],
  useVerifier: [
    {dur:.54,wave:"sine",hz:110,toHz:32,gain:.95},
    { dur: 0.22, wave: 'triangle', hz: 180, toHz: 45, gain: 0.75 },
    { dur: 0.08, wave: 'square', hz: 90, toHz: 60, gain: 0.15 },
    { dur: 0.09, noise: 'lowpass', hz: 1800, toHz: 160, gain: 0.55 },
    { at: 0.1, dur: 0.05, noise: 'bandpass', hz: 2500, q: 3, gain: 0.15 },
  ],
  toolHit: [
    { dur: 0.06, wave: 'triangle', hz: 760, toHz: 380, gain: 0.5 },
    { dur: 0.03, noise: 'bandpass', hz: 2600, q: 2, gain: 0.3 },
  ],
  toolMiss: [{ dur: 0.07, noise: 'lowpass', hz: 700, toHz: 220, gain: 0.6 }],
  outOfTokens: [
    { dur: 0.02, wave: 'square', hz: 240, gain: 0.22 },
    { at: 0.09, dur: 0.02, wave: 'square', hz: 200, gain: 0.22 },
  ],
  toolSwitch: [
    { dur: 0.025, wave: 'square', hz: 620, gain: 0.16 },
    { at: 0.04, dur: 0.035, wave: 'square', hz: 930, gain: 0.16 },
  ],

  // Problems
  slopAlert: [
    { dur: 0.32, wave: 'triangle', hz: 210, toHz: 120, gain: 0.5, attack: 0.02, vibrato: [12, 30] },
    { dur: 0.32, wave: 'sine', hz: 105, toHz: 62, gain: 0.35, attack: 0.02 },
  ],
  loopAlert: seq([660, 880, 660, 880], 0.06, 0.045, 'square', 0.16),
  slopAttack: [
    { dur: 0.13, wave: 'triangle', hz: 260, toHz: 820, gain: 0.45 },
    { dur: 0.08, noise: 'lowpass', hz: 900, toHz: 300, gain: 0.3 },
  ],
  hallucinationAttack: [
    { dur: 0.26, wave: 'sine', hz: 1250, toHz: 620, gain: 0.25, attack: 0.02, vibrato: [9, 25] },
    { dur: 0.26, wave: 'sine', hz: 1265, toHz: 600, gain: 0.2, attack: 0.02, vibrato: [7, 30] },
  ],
  loopAttack: [
    { dur: 0.07, wave: 'square', hz: 1300, toHz: 420, gain: 0.16 },
    { at: 0.08, dur: 0.07, wave: 'square', hz: 1300, toHz: 420, gain: 0.16 },
  ],
  problemPain: [
    { dur: 0.07, wave: 'square', hz: 330, toHz: 220, gain: 0.25 },
    { dur: 0.04, noise: 'bandpass', hz: 1500, q: 2, gain: 0.4 },
  ],
  problemResolved: [
    { dur: 0.05, noise: 'highpass', hz: 3500, toHz: 2000, gain: 0.18 },
    { at: 0.04, dur: 0.12, wave: 'triangle', hz: 1047, gain: 0.4 },
    { at: 0.1, dur: 0.28, wave: 'triangle', hz: 1568, gain: 0.4 },
    { at: 0.1, dur: 0.2, wave: 'square', hz: 1568, gain: 0.04 },
  ],

  // Player
  hurt: [
    { dur: 0.2, wave: 'sine', hz: 150, toHz: 55, gain: 0.75 },
    { dur: 0.09, noise: 'lowpass', hz: 700, toHz: 150, gain: 0.35 },
  ],
  lowContext: seq([880, 880], 0.18, 0.1, 'triangle', 0.35),
  powerupEnd: [{ dur: 0.16, wave: 'triangle', hz: 784, toHz: 523, gain: 0.3 }],
  contextExceeded: [
    { dur: 1.2, wave: 'triangle', hz: 660, toHz: 55, gain: 0.45, attack: 0.02 },
    { dur: 1.1, wave: 'square', hz: 330, toHz: 28, gain: 0.06, attack: 0.02 },
  ],

  // Pickups
  pickupTokens: seq([988, 1319], 0.05, 0.07, 'square', 0.16),
  pickupContext: seq([523, 659, 784], 0.05, 0.08, 'triangle', 0.4),
  pickupCompaction: [
    { dur: 0.25, wave: 'triangle', hz: 300, toHz: 1200, gain: 0.35 },
    ...seq([1047, 1319, 1568], 0.06, 0.09, 'triangle', 0.35, 0.24),
  ],
  pickupSkill: [
    ...seq([523, 659, 784, 1047, 1319], 0.055, 0.08, 'square', 0.14),
    { at: 0.28, dur: 0.3, wave: 'triangle', hz: 1568, gain: 0.35, vibrato: [12, 10] },
  ],
  pickupSandbox: [
    { dur: 0.25, wave: 'triangle', hz: 220, toHz: 440, gain: 0.4 },
    { at: 0.2, dur: 0.22, wave: 'triangle', hz: 440, gain: 0.3, vibrato: [10, 8] },
    { at: 0.2, dur: 0.18, wave: 'square', hz: 880, gain: 0.05 },
  ],
  pickupGpu: [
    ...seq([1319, 1760, 2093, 2637], 0.04, 0.06, 'square', 0.1),
    ...seq([1319, 1760, 2093, 2637], 0.04, 0.08, 'triangle', 0.25),
  ],
  pickupFloppy: [
    ...ticks(4, 0.04, 1800, 0.4),
    ...seq([1047, 1568], 0.07, 0.1, 'triangle', 0.35, 0.18),
  ],
  pickupTool: [
    ...seq([392, 523, 659, 784], 0.07, 0.1, 'square', 0.14),
    { at: 0.28, dur: 0.32, wave: 'triangle', hz: 1047, gain: 0.4 },
  ],
  pickupKey: [
    { dur: 0.1, wave: 'triangle', hz: 1200, gain: 0.4 },
    { at: 0.09, dur: 0.24, wave: 'triangle', hz: 1600, gain: 0.4 },
    { at: 0.09, dur: 0.2, wave: 'square', hz: 3200, gain: 0.03 },
  ],

  // World
  doorOpen: [
    { dur: 0.45, noise: 'bandpass', hz: 300, toHz: 2000, q: 2, gain: 0.5, attack: 0.05 },
    { dur: 0.45, wave: 'triangle', hz: 70, toHz: 85, gain: 0.2, attack: 0.05 },
  ],
  doorClose: [
    { dur: 0.34, noise: 'bandpass', hz: 2000, toHz: 300, q: 2, gain: 0.5, attack: 0.03 },
    ...knock(0.32, 0.6),
  ],
  doorLocked: [
    { dur: 0.12, wave: 'square', hz: 98, gain: 0.25 },
    { dur: 0.12, wave: 'triangle', hz: 196, gain: 0.25 },
    { at: 0.17, dur: 0.14, wave: 'square', hz: 87, gain: 0.25 },
    { at: 0.17, dur: 0.14, wave: 'triangle', hz: 175, gain: 0.25 },
  ],
  secretFound: [
    ...seq([392, 494, 587, 740], 0.09, 0.14, 'triangle', 0.35),
    { at: 0.36, dur: 0.5, wave: 'sine', hz: 1480, gain: 0.25, vibrato: [6, 12] },
  ],
  wallSlide: [
    { dur: 1.1, noise: 'lowpass', hz: 160, toHz: 260, q: 2, gain: 0.8, attack: 0.12 },
    { dur: 1.1, wave: 'triangle', hz: 48, toHz: 52, gain: 0.3, attack: 0.12, vibrato: [7, 3] },
    { at: 1.0, dur: 0.14, noise: 'lowpass', hz: 900, toHz: 200, gain: 0.35 },
  ],
  deploy: [
    ...knock(0, 0.7),
    ...seq([523, 784, 1047], 0.08, 0.1, 'square', 0.14, 0.1),
  ],

  // Screens
  menuStart: [
    { dur: 0.14, wave: 'square', hz: 220, toHz: 880, gain: 0.14 },
    { at: 0.15, dur: 0.1, wave: 'triangle', hz: 1320, gain: 0.35 },
  ],
  floorComplete: [
    // lead
    ...seq([659, 784, 880, 784], 0.13, 0.11, 'square', 0.13),
    { at: 0.56, dur: 0.6, wave: 'square', hz: 1047, gain: 0.13, vibrato: [6, 6] },
    // bass
    { dur: 0.36, wave: 'triangle', hz: 262, gain: 0.4 },
    { at: 0.39, dur: 0.15, wave: 'triangle', hz: 196, gain: 0.4 },
    { at: 0.56, dur: 0.7, wave: 'triangle', hz: 262, gain: 0.4 },
    // a sparkle on top
    ...seq([2093, 2637, 3136], 0.05, 0.06, 'triangle', 0.08, 0.6),
  ],
}

/** Master gain, about -14 dB. */
export const MASTER_GAIN = 0.2
/** Effects playing at once; the oldest stops for a new one. */
export const MAX_VOICES = 8
const TINY = 0.0001
/** Seconds of shared looped noise. */
const NOISE_SECONDS = 1

/** Below this level the limiter passes the signal untouched. */
const LIMIT_KNEE = 0.6

/** A soft limiter curve: straight up to the knee, then bending so it never reaches full scale. */
function limiterCurve(): Float32Array<ArrayBuffer> {
  const n = 2049
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    const a = Math.abs(x)
    const y = a <= LIMIT_KNEE ? a : LIMIT_KNEE + (1 - LIMIT_KNEE) * Math.tanh((a - LIMIT_KNEE) / (1 - LIMIT_KNEE))
    curve[i] = Math.sign(x) * y
  }
  return curve
}

/**
 * The output chain every effect goes through: master gain, a gentle top cut
 * and a soft limiter, so overlapping effects never clip.
 */
export function createOutput(c: BaseAudioContext, gain = MASTER_GAIN): GainNode {
  const master = c.createGain()
  master.gain.value = gain
  const tone = c.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 7000
  tone.Q.value = 0.5
  const limiter = c.createWaveShaper()
  limiter.curve = limiterCurve()
  limiter.oversample = '2x'
  master.connect(tone)
  tone.connect(limiter)
  limiter.connect(c.destination)
  return master
}

export function createNoise(c: BaseAudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * NOISE_SECONDS)
  const buf = c.createBuffer(1, len, c.sampleRate)
  const d = buf.getChannelData(0)
  // A fixed little generator, so every render of an effect is the same.
  let s = 0x2545f491
  for (let i = 0; i < len; i++) {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    d[i] = ((s >>> 0) / 0xffffffff) * 2 - 1
  }
  return buf
}

/** Nodes of one playing effect. */
export interface Voice {
  name: SfxName
  nodes: AudioNode[]
  sources: AudioScheduledSourceNode[]
  /** The source that stops last. */
  last: AudioScheduledSourceNode | null
}

/**
 * Build one effect into `out`, starting at context time `t0`. Works on any
 * context, so OfflineAudioContext can render it for checks.
 */
export function scheduleSfx(
  c: BaseAudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  name: SfxName,
  t0: number,
  opts: PlayOpts = {},
): Voice {
  const v: Voice = { name, nodes: [], sources: [], last: null }
  try {
    buildSfx(c, out, noise, name, t0, opts, v)
  } catch (err) {
    // A half-built effect: stop and let go of what it made, then report it.
    for (const s of v.sources) {
      try {
        s.stop()
      } catch {
        // Never started, or already stopped.
      }
    }
    for (const n of v.nodes) n.disconnect()
    throw err
  }
  return v
}

function buildSfx(
  c: BaseAudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  name: SfxName,
  t0: number,
  opts: PlayOpts,
  v: Voice,
): void {
  const bus = c.createGain()
  v.nodes.push(bus)
  bus.gain.value = Math.max(0, Math.min(1, opts.gain ?? 1))
  let lastEnd = -1
  if (typeof c.createStereoPanner === 'function' && opts.pan) {
    const pn = c.createStereoPanner()
    pn.pan.value = Math.max(-1, Math.min(1, opts.pan))
    bus.connect(pn)
    pn.connect(out)
    v.nodes.push(pn)
  } else {
    bus.connect(out)
  }
  for (const p of RECIPES[name]) {
    const t = t0 + (p.at ?? 0)
    const end = t + p.dur
    const env = c.createGain()
    v.nodes.push(env)
    const atk = Math.min(p.attack ?? 0.004, p.dur * 0.5)
    env.gain.setValueAtTime(TINY, t)
    env.gain.linearRampToValueAtTime(p.gain ?? 0.4, t + atk)
    env.gain.exponentialRampToValueAtTime(TINY, end)
    env.connect(bus)
    let src: AudioScheduledSourceNode
    let sweep: AudioParam
    if (p.noise) {
      const bs = c.createBufferSource()
      v.nodes.push(bs)
      bs.buffer = noise
      bs.loop = true
      const f = c.createBiquadFilter()
      v.nodes.push(f)
      f.type = p.noise
      f.Q.value = p.q ?? 0.7
      bs.connect(f)
      f.connect(env)
      src = bs
      sweep = f.frequency
    } else {
      const o = c.createOscillator()
      v.nodes.push(o)
      o.type = p.wave ?? 'square'
      o.connect(env)
      src = o
      sweep = o.frequency
      if (p.vibrato) {
        const lfo = c.createOscillator()
        const depth = c.createGain()
        v.nodes.push(lfo, depth)
        lfo.frequency.value = p.vibrato[0]
        depth.gain.value = p.vibrato[1]
        lfo.connect(depth)
        depth.connect(o.frequency)
        v.sources.push(lfo)
        lfo.start(t)
        lfo.stop(end + 0.02)
      }
    }
    sweep.setValueAtTime(p.hz, t)
    if (p.toHz !== undefined && p.toHz !== p.hz) sweep.exponentialRampToValueAtTime(p.toHz, end)
    v.sources.push(src)
    src.start(t)
    src.stop(end + 0.02)
    if (end > lastEnd) {
      lastEnd = end
      v.last = src
    }
  }
}

type AudioCtor = new () => AudioContext

/** How long unlock(then) keeps `then` waiting for the context to run. */
export const WHEN_RUNNING_MS = 1000

/**
 * Start a one-sample silent source, straight to the output. Older iOS only
 * moves a context to running once a source has started inside a gesture.
 */
function warmUp(c: AudioContext): void {
  try {
    const src = c.createBufferSource()
    src.buffer = c.createBuffer(1, 1, c.sampleRate)
    src.connect(c.destination)
    src.onended = () => src.disconnect()
    src.start()
  } catch {
    // Not needed where it fails.
  }
}

/**
 * Set Safari's audio session (iOS 16.4 and later; elsewhere there is none).
 * 'playback' makes the game's sound media, like a video, so it plays in
 * silent mode; 'auto' hands the choice back to the browser.
 */
function setAudioSession(type: 'playback' | 'auto'): void {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as { audioSession?: { type: string } })
  if (!nav?.audioSession) return
  try {
    nav.audioSession.type = type
  } catch {
    // A browser that refuses the type: sound follows its default.
  }
}

/** The game's effect player. `Ctor` is for tests; by default the browser's AudioContext. */
export function createSfx(Ctor?: AudioCtor): SfxPlayer {
  let music:ReturnType<typeof soundtrack>|undefined
  let ctx: AudioContext | null = null
  let input: GainNode | null = null
  let noise: AudioBuffer | null = null
  /** One call waiting for the clock to run (unlock's `then`), and the timer that drops it. */
  let waiting: (() => void) | null = null
  let waitTimer: ReturnType<typeof setTimeout> | undefined
  const voices: Voice[] = []

  const find = (): AudioCtor | undefined => {
    if (Ctor) return Ctor
    if (typeof window === 'undefined') return undefined
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
    return w.AudioContext ?? w.webkitAudioContext
  }

  const stopVoice = (v: Voice) => {
    const i = voices.indexOf(v)
    if (i >= 0) voices.splice(i, 1)
    for (const s of v.sources) {
      s.onended = null
      try {
        s.stop()
      } catch {
        // Already stopped.
      }
    }
    for (const n of v.nodes) n.disconnect()
  }

  const dropWaiting = () => {
    waiting = null
    clearTimeout(waitTimer)
    waitTimer = undefined
  }
  /** Run the waiting call if `c` is the current context and its clock runs. */
  const runWaiting = (c: AudioContext) => {
    if (c !== ctx || c.state !== 'running' || !waiting) return
    const fn = waiting
    dropWaiting()
    fn()
  }

  return {
    unlock(then) {
      // Wait first, before anything below can return: a touch's pointerdown is
      // not a gesture to the browser, but its touchend, a moment later, is.
      if (then) {
        dropWaiting()
        waiting = then
        waitTimer = setTimeout(dropWaiting, WHEN_RUNNING_MS)
      }
      // Already running: nothing to start, so no gesture is needed. Run what
      // waits, as some contexts start without an event or a settled resume().
      if (ctx?.state === 'running') {
        runWaiting(ctx)
        return
      }
      // Outside a gesture the browser would refuse (and warn); wait for the next one.
      const nav = typeof navigator === 'undefined' ? undefined : (navigator as { userActivation?: { isActive: boolean } })
      if (nav?.userActivation && !nav.userActivation.isActive) return
      let fresh = false
      // A context the browser closed (or never had) is replaced with a new one.
      if (!ctx || ctx.state === 'closed') {
        while (voices.length) stopVoice(voices[0])
        ctx = input = noise = null
        const C = find()
        if (!C) return
        setAudioSession('playback')
        try {
          const c = new C()
          ctx = c
          input = createOutput(c)
          noise = createNoise(c)
          // Runs `then` the moment the clock starts, whatever started it.
          c.addEventListener?.('statechange', () => runWaiting(c))
        } catch {
          ctx = input = noise = null
          return
        }
        fresh = true
      }
      const c = ctx
      // 'interrupted' is Safari's word for a context paused by the system.
      // resume() is idempotent: ask on every gesture until the clock runs, as
      // iOS can leave a resume() from an event it did not count pending forever.
      if (c.state !== 'running') {
        try {
          Promise.resolve(c.resume()).then(
            () => runWaiting(c),
            () => {},
          )
        } catch {
          // An old context without a promise from resume(), or one that refuses outright.
        }
      }
      if (fresh || c.state !== 'running') warmUp(c)
      runWaiting(c)
    },
    score(events,health,floor,tic){
      if(!ctx||!input||ctx.state!=='running'||!ctx.createStereoPanner)return
      music??=soundtrack(ctx,input)
      music.update(events,health,floor,tic)
    },
    play(name, opts) {
      const c = ctx
      if (!c || !input || !noise || !RECIPES[name]) return
      // Until the clock runs (even with a resume() on the way) sounds would
      // pile up and all play at once when it starts: skip them instead.
      if (c.state !== 'running') return
      while (voices.length >= MAX_VOICES) stopVoice(voices[0])
      let v: Voice
      try {
        v = scheduleSfx(c, input, noise, name, c.currentTime + 0.005 + Math.max(0, opts?.delay ?? 0), opts)
      } catch {
        // One effect the browser refused: skip it, keep the player going.
        return
      }
      voices.push(v)
      // Free the voice once its last layer ends.
      if (v.last) v.last.onended = () => stopVoice(v)
    },
    stopAll() {
      music?.stop();music=undefined
      // A waiting call stays: it answers the gesture just made, and a pause
      // kicked by that same gesture (a window taking focus) must not lose it.
      // It is dropped within WHEN_RUNNING_MS anyway.
      while (voices.length) stopVoice(voices[0])
    },
    dispose() {
      music?.stop();music=undefined
      dropWaiting()
      while (voices.length) stopVoice(voices[0])
      const c = ctx
      ctx = input = noise = null
      if (c && c.state !== 'closed') c.close().catch(() => {})
      if (c) setAudioSession('auto')
    },
  }
}
