import type { Destination } from './nav.ts'

export const FAVORITE_GROUPS = [
  'Portals & search',
  'Big names, small then',
  'AI, then',
  'Fun',
  'Games',
] as const

export type FavoriteGroup = (typeof FAVORITE_GROUPS)[number]

export type Favorite =
  /** A Wayback capture. `url` is the capture's original address and
   *  `timestamp` a capture checked to load (all 1999 or earlier). */
  | { title: string; url: string; timestamp?: string; group: FavoriteGroup }
  /** Not a Wayback page: loaded straight into the frame. */
  | {
      title: string
      url: string
      group: FavoriteGroup
      embed: { address: string; note: string }
    }

/**
 * Timestamps checked against archive.org's availability and CDX APIs, and
 * each capture loaded once, on 29 Nov 2026.
 */
export const FAVORITES: Favorite[] = [
  // Portals & search
  { title: 'Yahoo!', url: 'http://www4.yahoo.com/', timestamp: '19961228024612', group: 'Portals & search' },
  { title: 'AltaVista', url: 'http://altavista.digital.com/', timestamp: '19961229213230', group: 'Portals & search' },
  { title: 'Lycos', url: 'http://www.lycos.com/', timestamp: '19961025120541', group: 'Portals & search' },
  { title: 'Excite', url: 'http://www05.excite.com/', timestamp: '19961227180222', group: 'Portals & search' },
  { title: 'GeoCities', url: 'http://www3.geocities.com/', timestamp: '19961226182558', group: 'Portals & search' },
  { title: 'Netscape', url: 'http://www28.netscape.com/', timestamp: '19970101040026', group: 'Portals & search' },

  // Big names, small then
  { title: 'Microsoft', url: 'http://www.microsoft.com/', timestamp: '19961026164556', group: 'Big names, small then' },
  { title: 'Apple', url: 'http://www.apple.com/', timestamp: '19961219202222', group: 'Big names, small then' },
  { title: 'Amazon.com', url: 'http://www.amazon.com/', timestamp: '19990828014913', group: 'Big names, small then' },
  { title: 'eBay', url: 'http://www.ebay.com/', timestamp: '19970614001443', group: 'Big names, small then' },
  { title: 'IMDb', url: 'http://imdb.com/', timestamp: '19961221101824', group: 'Big names, small then' },
  { title: 'The New York Times', url: 'http://www3.nytimes.com/', timestamp: '19961230230427', group: 'Big names, small then' },
  { title: 'NASA', url: 'http://www.nasa.gov/', timestamp: '19961231235847', group: 'Big names, small then' },
  { title: 'The White House', url: 'http://www3.whitehouse.gov/', timestamp: '19961227062541', group: 'Big names, small then' },

  // AI, then
  { title: 'Kasparov vs. Deep Blue', url: 'http://www2.chess.ibm.com/', timestamp: '19981205055820', group: 'AI, then' },
  { title: 'NIPS*98', url: 'http://www.cs.cmu.edu/groups/NIPS/', timestamp: '19981202094412', group: 'AI, then' },
  { title: 'The A.L.I.C.E. Nexus', url: 'http://alicebot.org/', timestamp: '19991013112124', group: 'AI, then' },
  { title: 'Ask Jeeves', url: 'http://www.askjeeves.com/', timestamp: '19971018145705', group: 'AI, then' },
  { title: 'CMU AI Repository', url: 'http://www.cs.cmu.edu/Groups/AI/html/repository.html', timestamp: '19980122055848', group: 'AI, then' },
  { title: 'MIT AI Lab', url: 'http://www.ai.mit.edu/', timestamp: '19970607074140', group: 'AI, then' },
  { title: 'Google (at Stanford)', url: 'http://google.stanford.edu/', timestamp: '19981206152126', group: 'AI, then' },
  { title: 'The Loebner Prize', url: 'http://www.loebner.net/Prizef/loebner-prize.html', timestamp: '19990220074413', group: 'AI, then' },

  // Fun
  { title: 'Space Jam', url: 'http://www.spacejam.com/', timestamp: '19961228111913', group: 'Fun' },
  { title: 'The Hampster Dance', url: 'http://www.hampsterdance.com/', timestamp: '19990423132243', group: 'Fun' },
  { title: 'Pizza Hut', url: 'http://www.pizzahut.com/', timestamp: '19961219205128', group: 'Fun' },
  { title: 'Trojan Room Coffee Pot', url: 'http://www.cl.cam.ac.uk/coffee/coffee.html', timestamp: '19971210230542', group: 'Fun' },
  { title: 'Slashdot', url: 'http://slashdot.org/', timestamp: '19980113191222', group: 'Fun' },

  // Games
  {
    title: 'Wolfenstein 3D (archive.org)',
    url: 'https://archive.org/embed/msdos_Wolfenstein_3D_1992',
    group: 'Games',
    embed: {
      address: 'http://archive.org/details/msdos_Wolfenstein_3D_1992',
      note: "Runs in archive.org's DOS emulator. Needs a keyboard: click the game first. On a phone, try Slop 3D on the desktop instead.",
    },
  },
]

export function favorite(title: string): Favorite {
  const f = FAVORITES.find((x) => x.title === title)
  if (!f) throw new Error(`No favorite named ${title}`)
  return f
}

export function destinationOf(f: Favorite): Destination {
  if ('embed' in f) {
    return {
      kind: 'embed',
      src: f.url,
      address: f.embed.address,
      title: f.title,
      note: f.embed.note,
    }
  }
  return { kind: 'web', url: f.url, title: f.title, capture: f.timestamp }
}
