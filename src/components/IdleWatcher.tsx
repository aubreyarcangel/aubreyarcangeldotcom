import { useEffect } from 'react'
import { isWinampPlaying } from '../apps/winampInstance.ts'
import { useWindows } from '../wm/context.ts'

const DEFAULT_IDLE_MS = 90_000
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'] as const

/** `?idle=SECONDS` shortens the delay (minimum 3) for testing. */
function idleMs() {
  const n = Number(new URLSearchParams(window.location.search).get('idle'))
  return Number.isFinite(n) && n >= 3 ? n * 1000 : DEFAULT_IDLE_MS
}

/** Starts the screensaver after a stretch of no input. Renders nothing. */
export function IdleWatcher({ suspended = false }: { suspended?: boolean }) {
  const { windows, open } = useWindows()
  const mediaPlayerOpen = windows.some((w) => w.appId === 'media-player')
  const screensaverOpen = windows.some((w) => w.appId === 'screensaver')

  useEffect(() => {
    const limit = idleMs()
    let lastInput = Date.now()
    const touch = () => {
      lastInput = Date.now()
    }
    ACTIVITY.forEach((t) => window.addEventListener(t, touch, true))
    document.addEventListener('visibilitychange', touch)

    const timer = window.setInterval(() => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      // Hold the clock while something is "using" the computer.
      if (
        document.hidden ||
        suspended ||
        reduced ||
        mediaPlayerOpen ||
        screensaverOpen ||
        isWinampPlaying()
      ) {
        lastInput = Date.now()
        return
      }
      if (Date.now() - lastInput >= limit) {
        lastInput = Date.now()
        open('screensaver')
      }
    }, 1000)

    return () => {
      window.clearInterval(timer)
      ACTIVITY.forEach((t) => window.removeEventListener(t, touch, true))
      document.removeEventListener('visibilitychange', touch)
    }
  }, [mediaPlayerOpen, screensaverOpen, suspended, open])

  return null
}
