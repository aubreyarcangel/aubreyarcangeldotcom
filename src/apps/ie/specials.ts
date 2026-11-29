import { destinationOf, favorite } from './favorites.ts'
import { siteOf } from './nav.ts'
import type { Destination } from './nav.ts'

export interface Special {
  /** Sites (no `www.`); subdomains match too. */
  sites: string[]
  /** `{site}` is replaced with the site that was typed. */
  title: string
  lines: string[]
  /** Links offered instead. */
  offers?: { label: string; to: Destination }[]
}

const offer = (title: string, label = title) => ({
  label,
  to: destinationOf(favorite(title)),
})

/**
 * Addresses answered before the network: the modern AI web, which does not
 * exist yet. Add a row to add one.
 */
export const SPECIALS: Special[] = [
  {
    sites: ['openai.com', 'chatgpt.com'],
    title: '{site} is not registered yet',
    lines: [
      'In 1996, the assistant that answers your questions is a paperclip, and it does not ship until Office 97.',
      'Ask Jeeves takes questions in plain English. He is a butler.',
    ],
    offers: [offer('Ask Jeeves')],
  },
  {
    sites: ['anthropic.com', 'claude.ai'],
    title: '{site} is not registered yet',
    lines: [
      'In 1996, "anthropic" is a word cosmologists use, and .ai belongs to Anguilla.',
      'For constitutional questions, try the White House.',
    ],
    offers: [offer('The White House')],
  },
  {
    sites: ['huggingface.co'],
    title: '{site} is not registered yet',
    lines: [
      'There is no hugging face yet. Emoji arrive on Japanese phones in 1999.',
      'Models are shared by FTP. The CMU AI Repository has plenty.',
    ],
    offers: [offer('CMU AI Repository')],
  },
  {
    sites: ['github.com'],
    title: '{site} is not registered yet',
    lines: [
      'Version control on this computer is a folder named final_v2_REAL.',
      'Open source happens on mailing lists. Slashdot has the news.',
    ],
    offers: [offer('Slashdot')],
  },
  {
    sites: ['google.com'],
    title: '{site} is not open yet',
    lines: [
      'Google starts in 1998, as a research project at google.stanford.edu.',
      'Until then, AltaVista indexes 30 million pages, which is most of them.',
    ],
    offers: [offer('AltaVista', 'Search with AltaVista'), offer('Google (at Stanford)', 'Google, 1998')],
  },
  {
    sites: ['aubreyarcangel.com'],
    title: 'You are already here',
    lines: ['This is aubreyarcangel.com. It is under construction, and it is 1996.'],
    offers: [{ label: 'Go to the Home page', to: { kind: 'home' } }],
  },
]

export function findSpecial(url: string): Special | undefined {
  const site = siteOf(url)
  return SPECIALS.find((s) =>
    s.sites.some((x) => site === x || site.endsWith(`.${x}`)),
  )
}

export function specialTitle(s: Special, url: string): string {
  const site = siteOf(url)
  const matched = s.sites.find((x) => site === x || site.endsWith(`.${x}`))
  return s.title.replace('{site}', matched ?? site)
}
