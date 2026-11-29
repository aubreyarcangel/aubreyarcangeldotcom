import { LOOKUP_TIMEOUT_MS, availabilityUrl } from './nav.ts'

export type LookupResult =
  | { type: 'ok'; json: unknown }
  | { type: 'timeout' }
  | { type: 'failed' }
  | { type: 'aborted' }

/**
 * Asks archive.org for the capture of `url` closest to `near`. The only
 * request made with a typed address; nothing else is sent anywhere.
 */
export async function lookupCapture(
  url: string,
  near: string | undefined,
  signal: AbortSignal,
  timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<LookupResult> {
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort()
  }, timeoutMs)
  const onAbort = () => ctl.abort()
  signal.addEventListener('abort', onAbort)
  try {
    const res = await fetch(availabilityUrl(url, near), {
      signal: ctl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok) return { type: 'failed' }
    return { type: 'ok', json: await res.json() }
  } catch {
    if (signal.aborted) return { type: 'aborted' }
    return { type: timedOut ? 'timeout' : 'failed' }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
  }
}
