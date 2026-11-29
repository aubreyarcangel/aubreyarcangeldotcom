import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

interface Item {
  label: string
  shortcut?: string
  enabled: boolean
  run?: () => void
}

interface Props {
  canMinimize: boolean
  onMinimize: () => void
  onClose: () => void
}

/**
 * The Win95 Control menu: a button laid over the title-bar icon (the icon
 * itself is also used by the taskbar, so it has to stay a plain image).
 */
export function ControlMenu({ canMinimize, onMinimize, onClose }: Props) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const items: (Item | 'separator')[] = [
    { label: 'Restore', enabled: false },
    { label: 'Move', enabled: false },
    { label: 'Size', enabled: false },
    ...(canMinimize
      ? [{ label: 'Minimize', enabled: true, run: onMinimize }]
      : []),
    ...(canMinimize ? [{ label: 'Maximize', enabled: false }] : []),
    'separator' as const,
    { label: 'Close', shortcut: 'Alt+F4', enabled: true, run: onClose },
  ]

  // Outside press closes the menu.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open])

  const enabledButtons = () =>
    [
      ...(menuRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"])',
      ) ?? []),
    ]

  const openMenu = () => {
    setOpen(true)
    // Keyboard users land on the first enabled item.
    requestAnimationFrame(() => enabledButtons()[0]?.focus())
  }

  const closeMenu = (refocus: boolean) => {
    setOpen(false)
    if (refocus) buttonRef.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return
    if (e.key === 'Escape') {
      // Esc closes only the menu, not the window.
      e.preventDefault()
      e.stopPropagation()
      closeMenu(true)
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const list = enabledButtons()
      if (!list.length) return
      const i = list.indexOf(document.activeElement as HTMLElement)
      const next =
        e.key === 'ArrowDown'
          ? list[(i + 1) % list.length]
          : list[(i - 1 + list.length) % list.length]
      next.focus()
    }
  }

  return (
    <div className='ctrl' ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type='button'
        className='ctrl-btn'
        aria-label='Control menu'
        aria-haspopup='menu'
        aria-expanded={open}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onDoubleClick={onClose}
      />
      {open && (
        <div className='ctrl-menu' role='menu' ref={menuRef}>
          {items.map((item, i) =>
            item === 'separator' ? (
              <div key={i} className='ctrl-sep' role='separator' />
            ) : (
              <button
                key={item.label}
                type='button'
                role='menuitem'
                className='ctrl-item'
                aria-disabled={!item.enabled}
                tabIndex={item.enabled ? 0 : -1}
                onClick={() => {
                  if (!item.enabled) return
                  closeMenu(false)
                  item.run?.()
                }}
              >
                <span>{item.label}</span>
                {item.shortcut && <span>{item.shortcut}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}
