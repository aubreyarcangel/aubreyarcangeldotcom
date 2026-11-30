/**
 * The floors of Slop 3D, in play order. Next Floor goes to the one after;
 * the last floor's tally keeps Next Floor disabled.
 */
import { LEVEL1 } from './level1.ts'
import { LEVEL2 } from './level2.ts'
import type { Level } from './rules.ts'

export interface Floor {
  level: Level
  /** The tally's line under "Deployment successful." */
  model: string
}

export const FLOORS: readonly Floor[] = [
  { level: LEVEL1, model: 'MODEL: NUMBER ONE THIS WEEK' },
  { level: LEVEL2, model: 'MODEL: NEW, IMPROVED, BETA' },
]
