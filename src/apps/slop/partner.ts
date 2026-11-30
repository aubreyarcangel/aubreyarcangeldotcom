/**
 * The pair partner's one-liners: line lists and a small deterministic picker.
 * Pure logic, no drawing. Time is counted in game tics (70 per second).
 */
import { TIC_RATE } from './common.ts'

export type PartnerCue =
  | 'floorStart'
  | 'resolved'
  | 'hurt'
  | 'lowContext'
  | 'secret'
  | 'idle'
  | 'floorComplete'
  | 'restart'
  | 'bossSighted'
  | 'bossHalf'

/** How long a line stays up. */
export const LINE_TICS = 3 * TIC_RATE
/** Minimum gap between lines for chatty cues. */
export const CHATTY_GAP_TICS = 6 * TIC_RATE

export const PARTNER_LINES: Record<PartnerCue, readonly string[]> = {
  floorStart: [
    "LET'S TIDY THIS UP",
    'LOGS LOOK WORSE THAN USUAL',
    'I READ THE RUNBOOK. MOSTLY',
    'READY WHEN YOU ARE',
    'ON CALL, AS ALWAYS',
    'STANDUP CAN WAIT',
  ],
  resolved: [
    'RESOLVED. TIDY.',
    'NICE. ANOTHER GREEN TICK',
    'FILED UNDER FIXED',
    'THAT ONE HAD A PATTERN',
    'LOGGED, CLOSED, FILED',
    'ROOT CAUSE: NOW A FILE',
  ],
  hurt: ['CONTEXT LEAK. KEEP GOING', 'STILL WITHIN TOLERANCE', 'WE CAN COMPACT LATER', 'RE-READING THE LAST BIT'],
  lowContext: ["I'M LOSING THE THREAD", 'CONTEXT IS GETTING TIGHT', 'FIND A COMPACTION?', 'SUMMARIZING MYSELF SOON'],
  secret: [
    'UNDOCUMENTED. LOVE IT',
    'THAT WAS NOT IN THE SPEC',
    'A HIDDEN FEATURE. OR BUG',
    "I'LL ADD IT TO THE DOCS",
    'YOU READ THE SOURCE',
  ],
  idle: [
    'STILL THERE?',
    "THE FLOOR WON'T TIDY ITSELF",
    'I HAVE OPINIONS ON THIS WALL',
    'WAITING FOR INPUT...',
    "I'M NOT TIMING OUT. YOU?",
    'SHALL I SUMMARIZE?',
  ],
  floorComplete: [
    'FLOOR CLEAN. SHIP IT',
    'ZERO OPEN TICKETS',
    'TESTS PASS. REALLY PASS.',
    'DEPLOY AND LOG OFF',
    'GOOD WORK. GO TO BED',
    "I'D GIVE THAT FIVE STARS",
  ],
  restart: ['WHERE WERE WE?'],
  /** Trash Mountain notices the player. */
  bossSighted: ['NOBODY REVIEWED ANY OF IT'],
  /** Trash Mountain falls below half. */
  bossHalf: ['THAT IS A LOT OF FILES'],
}

const CHATTY: ReadonlySet<PartnerCue> = new Set(['resolved', 'hurt'])
/** These replace a line that is still showing (a retry from the tally must not keep the last floor's line). */
const IMPORTANT: ReadonlySet<PartnerCue> = new Set([
  'floorStart',
  'lowContext',
  'floorComplete',
  'restart',
  'secret',
  'bossSighted',
  'bossHalf',
])

export interface Partner {
  /** Ask for a line. Returns it if shown now, or null if suppressed. */
  cue(c: PartnerCue, nowTic: number): string | null
  /** The line on screen right now, if any. */
  current(nowTic: number): string | null
}

export function createPartner(seed: number): Partner {
  let state = seed >>> 0 || 0x9e3779b9
  // xorshift32
  const rnd = () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state
  }
  const lastIdx = new Map<PartnerCue, number>()
  const lastShown = new Map<PartnerCue, number>()
  let line: string | null = null
  let until = 0

  const current = (nowTic: number) => (line !== null && nowTic < until ? line : null)

  return {
    current,
    cue(c, nowTic) {
      const showing = current(nowTic) !== null
      if (showing && !IMPORTANT.has(c)) return null
      const prev = lastShown.get(c)
      if (CHATTY.has(c) && prev !== undefined && nowTic - prev < CHATTY_GAP_TICS) return null
      const list = PARTNER_LINES[c]
      let i = rnd() % list.length
      const last = lastIdx.get(c)
      if (list.length > 1 && i === last) i = (i + 1 + (rnd() % (list.length - 1))) % list.length
      lastIdx.set(c, i)
      lastShown.set(c, nowTic)
      line = list[i]
      until = nowTic + LINE_TICS
      return line
    },
  }
}
