import { ModalEvents, useModal } from '@react95/core'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { AppId, WindowState } from '../apps/types.ts'
import { track } from '../lib/analytics.ts'
import { appName } from '../lib/appNames.ts'
import { createAppTimer } from '../lib/appTime.ts'
import type { AppTimeEvent } from '../lib/appTime.ts'
import { usePower } from '../power/context.ts'

const send = (events: AppTimeEvent[]) =>
  events.forEach(({ appId, seconds }) =>
    track('app_time', {
      app_id: appName(appId as AppId),
      app_seconds: seconds,
    }),
  )

/**
 * GA4 `app_open` / `app_time` for every window, wired in one place.
 *
 * Focus comes from @react95/core's modal bus (the same events that paint the
 * active title bar): the last `ModalVisibilityChanged` id is the front window,
 * unless it is minimized. Pressing the bare desktop counts as no focus.
 * Counting pauses while the page is hidden, the screensaver is up, or the
 * power screen isn't the desktop. Only friendly app names and seconds are sent.
 */
export function useAppTimeTracking(windows: WindowState[]) {
  const { subscribe } = useModal()
  const { screen } = usePower()
  const [{ timer, live, refocus }] = useState(() => {
    const timer = createAppTimer()
    const live = {
      windows: new Map<string, AppId>(), // window id -> app id
      active: null as string | null, // window id from the modal bus
      minimized: new Set<string>(),
    }
    // Who is in front, re-derived after anything that could change it.
    const refocus = () => {
      const { active } = live
      const appId =
        active && !live.minimized.has(active) ? live.windows.get(active) : null
      timer.setFocus(appId ?? null, Date.now())
    }
    return { timer, live, refocus }
  })
  const screenOn = screen === 'on'
  const screensaver = windows.some((w) => w.appId === 'screensaver')

  // Opens and closes. Layout effect: runs before the new Modal's own focus
  // event, so the window id -> app id map is ready for it.
  useLayoutEffect(() => {
    const next = new Map(windows.map((w) => [w.id, w.appId]))
    const now = Date.now()
    for (const [id, appId] of next) {
      if (live.windows.has(id)) continue
      live.windows.set(id, appId)
      track('app_open', { app_id: appName(appId) })
    }
    const closed = [...live.windows].filter(([id]) => !next.has(id))
    for (const [id] of closed) live.windows.delete(id)
    refocus()
    for (const [id, appId] of closed) {
      live.minimized.delete(id)
      send(timer.close(appId, now))
    }
  }, [windows, live, timer, refocus])

  // Front window / minimize / restore, plus "clicked the desktop".
  useEffect(() => {
    const unsubs = [
      subscribe(ModalEvents.ModalVisibilityChanged, ({ id }) => {
        live.active = id ?? null
        refocus()
      }),
      subscribe(ModalEvents.MinimizeModal, ({ id }) => {
        if (id) live.minimized.add(id)
        refocus()
      }),
      subscribe(ModalEvents.RestoreModal, ({ id }) => {
        if (id) live.minimized.delete(id)
        refocus()
      }),
    ]
    const onDesktop = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('.desktop')) {
        live.active = null
        refocus()
      }
    }
    document.addEventListener('pointerdown', onDesktop, true)
    return () => {
      unsubs.forEach((u) => u())
      document.removeEventListener('pointerdown', onDesktop, true)
    }
  }, [subscribe, live, refocus])

  // Pause: hidden page, screensaver, or not on the desktop. Hiding flushes.
  useEffect(() => {
    const sync = () =>
      timer.setPaused(document.hidden || screensaver || !screenOn, Date.now())
    const onVisibility = () => {
      sync()
      if (document.hidden) send(timer.flushAll(Date.now()))
    }
    const onPageHide = () => {
      timer.setPaused(true, Date.now())
      send(timer.flushAll(Date.now()))
    }
    sync()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', sync)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', sync)
    }
  }, [timer, screensaver, screenOn])
}
