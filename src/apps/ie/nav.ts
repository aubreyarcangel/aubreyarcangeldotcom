/**
 * Internet Explorer's navigation model: what the visitor typed, where that
 * leads, the Back/Forward stack, and the era rule. Pure (no React, no
 * network) so it can be checked on its own.
 *
 * The page itself lives in a cross-origin iframe, so links clicked inside
 * it are invisible here. History only holds addresses entered through our
 * own chrome (address bar, Favorites, Home, links on the Home page).
 */

/** Latest year a capture may be from. Anything newer "is not on the Web yet". */
export const CUTOFF_YEAR = 1999
/** The day we ask the Wayback Machine to get as close to as it can. */
export const TARGET_TIMESTAMP = '19961231'
/** How long to wait for archive.org's availability API. */
export const LOOKUP_TIMEOUT_MS = 8000

/** What the Home page pretends to be. Typing it goes Home. */
export const HOME_ADDRESS =
  'http://www.geocities.com/SiliconValley/aubrey/links.html'

export type Destination =
  | { kind: 'home' }
  /**
   * A page from the Wayback Machine. `capture` is a known-good 14-digit
   * timestamp (Favorites): the page loads without asking the API. `near`
   * asks the API for the closest capture to that date instead of 1996.
   */
  | {
      kind: 'web'
      url: string
      title?: string
      capture?: string
      near?: string
    }
  /** A page that is not a Wayback capture (archive.org's DOS emulator). */
  | {
      kind: 'embed'
      src: string
      /** Readable address shown in the address bar. */
      address: string
      title: string
      note: string
    }

export type Parsed =
  | { kind: 'home' }
  | { kind: 'web'; url: string; near?: string }
  | { kind: 'invalid'; input: string }

const WAYBACK_URL =
  /^(?:https?:\/\/)?web\.archive\.org\/web\/(\d{1,14})[a-z_]*\/(.+)$/i

/**
 * Turns whatever was typed into a destination. Adds `http://`, turns
 * https into http (it is 1996), drops `#fragments`, and accepts pasted
 * web.archive.org links. Empty, `home` and `about:home` go Home.
 */
export function parseAddress(input: string): Parsed {
  const text = input.trim()
  const lower = text.toLowerCase()
  if (!text || lower === 'home' || lower === 'about:home') {
    return { kind: 'home' }
  }
  const wayback = text.match(WAYBACK_URL)
  if (wayback) {
    const inner = parseAddress(wayback[2])
    return inner.kind === 'web'
      ? { ...inner, near: wayback[1].padEnd(8, '0').slice(0, 8) }
      : inner
  }
  if (/\s/.test(text)) return { kind: 'invalid', input: text }
  let rest = text
  const scheme = text.match(/^([a-z][a-z0-9+.-]*):(\/\/)?/i)
  if (scheme) {
    const name = scheme[1].toLowerCase()
    // "yahoo.com:80" has a colon too, but no slashes and a dot before it.
    const isHostPort = !scheme[2] && name.includes('.')
    if (!isHostPort) {
      if (name !== 'http' && name !== 'https') {
        return { kind: 'invalid', input: text }
      }
      rest = text.slice(scheme[0].length)
    }
  }
  let parsed: URL
  try {
    parsed = new URL(`http://${rest}`)
  } catch {
    return { kind: 'invalid', input: text }
  }
  const host = parsed.hostname
  if (
    !/^[a-z0-9.-]+$/.test(host) ||
    !host.includes('.') ||
    host.startsWith('.') ||
    host.endsWith('.') ||
    host.includes('..') ||
    parsed.username ||
    parsed.password
  ) {
    return { kind: 'invalid', input: text }
  }
  const port = parsed.port && parsed.port !== '80' ? `:${parsed.port}` : ''
  const url = `http://${host}${port}${parsed.pathname}${parsed.search}`
  if (url.toLowerCase() === HOME_ADDRESS.toLowerCase()) return { kind: 'home' }
  return { kind: 'web', url }
}

/** Host without a leading `www.`, for matching special addresses. */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\d*\./, '')
  } catch {
    return ''
  }
}

/** The address bar text for a destination. */
export function addressOf(dest: Destination): string {
  if (dest.kind === 'home') return HOME_ADDRESS
  if (dest.kind === 'embed') return dest.address
  return dest.url
}

export function sameDestination(a: Destination, b: Destination): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'home') return true
  if (a.kind === 'embed' && b.kind === 'embed') return a.src === b.src
  if (a.kind === 'web' && b.kind === 'web') {
    return a.url === b.url && a.capture === b.capture && a.near === b.near
  }
  return false
}

// ---- History ----

export interface History {
  entries: Destination[]
  index: number
}

export const startHistory = (first: Destination): History => ({
  entries: [first],
  index: 0,
})

export const current = (h: History): Destination => h.entries[h.index]
export const canGoBack = (h: History) => h.index > 0
export const canGoForward = (h: History) => h.index < h.entries.length - 1

/** Adds a page after the current one, dropping anything Forward could reach.
 *  Going to the page you are already on does not add an entry. */
export function pushHistory(h: History, dest: Destination): History {
  if (sameDestination(current(h), dest)) return h
  const entries = [...h.entries.slice(0, h.index + 1), dest]
  return { entries, index: entries.length - 1 }
}

export const goBack = (h: History): History =>
  canGoBack(h) ? { ...h, index: h.index - 1 } : h

export const goForward = (h: History): History =>
  canGoForward(h) ? { ...h, index: h.index + 1 } : h

// ---- The era rule ----

export type Verdict =
  | { ok: true; timestamp: string; original: string; frameUrl: string }
  | { ok: false; reason: 'none' }
  | { ok: false; reason: 'too-new'; year: number }
  /** archive.org answered with an error of its own (it gives up after ~5 s). */
  | { ok: false; reason: 'error' }

const SNAPSHOT_URL = /^https?:\/\/web\.archive\.org\/web\/(\d{14})[a-z_]*\/(.+)$/

export const yearOf = (timestamp: string) => Number(timestamp.slice(0, 4))

/** The Wayback URL that serves a capture without the Wayback toolbar. */
export const frameUrl = (timestamp: string, original: string) =>
  `https://web.archive.org/web/${timestamp}if_/${original}`

/** archive.org's availability API, asking for the capture closest to `near`. */
export const availabilityUrl = (url: string, near = TARGET_TIMESTAMP) =>
  `https://archive.org/wayback/available?url=${encodeURIComponent(url)}&timestamp=${near}`

/**
 * Applies the era rule to an availability API response: a capture from
 * CUTOFF_YEAR or earlier loads; anything newer, or nothing, does not.
 */
export function judge(response: unknown, cutoff = CUTOFF_YEAR): Verdict {
  const body = response as {
    error?: unknown
    archived_snapshots?: {
      closest?: { available?: boolean; url?: string; timestamp?: string }
    }
  } | null
  const closest = body?.archived_snapshots?.closest
  // An empty answer with an error means archive.org timed out, not "no copy".
  if (!closest && body?.error) return { ok: false, reason: 'error' }
  if (!closest?.available || !closest.timestamp || !closest.url) {
    return { ok: false, reason: 'none' }
  }
  const year = yearOf(closest.timestamp)
  if (!(year <= cutoff)) return { ok: false, reason: 'too-new', year }
  const m = closest.url.match(SNAPSHOT_URL)
  if (!m) return { ok: false, reason: 'none' }
  return {
    ok: true,
    timestamp: closest.timestamp,
    original: m[2],
    frameUrl: frameUrl(closest.timestamp, m[2]),
  }
}

/** A capture's original URL as a 1996 address bar would show it. */
export function displayUrl(original: string): string {
  const withScheme = /^https?:\/\//i.test(original)
    ? original
    : `http://${original}`
  return withScheme.replace(/^(https?:\/\/[^/:]+):80(?=\/|$)/i, '$1').replace(/\?$/, '')
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

/** "19961228024612" -> "28 Dec 1996". */
export function captureDate(timestamp: string): string {
  const y = timestamp.slice(0, 4)
  const m = Number(timestamp.slice(4, 6))
  const d = Number(timestamp.slice(6, 8))
  if (!m || !d) return y
  return `${d} ${MONTHS[m - 1]} ${y}`
}
