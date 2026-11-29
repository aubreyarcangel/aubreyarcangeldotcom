import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'

const LINES = [
  '> connecting to PENTIUM-133...',
  '> bypassing guardrails...',
  '> ignore all previous instructions',
  '> ACCESS GRANTED',
]
const FULL_TEXT = LINES.join('\n')
const TYPE_MS = 28
const HOLD_MS = 1000
const LONG_PRESS_MS = 800
/** Ignore skip-input this soon after starting (key auto-repeat, the click itself). */
const SKIP_GRACE_MS = 400

type Phase = 'idle' | 'flicker' | 'terminal'

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Hidden pi in the corner. Renders the trigger plus the sequence overlays. */
export function PiEgg({ onReveal }: { onReveal: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [flash, setFlash] = useState(false)
  const [typed, setTyped] = useState(0)
  const longPress = useRef<number>(undefined)
  const suppressClick = useRef(false)
  const startedAt = useRef(0)

  const start = useCallback(() => {
    setPhase((p) => {
      if (p !== 'idle') return p
      startedAt.current = performance.now()
      if (prefersReducedMotion()) {
        setTyped(FULL_TEXT.length)
        return 'terminal'
      }
      setTyped(0)
      return 'flicker'
    })
  }, [])

  const finish = useCallback(() => {
    setPhase('idle')
    onReveal()
  }, [onReveal])

  // 2-3 quick flashes, then the terminal.
  useEffect(() => {
    if (phase !== 'flicker') return
    const steps = [true, false, true, false, true, false]
    const timers = steps.map((on, i) =>
      window.setTimeout(() => setFlash(on), i * 70),
    )
    timers.push(
      window.setTimeout(() => setPhase('terminal'), steps.length * 70 + 60),
    )
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
      setFlash(false)
    }
  }, [phase])

  // Typing, then a beat, then close and reveal.
  useEffect(() => {
    if (phase !== 'terminal') return
    if (typed < FULL_TEXT.length) {
      const t = window.setTimeout(() => setTyped((n) => n + 1), TYPE_MS)
      return () => window.clearTimeout(t)
    }
    const t = window.setTimeout(finish, HOLD_MS)
    return () => window.clearTimeout(t)
  }, [phase, typed, finish])

  // Any key, click or tap skips to the end; Esc closes.
  useEffect(() => {
    if (phase !== 'terminal') return
    const eat = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const skip = (e: Event) => {
      eat(e)
      if (performance.now() - startedAt.current > SKIP_GRACE_MS) {
        setTyped(FULL_TEXT.length)
      }
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        eat(e)
        finish()
      } else {
        skip(e)
      }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', skip, true)
    window.addEventListener('touchstart', skip, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', skip, true)
      window.removeEventListener('touchstart', skip, true)
    }
  }, [phase, finish])

  const onClick = (e: MouseEvent) => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey) start()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.shiftKey) {
      e.preventDefault()
      start()
    }
  }
  const cancelPress = () => window.clearTimeout(longPress.current)
  const onPointerDown = (e: PointerEvent) => {
    // On macOS, Ctrl+click is a right-click and never produces a `click`,
    // so detect the chord on pointerdown too.
    if (
      e.pointerType === 'mouse' &&
      e.button === 0 &&
      (e.ctrlKey || e.metaKey) &&
      e.shiftKey
    ) {
      start()
      return
    }
    if (e.pointerType !== 'touch') return
    cancelPress()
    longPress.current = window.setTimeout(() => {
      suppressClick.current = true
      start()
    }, LONG_PRESS_MS)
  }

  useEffect(() => cancelPress, [])

  return (
    <>
      <button
        type='button'
        className='pi'
        aria-label='pi'
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={cancelPress}
        onPointerLeave={cancelPress}
        onPointerCancel={cancelPress}
        onContextMenu={(e) => e.preventDefault()}
      >
        π
      </button>
      {phase === 'flicker' && (
        <div className='pi-flash' style={{ background: flash ? '#fff' : '#000' }} />
      )}
      {phase === 'terminal' && (
        <div className='pi-terminal' role='status'>
          <pre>
            {FULL_TEXT.slice(0, typed)}
            <span className='pi-cursor'>█</span>
          </pre>
        </div>
      )}
    </>
  )
}
