import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

export interface MenuPoint {
  x: number
  y: number
}

interface Item {
  label: string
  enabled: boolean
  run?: () => void
  arrow?: boolean
}

interface Props {
  at: MenuPoint
  onClose: () => void
  onRefresh: () => void
  onProperties: () => void
}

/** Win95-style right-click menu for the empty desktop. */
export function DesktopMenu({ at, onClose, onRefresh, onProperties }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)

  const items: (Item | 'separator')[] = [
    { label: 'Arrange Icons', enabled: true, run: () => {} },
    { label: 'Refresh', enabled: true, run: onRefresh },
    'separator',
    { label: 'New', enabled: false, arrow: true },
    'separator',
    { label: 'Properties', enabled: true, run: onProperties },
  ]

  // Keep the menu on screen: flip/shift once its size is known.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { offsetWidth: w, offsetHeight: h } = el
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    setPos({
      x: Math.max(0, Math.min(at.x, vw - w - 2)),
      y: Math.max(0, Math.min(at.y, vh - h - 2)),
    })
  }, [at])

  // Take keyboard focus so arrows/Enter/Esc work immediately.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])

  // Outside press, scroll, resize and blur all dismiss it.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('wheel', onClose, { passive: true })
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('wheel', onClose)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  const enabledButtons = () => [
    ...(ref.current?.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    ) ?? []),
  ]

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const list = enabledButtons()
      if (!list.length) return
      const i = list.indexOf(document.activeElement as HTMLElement)
      const down = e.key === 'ArrowDown'
      list[
        i < 0
          ? down
            ? 0
            : list.length - 1
          : (i + (down ? 1 : -1) + list.length) % list.length
      ].focus()
    } else if (e.key === 'Tab') {
      e.preventDefault()
    }
  }

  return (
    <div
      ref={ref}
      className='dmenu'
      role='menu'
      tabIndex={-1}
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} className='dmenu-sep' role='separator' />
        ) : (
          <button
            key={item.label}
            type='button'
            role='menuitem'
            className='dmenu-item'
            aria-disabled={!item.enabled}
            tabIndex={-1}
            onClick={() => {
              if (!item.enabled) return
              onClose()
              item.run?.()
            }}
          >
            <span>{item.label}</span>
            {item.arrow && <span aria-hidden>▸</span>}
          </button>
        ),
      )}
    </div>
  )
}
