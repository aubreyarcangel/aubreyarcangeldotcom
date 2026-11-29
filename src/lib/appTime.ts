/**
 * Focused-time accounting per app, free of DOM and React so it can be checked
 * on its own. The caller reports what is in front and whether counting is
 * paused (page hidden, idle, not on the desktop); this turns that into
 * `app_time` totals.
 *
 * Time accrues to `focused` only while it is non-null and not paused. Each
 * uninterrupted stretch is capped at `maxStretchMs`, so a tab left in front
 * with no screensaver (e.g. music playing) can't count forever.
 */

export interface AppTimeEvent {
  appId: string
  seconds: number
}

export interface AppTimer {
  /** The app whose window is in front and not minimized, or null. */
  setFocus(appId: string | null, now: number): void
  setPaused(paused: boolean, now: number): void
  /** A window of `appId` closed: send and reset that app's total. */
  close(appId: string, now: number): AppTimeEvent[]
  /** Send and reset every total (page hidden / unloading). */
  flushAll(now: number): AppTimeEvent[]
}

export const MAX_STRETCH_MS = 30 * 60 * 1000

export function createAppTimer(maxStretchMs = MAX_STRETCH_MS): AppTimer {
  const totals = new Map<string, number>()
  let focused: string | null = null
  let paused = false
  /** Start of the current counting stretch, or null when not counting. */
  let since: number | null = null

  /** Bank the running stretch (if any) and restart it at `now`. */
  const commit = (now: number) => {
    if (since !== null && focused !== null) {
      const ms = Math.min(Math.max(0, now - since), maxStretchMs)
      totals.set(focused, (totals.get(focused) ?? 0) + ms)
    }
    since = focused !== null && !paused ? now : null
  }

  const take = (appId: string): AppTimeEvent[] => {
    const ms = totals.get(appId) ?? 0
    totals.delete(appId)
    return ms >= 1000 ? [{ appId, seconds: Math.round(ms / 1000) }] : []
  }

  return {
    setFocus(appId, now) {
      if (appId === focused) return
      commit(now)
      focused = appId
      since = focused !== null && !paused ? now : null
    },
    setPaused(next, now) {
      if (next === paused) return
      commit(now)
      paused = next
      since = focused !== null && !paused ? now : null
    },
    close(appId, now) {
      commit(now)
      return take(appId)
    },
    flushAll(now) {
      commit(now)
      return [...totals.keys()].flatMap(take)
    },
  }
}
