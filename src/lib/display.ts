import { useSyncExternalStore } from 'react'

/**
 * Display settings (wallpaper + color scheme).
 *
 * @react95/core 10.4.8 ships many themes, but each is a static CSS file that
 * defines the same `--r95-*` variables on :root, so they can't be swapped at
 * runtime. Schemes are instead `data-scheme` blocks in display.css that
 * override those variables; `data-wp` selects the wallpaper. Both attributes
 * live on <html> (set by the inline script in index.html before first paint,
 * and by `applyDisplay` afterwards) and on the preview monitor.
 *
 * The inline script in index.html duplicates the read logic below: keep the
 * storage key and the prefers-contrast default in sync.
 */

export const WALLPAPERS = [
  { id: 'none', label: '(None)' },
  { id: 'clouds', label: 'Clouds' },
  { id: 'loss-curve', label: 'Loss Curve' },
  { id: 'latent-space', label: 'Latent Space' },
  { id: 'gradient-descent', label: 'Gradient Descent' },
  { id: 'tiles', label: 'Tiles' },
] as const

export const SCHEMES = [
  { id: 'standard', label: 'Windows Standard' },
  { id: 'high-contrast', label: 'High Contrast Black' },
  { id: 'rose', label: 'Rose' },
  { id: 'spruce', label: 'Spruce' },
  { id: 'eggplant', label: 'Eggplant' },
] as const

export type WallpaperId = (typeof WALLPAPERS)[number]['id']
export type SchemeId = (typeof SCHEMES)[number]['id']

export interface DisplaySettings {
  wallpaper: WallpaperId
  scheme: SchemeId
}

const KEY = 'latentspace.display'

const isWallpaper = (v: unknown): v is WallpaperId =>
  WALLPAPERS.some((w) => w.id === v)
const isScheme = (v: unknown): v is SchemeId => SCHEMES.some((s) => s.id === v)

/** Storage can throw (private mode, blocked cookies): fall back to defaults. */
function readStored(): Partial<DisplaySettings> | undefined {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return {
      wallpaper: isWallpaper(parsed.wallpaper) ? parsed.wallpaper : undefined,
      scheme: isScheme(parsed.scheme) ? parsed.scheme : undefined,
    }
  } catch {
    return undefined
  }
}

export function loadDisplay(): DisplaySettings {
  const stored = readStored()
  let prefersMore = false
  try {
    prefersMore = window.matchMedia('(prefers-contrast: more)').matches
  } catch {
    // No matchMedia: keep the standard scheme.
  }
  return {
    wallpaper: stored?.wallpaper ?? 'none',
    // Only a first visit (nothing stored) follows the OS contrast setting.
    scheme:
      stored?.scheme ?? (!stored && prefersMore ? 'high-contrast' : 'standard'),
  }
}

function saveDisplay(settings: DisplaySettings) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Works without storage; it just isn't remembered.
  }
}

let current: DisplaySettings = loadDisplay()
const listeners = new Set<() => void>()

function paint(settings: DisplaySettings) {
  const root = document.documentElement
  root.dataset.wp = settings.wallpaper
  root.dataset.scheme = settings.scheme
}

/** Apply and remember settings. */
export function applyDisplay(settings: DisplaySettings) {
  current = settings
  paint(settings)
  saveDisplay(settings)
  listeners.forEach((l) => l())
}

/** Paint the loaded settings (the inline script in index.html usually did already). */
export function initDisplay() {
  paint(current)
}

export function useDisplay(): DisplaySettings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
