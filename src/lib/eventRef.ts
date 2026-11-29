/**
 * Conference QR codes link to `?ref=<key>` or `?utm_source=<key>`. A known key
 * opens the Add New Hardware Wizard on load. Add an event with one line here.
 */
const EVENTS = new Map<string, string>([['aidevnyc', 'AI Dev NYC']])

const PARAMS = new Set(['ref', 'utm_source'])

/** Display name of the event the visitor came from, if the URL names a known one. */
export function eventFromUrl(search = window.location.search): string | undefined {
  for (const [key, value] of new URLSearchParams(search)) {
    if (!PARAMS.has(key.toLowerCase())) continue
    const name = EVENTS.get(value.trim().toLowerCase())
    if (name) return name
  }
  return undefined
}
