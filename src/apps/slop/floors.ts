/**
 * The floors of Slop 3D, in play order. Next Floor goes to the one after;
 * the last floor's tally keeps Next Floor disabled.
 */
import { LEVEL1, LEVEL1_ROWS } from './level1.ts'
import { LEVEL2, LEVEL2_ROWS } from './level2.ts'
import { LEVEL3, LEVEL3_ROWS } from './level3.ts'
import type { Level } from './rules.ts'

export interface Floor {
  level: Level
  /** The map as drawn (the balance bot's VARIANT edits it). */
  rows: readonly string[]
  /** The tally's line under "Deployment successful." */
  model: string
}

export const FLOORS: readonly Floor[] = [
  { level: LEVEL1, rows: LEVEL1_ROWS, model: 'MODEL: NUMBER ONE THIS WEEK' },
  { level: LEVEL2, rows: LEVEL2_ROWS, model: 'MODEL: NEW, IMPROVED, BETA' },
  { level: LEVEL3, rows: LEVEL3_ROWS, model: 'MODEL: STILL NUMBER ONE' },
]
