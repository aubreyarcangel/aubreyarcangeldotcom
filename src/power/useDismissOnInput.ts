import { useEffect, useRef } from 'react'

const START = ['keydown', 'pointerdown', 'touchstart'] as const
const TRAILING = ['pointerup', 'mouseup', 'click', 'dblclick', 'touchend', 'keyup'] as const

/**
 * Any key, click or tap calls `onInput`. The input is swallowed so it can't
 * activate what's underneath, and the matching trailing events (mouseup,
 * click, keyup) are eaten for a moment after. Input in the first `graceMs`
 * is ignored (the click or Enter that opened the screen).
 */
export function useDismissOnInput(
  active: boolean,
  onInput: (e: Event) => void,
  graceMs = 300,
) {
  const handler = useRef(onInput)
  useEffect(() => {
    handler.current = onInput
  })

  useEffect(() => {
    if (!active) return
    const started = performance.now()
    const swallow = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const onStart = (e: Event) => {
      swallow(e)
      if (performance.now() - started < graceMs) return
      TRAILING.forEach((t) => window.addEventListener(t, swallow, true))
      window.setTimeout(
        () => TRAILING.forEach((t) => window.removeEventListener(t, swallow, true)),
        400,
      )
      handler.current(e)
    }
    START.forEach((t) => window.addEventListener(t, onStart, true))
    return () => START.forEach((t) => window.removeEventListener(t, onStart, true))
  }, [active, graceMs])
}
