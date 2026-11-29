import { useModal } from '@react95/core'
import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { getApp } from '../apps/registry.tsx'
import type { AppId, AppPropsMap, OpenFn } from '../apps/types.ts'
import { WindowsContext } from './context.ts'
import type { WindowsApi } from './context.ts'
import { initialState, reducer } from './store.ts'
import { useAppTimeTracking } from './useAppTimeTracking.ts'
import type { WmAction } from './store.ts'
import { Window } from './Window.tsx'

/**
 * Holds the open-window list. Z-order, focus, minimize/restore and the
 * taskbar buttons are owned by @react95/core's Modal; this only decides
 * which windows exist.
 */
export function WindowManager({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState)
  // Mirror of `state` that updates synchronously, so two opens in one tick
  // (StrictMode effects, double events) still see each other.
  const stateRef = useRef(state)
  const { focus, restore } = useModal()
  useAppTimeTracking(state.windows)

  const dispatch = useCallback((action: WmAction) => {
    stateRef.current = reducer(stateRef.current, action)
    setState(stateRef.current)
  }, [])

  const open = useCallback(
    (appId: AppId, props: AppPropsMap[AppId] = {} as AppPropsMap[AppId]) => {
      const def = getApp(appId)
      const key = def.instanceKey?.(props)
      const existing = stateRef.current.windows.find(
        (w) =>
          w.appId === appId &&
          (def.singleton ||
            (key !== undefined && def.instanceKey?.(w.props) === key)),
      )
      if (existing) {
        restore(existing.id)
        focus(existing.id)
        return
      }
      dispatch({ type: 'open', appId, props })
    },
    [dispatch, focus, restore],
  )

  // Stable identities: apps put these in effect dependency lists.
  const close = useCallback(
    (id: string) => dispatch({ type: 'close', id }),
    [dispatch],
  )
  const closeAll = useCallback(() => dispatch({ type: 'closeAll' }), [dispatch])
  const update = useCallback<WindowsApi['update']>(
    (id, patch) => dispatch({ type: 'update', id, patch }),
    [dispatch],
  )

  const setGeom = useCallback<WindowsApi['setGeom']>(
    (id, geom) => dispatch({ type: 'geom', id, geom }),
    [dispatch],
  )
  const setMaximized = useCallback<WindowsApi['setMaximized']>(
    (id, maximized) => dispatch({ type: 'maximize', id, maximized }),
    [dispatch],
  )

  const api = useMemo<WindowsApi>(
    () => ({
      windows: state.windows,
      open: open as OpenFn,
      close,
      closeAll,
      update,
      setGeom,
      setMaximized,
    }),
    [state.windows, open, close, closeAll, update, setGeom, setMaximized],
  )

  return (
    <WindowsContext.Provider value={api}>
      {children}
      {state.windows.map((win) => (
        <Window key={win.id} win={win} />
      ))}
    </WindowsContext.Provider>
  )
}
