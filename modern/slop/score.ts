declare const RADIO: string[]
import type { GameEvent } from './rules.ts'
import { names } from './atlas.ts'

// Short lookahead keeps the beat independent of frame rate. Each note releases
// by itself so a paused tab cannot leave a background oscillator running.
export function soundtrack(c: AudioContext, output: GainNode) {
  const mix = c.createGain()
  const delay = c.createDelay(),
    echo = c.createGain()
  delay.delayTime.value = 0.335
  echo.gain.value = 0.27
  mix.connect(output)
  mix.connect(delay)
  delay.connect(echo)
  echo.connect(output)
  let previous = -1,
    lastTic = 0,
    announcement: AudioBufferSourceNode | undefined
  let stopped = false
  let generation = 0
  function announce(id: number) {
    const request = ++generation
    announcement?.stop()
    const bytes = Uint8Array.from(atob(RADIO[id]), (letter) => letter.charCodeAt(0))
    c.decodeAudioData(bytes.buffer)
      .then((data) => {
        if (stopped || generation !== request) return
        const voice = c.createBufferSource()
        const amp = c.createGain()
        amp.gain.value = 3.2
        voice.buffer = data
        voice.connect(amp)
        amp.connect(mix)
        voice.start(c.currentTime + 0.45)
        announcement = voice
      })
      .catch(() => {
        /* The same message appears as a caption. */
      })
  }
  let next = 0,
    step = 0,
    alert = 0
  function note(
    time: number,
    hz: number,
    end: number,
    length: number,
    level: number,
    type: OscillatorType = 'sine',
    pan = 0,
  ) {
    const osc = c.createOscillator(),
      amp = c.createGain(),
      stereo = c.createStereoPanner()
    stereo.pan.value = pan
    osc.type = type
    osc.frequency.setValueAtTime(hz, time)
    osc.frequency.exponentialRampToValueAtTime(end, time + length)
    amp.gain.setValueAtTime(0, time)
    amp.gain.linearRampToValueAtTime(level, time + 0.012)
    amp.gain.exponentialRampToValueAtTime(0.0001, time + length)
    osc.connect(amp)
    amp.connect(stereo)
    stereo.connect(mix)
    osc.start(time)
    osc.stop(time + length)
  }
  return {
    update(events: readonly GameEvent[], health: number, floor: number, tic: number) {
      const now = c.currentTime
      if (previous !== floor || tic < lastTic) {
        previous = floor
        step = 0
        if (tic < 90 && typeof RADIO !== 'undefined') announce(floor)
      }
      lastTic = tic
      for (const e of events) {
        if (floor === 0 && typeof RADIO !== 'undefined') {
          if (e.type === 'secret') announce(3)
          if (e.type === 'key' && e.key === 'approval') announce(4)
        }
        if (e.type === 'attack' || e.type === 'alerted') {
          alert = now + 5
          const f = [118, 415, 294, 220, 74, 583, 48, 344][names.indexOf(e.kind)]
          note(now, f, f * 0.44, 0.58, 0.32, 'triangle')
          note(now + 0.05, f * 1.51, f * 2, 0.32, 0.12)
        }
      }
      const urgent = now < alert || health < 25
      if (next < now) next = now + 0.01
      while (next < now + 0.12) {
        const root = [
          [55, 55, 46.25, 61.74],
          [49, 58.27, 49, 43.65],
          [41.2, 41.2, 43.65, 38.89],
        ][floor][(step >> 4) & 3]
        const tone = root * [4, 6, 8, 9.51, 6, 8, 12, 6][step % 8]
        if (step % 4 === 0) {
          note(next, root, root * 0.995, 1.8, 0.29, 'triangle')
          note(next, root * 2.01, root * 2, 0.95, 0.135)
        }
        if (step % 2 === 0 || urgent) note(next, tone, tone * 0.999, 0.47, 0.115, 'sine', step % 3 === 0 ? -0.55 : 0.55)
        if (step % (urgent ? 2 : 8) === 0) note(next, 148, 35, 0.26, urgent ? 0.54 : 0.36)
        if (urgent && step % 4 === 3) note(next, 824, 180, 0.08, 0.075, 'triangle')
        if (floor === 1 && step % 4 === 2) note(next, 980, 65, 0.1, 0.14, 'sawtooth', step % 8 === 2 ? 0.64 : -0.64)
        if (floor === 2 && step % 16 === 0) note(next, 277, 415, 1.4, 0.11, 'triangle')
        next += urgent ? 0.165 : [0.238, 0.197, 0.178][floor]
        step++
      }
    },
    stop() {
      stopped = true
      announcement?.stop()
      mix.disconnect()
      echo.disconnect()
    },
  }
}
