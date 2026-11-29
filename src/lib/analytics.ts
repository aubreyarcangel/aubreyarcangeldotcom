declare global {
  interface Window {
    /** Defined by index.html on the production hostname only. */
    gtag?: (...args: unknown[]) => void
  }
}

export type TrackParams = Record<string, string | number>

/** Send a GA4 event if gtag is loaded; otherwise (localhost, blockers) do nothing. Never throws. */
export function track(event: string, params: TrackParams): void {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', event, params)
  } catch {
    // Analytics must never break the desktop.
  }
}
