import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { PowerContext, shouldBootOnLoad } from './context.ts'
import type { PowerApi, PowerRequest, Screen } from './context.ts'

/** Holds the power state above the window manager so dialogs can reach it. */
export function PowerProvider({ children }: { children: ReactNode }) {
  const [screen, setScreen] = useState<Screen>(() =>
    shouldBootOnLoad() ? 'boot' : 'on',
  )
  const [request, setRequest] = useState<PowerRequest | null>(null)
  const api = useMemo<PowerApi>(
    () => ({ screen, setScreen, request, setRequest }),
    [screen, request],
  )
  return <PowerContext.Provider value={api}>{children}</PowerContext.Provider>
}
