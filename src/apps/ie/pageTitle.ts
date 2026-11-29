import { specialTitle } from './specials.ts'
import type { Special } from './specials.ts'

/** Pages Internet Explorer draws itself instead of loading a frame. */
export type Page =
  | { type: 'not-yet'; url: string; year?: number }
  /** timeout: we gave up waiting. busy: archive.org answered that it gave
   *  up. failed: no answer at all. */
  | { type: 'unreachable'; url: string; why: 'timeout' | 'busy' | 'failed' }
  | { type: 'invalid'; input: string }
  | { type: 'canceled'; url: string }
  | { type: 'special'; url: string; special: Special }

export function pageTitle(page: Page): string {
  switch (page.type) {
    case 'not-yet':
      return 'This site is not on the Web yet'
    case 'unreachable':
      return page.why !== 'failed'
        ? 'The server at archive.org is taking too long to respond'
        : 'Internet Explorer cannot reach archive.org'
    case 'invalid':
      return 'Internet Explorer cannot open this address'
    case 'canceled':
      return 'Navigation canceled'
    case 'special':
      return specialTitle(page.special, page.url)
  }
}
