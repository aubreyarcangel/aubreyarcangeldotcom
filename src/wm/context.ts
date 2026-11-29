import { createContext, useContext } from 'react'
import type {
  AppId,
  AppPropsMap,
  Geom,
  OpenFn,
  WindowState,
} from '../apps/types.ts'

export interface WindowsApi {
  windows: WindowState[]
  open: OpenFn
  close: (id: string) => void
  /** Close every window (restart / shut down). */
  closeAll: () => void
  update: (id: string, patch: Partial<AppPropsMap[AppId]>) => void
  setGeom: (id: string, geom: Geom) => void
  setMaximized: (id: string, maximized: boolean) => void
}

export const WindowsContext = createContext<WindowsApi | null>(null)

export function useWindows(): WindowsApi {
  const ctx = useContext(WindowsContext)
  if (!ctx) throw new Error('useWindows must be used inside <WindowManager>')
  return ctx
}
