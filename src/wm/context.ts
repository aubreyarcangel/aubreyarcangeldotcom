import { createContext, useContext } from 'react'
import type { AppId, AppPropsMap, OpenFn, WindowState } from '../apps/types.ts'

export interface WindowsApi {
  windows: WindowState[]
  open: OpenFn
  close: (id: string) => void
  update: (id: string, patch: Partial<AppPropsMap[AppId]>) => void
}

export const WindowsContext = createContext<WindowsApi | null>(null)

export function useWindows(): WindowsApi {
  const ctx = useContext(WindowsContext)
  if (!ctx) throw new Error('useWindows must be used inside <WindowManager>')
  return ctx
}
