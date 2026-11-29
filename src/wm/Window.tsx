import { Modal, ModalEvents, TitleBar, useModal } from '@react95/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { getApp } from '../apps/registry.tsx'
import type { WindowState } from '../apps/types.ts'
import { ControlMenu } from './ControlMenu.tsx'
import { useWindows } from './context.ts'
import {
  NARROW_QUERY,
  TASKBAR_H,
  clampShift,
  openingPosition,
} from './placement.ts'
import type { Point } from './placement.ts'

const focusWindow = (el: HTMLElement | null) => {
  if (!el || el.contains(document.activeElement)) return
  const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? el
  target.focus({ preventScroll: true })
}

/** Chrome around an app: title bar, menu, size, position, keyboard. */
export function Window({ win }: { win: WindowState }) {
  const { close, update } = useWindows()
  const { subscribe, minimize, focus } = useModal()
  const def = getApp(win.appId)
  const ref = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW_QUERY).matches)
  const [pos, setPos] = useState<Point>(() =>
    openingPosition(
      def.size,
      win.slot,
      def.dialog,
      matchMedia(NARROW_QUERY).matches,
    ),
  )
  const [epoch, setEpoch] = useState(0)
  const closeSelf = useCallback(() => close(win.id), [close, win.id])
  const updateSelf = useCallback(
    (patch: Parameters<typeof update>[1]) => update(win.id, patch),
    [update, win.id],
  )

  // Move keyboard focus into the window when it opens or is brought to front
  // (e.g. from its taskbar button), so Esc and friends reach it.
  useEffect(() => {
    focusWindow(ref.current)
    let activeId: string | undefined
    return subscribe(ModalEvents.ModalVisibilityChanged, ({ id }) => {
      activeId = id
      // Defer: a minimized window is still display:none until React commits.
      // Re-check afterwards in case another window took focus meanwhile.
      if (id === win.id) {
        setTimeout(() => {
          if (activeId === win.id) focusWindow(ref.current)
        }, 0)
      }
    })
  }, [subscribe, win.id])

  // Keep the window on screen when the viewport changes (rotation, resize,
  // iOS toolbars). neodrag keeps its own offset and ignores `position` while
  // dragging, so a correction means remounting the Modal at a new
  // defaultPosition (`epoch` is its key). Phones are pinned by CSS; we only
  // zero the inline translate there.
  useEffect(() => {
    if (def.ghost || def.bare) return
    const mq = matchMedia(NARROW_QUERY)
    let wasNarrow = mq.matches
    const currentOffset = (el: HTMLElement): Point => {
      const [x = '0', y = '0'] = getComputedStyle(el).translate.split(' ')
      return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 }
    }
    const onResize = () => {
      setNarrow(mq.matches)
      const el = ref.current
      if (!el) return
      if (mq.matches) {
        if (!def.dialog) el.style.translate = '0px 0px'
        wasNarrow = true
        return
      }
      const here = wasNarrow ? { x: 0, y: 0 } : currentOffset(el)
      const shift = wasNarrow ? { x: 0, y: 0 } : clampShift(el.getBoundingClientRect())
      if (wasNarrow || shift.x || shift.y) {
        setPos({ x: here.x + shift.x, y: here.y + shift.y })
        setEpoch((n) => n + 1)
      }
      wasNarrow = false
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [def.ghost, def.bare, def.dialog])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      closeSelf()
    } else if (
      e.key === 'Enter' &&
      def.dialog &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      closeSelf()
    }
  }

  const { width, height } = def.size
  const Icon = def.icon
  const App = def.component
  const app = (
    <App
      id={win.id}
      props={win.props}
      close={closeSelf}
      update={updateSelf}
    />
  )
  if (def.bare) return app

  return (
    <Modal
      key={epoch}
      id={win.id}
      ref={ref}
      className={`win${def.dialog ? ' win--dialog' : ''}${def.ghost ? ' win--ghost' : ''}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      icon={<Icon variant='32x32_4' />}
      title={def.title(win.props)}
      hasWindowButton={def.taskbar !== false}
      dragOptions={{
        // Phones pin to the origin and can't drag; elsewhere dragging stays
        // inside the viewport, above the taskbar.
        defaultPosition: narrow && !def.dialog ? { x: 0, y: 0 } : pos,
        disabled: narrow && !def.dialog,
        bounds: { left: 0, top: 0, right: 0, bottom: TASKBAR_H },
      }}
      menu={def.menu?.({ close: closeSelf })}
      style={{ width, height }}
      titleBarOptions={
        def.dialog
          ? [<TitleBar.Close key='close' onClick={closeSelf} />]
          : [
              <Modal.Minimize key='min' />,
              <TitleBar.Close key='close' onClick={closeSelf} />,
            ]
      }
    >
      {!def.ghost && (
        <ControlMenu
          canMinimize={!def.dialog}
          onMinimize={() => {
            minimize(win.id)
            focus('no-id')
          }}
          onClose={closeSelf}
        />
      )}
      <div className='win-body'>{app}</div>
    </Modal>
  )
}
