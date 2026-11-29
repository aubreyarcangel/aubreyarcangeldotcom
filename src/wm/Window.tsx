import { Modal, ModalEvents, TitleBar, useModal } from '@react95/core'
import { useCallback, useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { getApp } from '../apps/registry.tsx'
import type { WindowState } from '../apps/types.ts'
import { useWindows } from './context.ts'

const focusWindow = (el: HTMLElement | null) => {
  if (!el || el.contains(document.activeElement)) return
  const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? el
  target.focus({ preventScroll: true })
}

/** Chrome around an app: title bar, menu, size, position, keyboard. */
export function Window({ win }: { win: WindowState }) {
  const { close, update } = useWindows()
  const { subscribe } = useModal()
  const def = getApp(win.appId)
  const ref = useRef<HTMLDivElement>(null)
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
  const vw = window.innerWidth
  const vh = window.innerHeight
  const x = def.dialog
    ? Math.max(4, (vw - Math.min(width, vw - 8)) / 2)
    : 100 + win.slot * 26
  // Modal is `position: fixed; top: 50px`, so subtract that.
  const y = def.dialog
    ? Math.max(0, (vh - 28 - (height ?? 160)) / 2 - 50)
    : win.slot * 26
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
      id={win.id}
      ref={ref}
      className={`win${def.dialog ? ' win--dialog' : ''}${def.ghost ? ' win--ghost' : ''}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      icon={<Icon variant='32x32_4' />}
      title={def.title(win.props)}
      hasWindowButton={def.taskbar !== false}
      dragOptions={{ defaultPosition: { x, y } }}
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
      <div className='win-body'>{app}</div>
    </Modal>
  )
}
