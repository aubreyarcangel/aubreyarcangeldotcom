import { useCallback, useEffect, useRef, useState } from 'react'
import type { MenuPoint } from './DesktopMenu.tsx'

const LONG_PRESS_MS = 600
const MOVE_TOLERANCE = 10

/**
 * Open/close state for the desktop context menu. `bind` goes on the desktop
 * element; it only reacts to the bare background (target === currentTarget),
 * never to icons, and the browser menu is suppressed only there too.
 * Windows, the taskbar and the pi button are siblings of the desktop element,
 * so they never reach these handlers.
 */
export function useDesktopMenu() {
  const [at, setAt] = useState<MenuPoint>()
  const timer = useRef<number>(undefined)
  const start = useRef<MenuPoint>(undefined)

  const close = useCallback(() => setAt(undefined), [])
  const cancel = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = undefined
  }, [])

  useEffect(() => cancel, [cancel])

  const bind = {
    onContextMenu: (e: React.MouseEvent) => {
      if (e.target !== e.currentTarget) return
      e.preventDefault()
      setAt({ x: e.clientX, y: e.clientY })
    },
    onPointerDown: (e: React.PointerEvent) => {
      cancel()
      // Mouse uses the real contextmenu event; touch and pen use a long press.
      if (e.pointerType === 'mouse' || e.target !== e.currentTarget) return
      const point = { x: e.clientX, y: e.clientY }
      start.current = point
      timer.current = window.setTimeout(() => {
        timer.current = undefined
        setAt(point)
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current
      if (
        timer.current !== undefined &&
        s &&
        Math.hypot(e.clientX - s.x, e.clientY - s.y) > MOVE_TOLERANCE
      ) {
        cancel()
      }
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
  }

  return { at, close, openAt: setAt, bind }
}
