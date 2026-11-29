/**
 * FreeCell rules, independent of the view. Everything here is pure: moves
 * return a new state (or null when illegal) and never mutate their input.
 *
 * A card is a number 0..51: `rank0 * 4 + suit`, ranks Ace..King and suits in
 * the order clubs, diamonds, hearts, spades. That is the deck order of the
 * classic numbered deals, so game #N here is the well-known deal #N.
 */

export type Card = number

export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const
export const SUIT_GLYPHS = ['♣', '♦', '♥', '♠'] as const
export const RANK_LABELS = [
  'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K',
] as const
const RANK_NAMES = [
  'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Jack', 'Queen', 'King',
]

export const CELLS = 4
export const COLUMNS = 8
/** Highest numbered deal offered by New Game. */
export const MAX_GAME = 32000

/** 1 (Ace) .. 13 (King). */
export const rankOf = (c: Card) => (c >> 2) + 1
/** 0 clubs, 1 diamonds, 2 hearts, 3 spades. */
export const suitOf = (c: Card) => c & 3
export const isRed = (c: Card) => suitOf(c) === 1 || suitOf(c) === 2
export const makeCard = (rank: number, suit: number): Card =>
  (rank - 1) * 4 + suit
export const cardName = (c: Card) =>
  `${RANK_NAMES[rankOf(c) - 1]} of ${SUITS[suitOf(c)]}`

export interface State {
  /** Free cells; null when empty. */
  cells: (Card | null)[]
  /** Highest rank home per suit (0 = none), indexed by suit. */
  found: number[]
  /** Cascades, top (first dealt) to bottom (the exposed card). */
  cols: Card[][]
}

/** Where cards are taken from: a free cell, or a cascade from `start` down. */
export type Source =
  | { kind: 'cell'; i: number }
  | { kind: 'col'; i: number; start: number }

export type Target =
  | { kind: 'cell'; i: number }
  | { kind: 'found' }
  | { kind: 'col'; i: number }

/**
 * Deal game `n` (the classic numbered-deal generator: a 31-bit LCG drawing
 * from the ordered deck, dealt row by row across the eight cascades).
 */
export function deal(n: number): State {
  let seed = n >>> 0
  const deck = Array.from({ length: 52 }, (_, i) => i)
  const cols: Card[][] = Array.from({ length: COLUMNS }, () => [])
  for (let k = 0; deck.length > 0; k++) {
    seed = (seed * 214013 + 2531011) % 0x80000000
    const j = (seed >>> 16) % deck.length
    const card = deck[j]
    deck[j] = deck[deck.length - 1]
    deck.pop()
    cols[k % COLUMNS].push(card)
  }
  return { cells: new Array<Card | null>(CELLS).fill(null), found: [0, 0, 0, 0], cols }
}

export const randomGame = () => 1 + Math.floor(Math.random() * MAX_GAME)

/** `a` may sit on `b` in the tableau. */
export const canStack = (a: Card, b: Card) =>
  rankOf(a) === rankOf(b) - 1 && isRed(a) !== isRed(b)

/** Cards from `start` to the bottom of `col` form one alternating run. */
export function isRun(col: Card[], start: number): boolean {
  if (start < 0 || start >= col.length) return false
  for (let k = start + 1; k < col.length; k++) {
    if (!canStack(col[k], col[k - 1])) return false
  }
  return true
}

/** Index where the longest run ending at the bottom of `col` starts. */
export function runStart(col: Card[]): number {
  let s = col.length - 1
  while (s > 0 && canStack(col[s], col[s - 1])) s--
  return s
}

export const freeCellCount = (s: State) => s.cells.filter((c) => c === null).length
export const emptyColCount = (s: State) => s.cols.filter((c) => c.length === 0).length

/**
 * Most cards that can move as one sequence:
 * (free cells + 1) × 2^(empty cascades, not counting an empty destination).
 */
export function maxMove(s: State, toEmptyCol: boolean): number {
  const empty = emptyColCount(s) - (toEmptyCol ? 1 : 0)
  return (freeCellCount(s) + 1) * 2 ** Math.max(0, empty)
}

export const canGoHome = (s: State, c: Card) => s.found[suitOf(c)] === rankOf(c) - 1

export const cardsLeft = (s: State) => 52 - s.found.reduce((a, b) => a + b, 0)
export const isWon = (s: State) => s.found.every((r) => r === 13)

function clone(s: State): State {
  return { cells: s.cells.slice(), found: s.found.slice(), cols: s.cols.map((c) => c.slice()) }
}

/** The cards a source currently holds (empty when it is not a valid source). */
export function sourceCards(s: State, src: Source): Card[] {
  if (src.kind === 'cell') {
    const c = s.cells[src.i]
    return c === null || c === undefined ? [] : [c]
  }
  const col = s.cols[src.i]
  return col && isRun(col, src.start) ? col.slice(src.start) : []
}

/**
 * Move from a selection to a target. For a cascade selection this moves the
 * part of the selected run that fits: onto a card, the one sub-run whose top
 * card stacks on it; into an empty cascade, as many cards as the limit allows;
 * to a free cell or foundation, the bottom card. Returns null when illegal.
 * No auto-moves are applied here (see `play`).
 */
export function move(s: State, src: Source, to: Target): State | null {
  const cards = sourceCards(s, src)
  if (cards.length === 0) return null
  if (to.kind !== 'found' && src.kind === to.kind && src.i === to.i) return null
  const bottom = cards[cards.length - 1]
  let n: number // how many cards (from the bottom of the selection) move

  if (to.kind === 'cell') {
    if (s.cells[to.i] !== null) return null
    n = 1
  } else if (to.kind === 'found') {
    if (!canGoHome(s, bottom)) return null
    n = 1
  } else {
    const dest = s.cols[to.i]
    if (dest.length === 0) {
      n = Math.min(cards.length, maxMove(s, true))
    } else {
      const onto = dest[dest.length - 1]
      const k = cards.findIndex((c) => canStack(c, onto))
      if (k < 0) return null
      n = cards.length - k
      if (n > maxMove(s, false)) return null
    }
  }

  const next = clone(s)
  let moving: Card[]
  if (src.kind === 'cell') {
    moving = [next.cells[src.i]!]
    next.cells[src.i] = null
  } else {
    const col = next.cols[src.i]
    moving = col.splice(col.length - n, n)
  }
  if (to.kind === 'cell') next.cells[to.i] = moving[0]
  else if (to.kind === 'found') next.found[suitOf(moving[0])] = rankOf(moving[0])
  else next.cols[to.i].push(...moving)
  return next
}

/**
 * A card may go home automatically when nothing could still need it: Aces and
 * Twos always, otherwise once both opposite-colour cards one rank lower are
 * home.
 */
export function isSafeHome(s: State, c: Card): boolean {
  if (!canGoHome(s, c)) return false
  const r = rankOf(c)
  if (r <= 2) return true
  const opp = isRed(c) ? [0, 3] : [1, 2]
  return opp.every((suit) => s.found[suit] >= r - 1)
}

/** Apply every safe move to the foundations, repeatedly. */
export function autoPlay(s: State): State {
  let cur = s
  for (;;) {
    let moved = false
    for (let i = 0; i < CELLS; i++) {
      const c = cur.cells[i]
      if (c !== null && isSafeHome(cur, c)) {
        cur = move(cur, { kind: 'cell', i }, { kind: 'found' })!
        moved = true
      }
    }
    for (let i = 0; i < COLUMNS; i++) {
      const col = cur.cols[i]
      if (col.length && isSafeHome(cur, col[col.length - 1])) {
        cur = move(cur, { kind: 'col', i, start: col.length - 1 }, { kind: 'found' })!
        moved = true
      }
    }
    if (!moved) return cur
  }
}

/** A player move followed by its auto-moves (one undo step). */
export function play(s: State, src: Source, to: Target): State | null {
  const next = move(s, src, to)
  return next && autoPlay(next)
}

/**
 * Double-click: to the foundation if legal, else to an empty free cell.
 * `src` is the card's own position (a free cell or a cascade's bottom card).
 */
export function quickMove(s: State, src: Source): State | null {
  const home = play(s, src, { kind: 'found' })
  if (home) return home
  if (src.kind === 'cell') return null
  const free = s.cells.indexOf(null)
  return free < 0 ? null : play(s, src, { kind: 'cell', i: free })
}

/** Whether any legal move exists (moves that just shuffle count). */
export function hasMoves(s: State): boolean {
  if (isWon(s)) return false
  const sources: Source[] = []
  s.cells.forEach((c, i) => c !== null && sources.push({ kind: 'cell', i }))
  s.cols.forEach((col, i) => col.length && sources.push({ kind: 'col', i, start: runStart(col) }))
  const targets: Target[] = [
    { kind: 'found' },
    ...s.cells.map((_, i) => ({ kind: 'cell' as const, i })),
    ...s.cols.map((_, i) => ({ kind: 'col' as const, i })),
  ]
  return sources.some((src) => targets.some((t) => move(s, src, t) !== null))
}
