import { createContext, useContext } from 'react'
import { eventFromUrl } from '../lib/eventRef.ts'

/** What the Shut Down dialog can ask for. */
export type PowerRequest = 'shutdown' | 'restart' | 'dos' | 'align'

/**
 * on: the desktop. off: "safe to turn off". boot: BIOS text, then desktop.
 * dos: full-screen MS-DOS mode.
 */
export type Screen = 'on' | 'off' | 'boot' | 'dos'

export interface PowerApi {
  screen: Screen
  setScreen: (screen: Screen) => void
  request: PowerRequest | null
  setRequest: (request: PowerRequest | null) => void
}

export const PowerContext = createContext<PowerApi | null>(null)

export function usePower(): PowerApi {
  const ctx = useContext(PowerContext)
  if (!ctx) throw new Error('usePower must be used inside <PowerProvider>')
  return ctx
}

const SEEN_KEY = 'boot.seen'

/**
 * Boot automatically on a first visit only; never for deep links or event QR
 * codes (they open the hardware wizard straight away); ?boot=1 forces it.
 */
export function shouldBootOnLoad(): boolean {
  const { search, hash } = window.location
  if (new URLSearchParams(search).get('boot') === '1') return true
  if (hash.length > 1 || eventFromUrl(search)) return false
  try {
    return window.localStorage.getItem(SEEN_KEY) !== '1'
  } catch {
    return true
  }
}

export function markBootSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Without storage the boot just shows again next visit.
  }
}
