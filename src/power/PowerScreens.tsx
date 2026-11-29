import { useEffect, useState } from 'react'
import { DosPrompt } from '../apps/DosPrompt.tsx'
import { lockSystemPrompt } from '../fs.ts'
import { useWindows } from '../wm/context.ts'
import { markBootSeen, usePower } from './context.ts'
import './power.css'
import { useDismissOnInput } from './useDismissOnInput.ts'

const BOOT_LINES = [
  'AubreyBIOS v4.0, An Energy Star Ally',
  'Pentium 133 MHz',
  'Memory Test: 16384K OK',
  'Detecting GPUs... none found',
  'Detecting context window... 640K',
  'Starting Aubrey OS...',
]
const LINE_MS = 330
const HOLD_MS = 450

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function BootScreen({ onDone }: { onDone: () => void }) {
  const [shown, setShown] = useState(() =>
    prefersReducedMotion() ? BOOT_LINES.length : 1,
  )
  const [finished, setFinished] = useState(false)
  const finish = () => {
    setFinished(true)
    onDone()
  }
  useDismissOnInput(!finished, finish)

  useEffect(() => {
    markBootSeen()
  }, [])

  useEffect(() => {
    if (finished) return
    if (shown < BOOT_LINES.length) {
      const t = window.setTimeout(() => setShown((n) => n + 1), LINE_MS)
      return () => window.clearTimeout(t)
    }
    // Reduced motion: all lines at once, a short hold, then the desktop.
    const t = window.setTimeout(finish, prefersReducedMotion() ? 900 : HOLD_MS)
    return () => window.clearTimeout(t)
    // finish only calls stable setters/props.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, finished])

  return (
    <div className='power-screen power-screen--boot' role='status' aria-label='Starting up'>
      <pre className='power-boot-text'>{BOOT_LINES.slice(0, shown).join('\n')}</pre>
      <span className='power-hint' aria-hidden>
        press any key to skip
      </span>
    </div>
  )
}

function SafeToTurnOff({ onWake }: { onWake: () => void }) {
  useDismissOnInput(true, onWake, 600)
  return (
    <div className='power-screen power-screen--off' role='status'>
      It's now safe to turn off your computer.
    </div>
  )
}

const noop = () => {}

/** Everything the Shut Down dialog can lead to. Rendered inside the window manager. */
export function PowerScreens() {
  const { screen, setScreen, request, setRequest } = usePower()
  const { closeAll, open } = useWindows()

  useEffect(() => {
    if (!request) return
    setRequest(null)
    if (request === 'align') {
      open('align')
      return
    }
    // Shut down / restart / MS-DOS mode all end with a fresh boot: forget the
    // jailbreak (its windows are closed with the rest).
    closeAll()
    lockSystemPrompt()
    setScreen(request === 'shutdown' ? 'off' : request === 'restart' ? 'boot' : 'dos')
  }, [request, setRequest, setScreen, closeAll, open])

  if (screen === 'off') return <SafeToTurnOff onWake={() => setScreen('boot')} />
  if (screen === 'boot') return <BootScreen onDone={() => setScreen('on')} />
  if (screen === 'dos') {
    return (
      <DosPrompt
        id='dos-fullscreen'
        props={{}}
        close={noop}
        update={noop}
        fullscreen
        onExit={() => setScreen('boot')}
      />
    )
  }
  return null
}
