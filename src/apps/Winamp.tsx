import { ModalEvents, useModal } from '@react95/core'
import { useEffect } from 'react'
import { useWindows } from '../wm/context.ts'
import {
  SILENCE_URL,
  WEBAMP_BACK_Z,
  WEBAMP_FRONT_Z,
  loadWinamp,
} from './winampInstance.ts'
import type { AppComponentProps, AppPropsMap } from './types.ts'

// Mounted/attached bookkeeping shared across StrictMode double-mounts.
let liveMounts = 0
let attached = 0
let hidden = false

const webampRoot = () => document.getElementById('webamp')
const setLayer = (front: boolean) => {
  const root = webampRoot()
  if (root) root.style.zIndex = String(front ? WEBAMP_FRONT_Z : WEBAMP_BACK_Z)
}
const setShown = (shown: boolean) => {
  const root = webampRoot()
  if (root) root.style.display = shown ? '' : 'none'
}

/**
 * Winamp has no window of its own in our store: Webamp renders at body
 * level. This ghost window gives it a taskbar button, minimize/restore and
 * a close path.
 */
export function Winamp({ id, close }: AppComponentProps<AppPropsMap['winamp']>) {
  const { open } = useWindows()
  const { subscribe, minimize, focus } = useModal()

  useEffect(() => {
    let cancelled = false
    let unsubs: (() => void)[] = []
    liveMounts++

    loadWinamp().then((webamp) => {
      if (!webamp) {
        if (!cancelled) {
          open('error-dialog', {
            message: 'Winamp cannot run on this computer.',
          })
          close()
        }
        return
      }
      if (cancelled) {
        // Closed again before it finished loading.
        if (liveMounts === 0 && attached === 0) {
          webamp.close()
          hidden = true
        }
        return
      }
      attached++
      if (hidden) {
        webamp.reopen()
        hidden = false
      }
      setShown(true)
      setLayer(true)
      // Pressing Webamp raises it above our windows (and marks it active).
      const root = webampRoot()
      const raise = () => focus(id)
      root?.addEventListener('pointerdown', raise, true)
      unsubs = [
        () => root?.removeEventListener('pointerdown', raise, true),
        // Focus order: whichever of Webamp / our windows was pressed last is
        // on top. A window opening also counts as focus.
        subscribe(ModalEvents.ModalVisibilityChanged, ({ id: target }) => {
          if (target && target !== 'no-id') setLayer(target === id)
        }),
        webamp.onClose(() => close()),
        webamp.onMinimize(() => {
          minimize(id)
          focus('no-id')
        }),
        webamp.onTrackDidChange((track) => {
          if (track?.url.endsWith(SILENCE_URL)) {
            webamp.stop()
            open('media-player')
          }
        }),
        subscribe(ModalEvents.MinimizeModal, ({ id: target }) => {
          if (target === id) setShown(false)
        }),
        subscribe(ModalEvents.RestoreModal, ({ id: target }) => {
          if (target === id) setShown(true)
        }),
      ]
    })

    return () => {
      cancelled = true
      liveMounts--
      const wasAttached = unsubs.length > 0
      unsubs.forEach((u) => u())
      if (wasAttached) {
        attached--
        void loadWinamp().then((w) => {
          if (liveMounts === 0) {
            w?.close()
            hidden = true
          }
        })
      }
    }
  }, [id, close, open, subscribe, minimize, focus])

  return null
}
