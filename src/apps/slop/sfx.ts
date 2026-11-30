/**
 * Slop 3D sound effects, synthesized with Web Audio: oscillators, filtered
 * noise and envelopes in the spirit of an early PC sound card. No files, no
 * samples. Nothing touches Web Audio until unlock() runs inside a user
 * gesture; without Web Audio every call is a quiet no-op.
 */
import type { PlayOpts, SfxName, SfxPlayer } from './sound.ts'

/**
 * One layer of an effect. An oscillator by default; with `n` set it is
 * noise through a filter of that type. f0 to f1 is an exponential sweep of
 * the pitch (or of the filter cutoff for noise).
 */
export interface Part {
  /** Start offset, seconds. */
  at?: number
  dur: number
  /** Oscillator wave, default square. */
  w?: OscillatorType
  /** Noise through this filter instead of an oscillator. */
  n?: BiquadFilterType
  f0: number
  f1?: number
  /** Filter Q, for noise. */
  q?: number
  /** Peak gain, default 0.4. */
  g?: number
  /** Attack, seconds, default 0.004. */
  a?: number
  /** Vibrato: rate in Hz, depth in Hz. */
  wob?: [number, number]
}

/** Notes in a row, one Part each. */
function seq(freqs: number[], step: number, dur: number, w: OscillatorType, g: number, at = 0): Part[] {
  return freqs.map((f, i) => ({ at: at + i * step, dur, w, f0: f, g }))
}
/** A soft low knock (latches, stamps, switches). */
const knock = (at: number, g: number): Part[] => [
  { at, dur: 0.12, w: 'triangle', f0: 170, f1: 55, g },
  { at, dur: 0.05, n: 'lowpass', f0: 1400, f1: 250, g: g * 0.5 },
]
/** Little noise ticks, like a drive head seeking. */
const ticks = (count: number, step: number, f: number, g: number, at = 0): Part[] =>
  Array.from({ length: count }, (_, i) => ({ at: at + i * step, dur: 0.018, n: 'bandpass' as const, f0: f, q: 4, g }))

export const RECIPES: Record<SfxName, Part[]> = {
  // Tools
  useLinter: [
    { dur: 0.14, n: 'bandpass', f0: 900, f1: 5200, q: 1.6, g: 0.55, a: 0.03 },
    { at: 0.03, dur: 0.08, w: 'triangle', f0: 1400, f1: 2400, g: 0.08 },
  ],
  useUnitTest: [
    { dur: 0.012, w: 'square', f0: 2200, g: 0.25 },
    { at: 0.025, dur: 0.06, w: 'square', f0: 1320, g: 0.2 },
  ],
  useEvals: [
    ...seq([988, 1175, 988], 0.045, 0.03, 'square', 0.18),
    ...ticks(3, 0.045, 3000, 0.35),
  ],
  useVerifier: [
    { dur: 0.22, w: 'triangle', f0: 180, f1: 45, g: 0.75 },
    { dur: 0.08, w: 'square', f0: 90, f1: 60, g: 0.15 },
    { dur: 0.09, n: 'lowpass', f0: 1800, f1: 160, g: 0.55 },
    { at: 0.1, dur: 0.05, n: 'bandpass', f0: 2500, q: 3, g: 0.15 },
  ],
  toolHit: [
    { dur: 0.06, w: 'triangle', f0: 760, f1: 380, g: 0.5 },
    { dur: 0.03, n: 'bandpass', f0: 2600, q: 2, g: 0.3 },
  ],
  toolMiss: [{ dur: 0.07, n: 'lowpass', f0: 700, f1: 220, g: 0.6 }],
  outOfTokens: [
    { dur: 0.02, w: 'square', f0: 240, g: 0.22 },
    { at: 0.09, dur: 0.02, w: 'square', f0: 200, g: 0.22 },
  ],
  toolSwitch: [
    { dur: 0.025, w: 'square', f0: 620, g: 0.16 },
    { at: 0.04, dur: 0.035, w: 'square', f0: 930, g: 0.16 },
  ],

  // Problems
  slopAlert: [
    { dur: 0.32, w: 'triangle', f0: 210, f1: 120, g: 0.5, a: 0.02, wob: [12, 30] },
    { dur: 0.32, w: 'sine', f0: 105, f1: 62, g: 0.35, a: 0.02 },
  ],
  loopAlert: seq([660, 880, 660, 880], 0.06, 0.045, 'square', 0.16),
  slopAttack: [
    { dur: 0.13, w: 'triangle', f0: 260, f1: 820, g: 0.45 },
    { dur: 0.08, n: 'lowpass', f0: 900, f1: 300, g: 0.3 },
  ],
  hallucinationAttack: [
    { dur: 0.26, w: 'sine', f0: 1250, f1: 620, g: 0.25, a: 0.02, wob: [9, 25] },
    { dur: 0.26, w: 'sine', f0: 1265, f1: 600, g: 0.2, a: 0.02, wob: [7, 30] },
  ],
  loopAttack: [
    { dur: 0.07, w: 'square', f0: 1300, f1: 420, g: 0.16 },
    { at: 0.08, dur: 0.07, w: 'square', f0: 1300, f1: 420, g: 0.16 },
  ],
  problemPain: [
    { dur: 0.07, w: 'square', f0: 330, f1: 220, g: 0.25 },
    { dur: 0.04, n: 'bandpass', f0: 1500, q: 2, g: 0.4 },
  ],
  problemResolved: [
    { dur: 0.05, n: 'highpass', f0: 3500, f1: 2000, g: 0.18 },
    { at: 0.04, dur: 0.12, w: 'triangle', f0: 1047, g: 0.4 },
    { at: 0.1, dur: 0.28, w: 'triangle', f0: 1568, g: 0.4 },
    { at: 0.1, dur: 0.2, w: 'square', f0: 1568, g: 0.04 },
  ],

  // Player
  hurt: [
    { dur: 0.2, w: 'sine', f0: 150, f1: 55, g: 0.75 },
    { dur: 0.09, n: 'lowpass', f0: 700, f1: 150, g: 0.35 },
  ],
  lowContext: seq([880, 880], 0.18, 0.1, 'triangle', 0.35),
  powerupEnd: [{ dur: 0.16, w: 'triangle', f0: 784, f1: 523, g: 0.3 }],
  contextExceeded: [
    { dur: 1.2, w: 'triangle', f0: 660, f1: 55, g: 0.45, a: 0.02 },
    { dur: 1.1, w: 'square', f0: 330, f1: 28, g: 0.06, a: 0.02 },
  ],

  // Pickups
  pickupTokens: seq([988, 1319], 0.05, 0.07, 'square', 0.16),
  pickupContext: seq([523, 659, 784], 0.05, 0.08, 'triangle', 0.4),
  pickupCompaction: [
    { dur: 0.25, w: 'triangle', f0: 300, f1: 1200, g: 0.35 },
    ...seq([1047, 1319, 1568], 0.06, 0.09, 'triangle', 0.35, 0.24),
  ],
  pickupSkill: [
    ...seq([523, 659, 784, 1047, 1319], 0.055, 0.08, 'square', 0.14),
    { at: 0.28, dur: 0.3, w: 'triangle', f0: 1568, g: 0.35, wob: [12, 10] },
  ],
  pickupSandbox: [
    { dur: 0.25, w: 'triangle', f0: 220, f1: 440, g: 0.4 },
    { at: 0.2, dur: 0.22, w: 'triangle', f0: 440, g: 0.3, wob: [10, 8] },
    { at: 0.2, dur: 0.18, w: 'square', f0: 880, g: 0.05 },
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
    { at: 0.28, dur: 0.32, w: 'triangle', f0: 1047, g: 0.4 },
  ],
  pickupKey: [
    { dur: 0.1, w: 'triangle', f0: 1200, g: 0.4 },
    { at: 0.09, dur: 0.24, w: 'triangle', f0: 1600, g: 0.4 },
    { at: 0.09, dur: 0.2, w: 'square', f0: 3200, g: 0.03 },
  ],

  // World
  doorOpen: [
    { dur: 0.45, n: 'bandpass', f0: 300, f1: 2000, q: 2, g: 0.5, a: 0.05 },
    { dur: 0.45, w: 'triangle', f0: 70, f1: 85, g: 0.2, a: 0.05 },
  ],
  doorClose: [
    { dur: 0.34, n: 'bandpass', f0: 2000, f1: 300, q: 2, g: 0.5, a: 0.03 },
    ...knock(0.32, 0.6),
  ],
  doorLocked: [
    { dur: 0.12, w: 'square', f0: 98, g: 0.25 },
    { dur: 0.12, w: 'triangle', f0: 196, g: 0.25 },
    { at: 0.17, dur: 0.14, w: 'square', f0: 87, g: 0.25 },
    { at: 0.17, dur: 0.14, w: 'triangle', f0: 175, g: 0.25 },
  ],
  secretFound: [
    ...seq([392, 494, 587, 740], 0.09, 0.14, 'triangle', 0.35),
    { at: 0.36, dur: 0.5, w: 'sine', f0: 1480, g: 0.25, wob: [6, 12] },
  ],
  wallSlide: [
    { dur: 1.1, n: 'lowpass', f0: 160, f1: 260, q: 2, g: 0.8, a: 0.12 },
    { dur: 1.1, w: 'triangle', f0: 48, f1: 52, g: 0.3, a: 0.12, wob: [7, 3] },
    { at: 1.0, dur: 0.14, n: 'lowpass', f0: 900, f1: 200, g: 0.35 },
  ],
  deploy: [
    ...knock(0, 0.7),
    ...seq([523, 784, 1047], 0.08, 0.1, 'square', 0.14, 0.1),
  ],

  // Screens
  menuStart: [
    { dur: 0.14, w: 'square', f0: 220, f1: 880, g: 0.14 },
    { at: 0.15, dur: 0.1, w: 'triangle', f0: 1320, g: 0.35 },
  ],
  floorComplete: [
    // lead
    ...seq([659, 784, 880, 784], 0.13, 0.11, 'square', 0.13),
    { at: 0.56, dur: 0.6, w: 'square', f0: 1047, g: 0.13, wob: [6, 6] },
    // bass
    { dur: 0.36, w: 'triangle', f0: 262, g: 0.4 },
    { at: 0.39, dur: 0.15, w: 'triangle', f0: 196, g: 0.4 },
    { at: 0.56, dur: 0.7, w: 'triangle', f0: 262, g: 0.4 },
    // a sparkle on top
    ...seq([2093, 2637, 3136], 0.05, 0.06, 'triangle', 0.08, 0.6),
  ],
}

/** Seconds from start to the end of an effect's last layer. */
export function sfxDuration(name: SfxName): number {
  return Math.max(...RECIPES[name].map((p) => (p.at ?? 0) + p.dur))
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
export function createOutput(c: BaseAudioContext, gain = MASTER_GAIN): { input: GainNode; nodes: AudioNode[] } {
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
  return { input: master, nodes: [master, tone, limiter] }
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
  /** Context time when its last layer ends. */
  end: number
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
  const bus = c.createGain()
  bus.gain.value = Math.max(0, Math.min(1, opts.gain ?? 1))
  const v: Voice = { name, nodes: [bus], sources: [], end: t0 + sfxDuration(name), last: null }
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
    const atk = Math.min(p.a ?? 0.004, p.dur * 0.5)
    env.gain.setValueAtTime(TINY, t)
    env.gain.linearRampToValueAtTime(p.g ?? 0.4, t + atk)
    env.gain.exponentialRampToValueAtTime(TINY, end)
    env.connect(bus)
    v.nodes.push(env)
    let src: AudioScheduledSourceNode
    let sweep: AudioParam
    if (p.n) {
      const bs = c.createBufferSource()
      bs.buffer = noise
      bs.loop = true
      const f = c.createBiquadFilter()
      f.type = p.n
      f.Q.value = p.q ?? 0.7
      bs.connect(f)
      f.connect(env)
      v.nodes.push(bs, f)
      src = bs
      sweep = f.frequency
    } else {
      const o = c.createOscillator()
      o.type = p.w ?? 'square'
      o.connect(env)
      v.nodes.push(o)
      src = o
      sweep = o.frequency
      if (p.wob) {
        const lfo = c.createOscillator()
        const depth = c.createGain()
        lfo.frequency.value = p.wob[0]
        depth.gain.value = p.wob[1]
        lfo.connect(depth)
        depth.connect(o.frequency)
        lfo.start(t)
        lfo.stop(end + 0.02)
        v.nodes.push(lfo, depth)
        v.sources.push(lfo)
      }
    }
    sweep.setValueAtTime(p.f0, t)
    if (p.f1 !== undefined && p.f1 !== p.f0) sweep.exponentialRampToValueAtTime(p.f1, end)
    src.start(t)
    src.stop(end + 0.02)
    v.sources.push(src)
    if (end > lastEnd) {
      lastEnd = end
      v.last = src
    }
  }
  return v
}

type AudioCtor = new () => AudioContext

/** The game's effect player. `Ctor` is for tests; by default the browser's AudioContext. */
export function createSfx(Ctor?: AudioCtor): SfxPlayer {
  let ctx: AudioContext | null = null
  let input: GainNode | null = null
  let noise: AudioBuffer | null = null
  /** A resume() started in a gesture has not settled yet. */
  let resuming = false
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

  return {
    unlock() {
      // Outside a gesture the browser would refuse (and warn); wait for the next one.
      const nav = typeof navigator === 'undefined' ? undefined : (navigator as { userActivation?: { isActive: boolean } })
      if (!Ctor && nav?.userActivation && !nav.userActivation.isActive) return
      if (!ctx) {
        const C = find()
        if (!C) return
        try {
          ctx = new C()
          input = createOutput(ctx).input
          noise = createNoise(ctx)
        } catch {
          ctx = input = noise = null
          return
        }
      }
      // 'interrupted' is Safari's word for a context paused by the system.
      if (ctx.state !== 'running' && ctx.state !== 'closed') {
        resuming = true
        ctx.resume().then(
          () => (resuming = false),
          () => (resuming = false),
        )
      }
    },
    play(name, opts) {
      const c = ctx
      if (!c || !input || !noise || !RECIPES[name]) return
      // A suspended context would save sounds up and play them all at once later.
      if (c.state !== 'running' && !resuming) return
      while (voices.length >= MAX_VOICES) stopVoice(voices[0])
      const v = scheduleSfx(c, input, noise, name, c.currentTime + 0.005 + Math.max(0, opts?.delay ?? 0), opts)
      voices.push(v)
      // Free the voice once its last layer ends.
      if (v.last) v.last.onended = () => stopVoice(v)
    },
    stopAll() {
      while (voices.length) stopVoice(voices[0])
    },
    dispose() {
      while (voices.length) stopVoice(voices[0])
      const c = ctx
      ctx = input = noise = null
      resuming = false
      if (c && c.state !== 'closed') c.close().catch(() => {})
    },
  }
}
