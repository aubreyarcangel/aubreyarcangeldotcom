import { track } from '../../lib/analytics.ts'
import { appName } from '../../lib/appNames.ts'

/** One event per cleared floor. Numbers only; nothing personal. */
export function trackFloorComplete(
  floor: number,
  tally: { timeSeconds: number; score: number },
): void {
  track('slop_floor_complete', {
    app_id: appName('slop'),
    floor,
    time_seconds: Math.round(tally.timeSeconds),
    score: Math.round(tally.score),
  })
}
