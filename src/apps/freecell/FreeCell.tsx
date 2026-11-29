import { Button } from '@react95/core'
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, RefObject } from 'react'
import { FIXED_SEED } from '../../lib/seed.ts'
import type { AppComponentProps } from '../types.ts'
import {
  CELLS,
  COLUMNS,
  MAX_GAME,
  RANK_LABELS,
  autoPlay,
  SUITS,
  SUIT_GLYPHS,
  cardName,
  cardsLeft,
  deal,
  hasMoves,
  isRed,
  isRun,
  isWon,
  makeCard,
  play,
  quickMove,
  randomGame,
  rankOf,
  runStart,
  suitOf,
} from './logic.ts'
import type { Card, Source, State, Target } from './logic.ts'
import './FreeCell.css'

/** U+FE0E asks for the text (not emoji) presentation of a suit symbol. */
const TEXT_VS = '︎'
const glyph = (suit: number) => SUIT_GLYPHS[suit] + TEXT_VS
const DOUBLE_MS = 400

// ---- game state with undo ----
interface Game {
  number: number
  state: State
  /** States before each move, oldest first. */
  history: State[]
}
type Act =
  | { t: 'new'; number: number }
  | { t: 'restart' }
  | { t: 'set'; state: State }
  | { t: 'undo' }

/** A new deal; any card that can go home safely straight away does. */
const fresh = (number: number): Game => ({ number, state: autoPlay(deal(number)), history: [] })

function reducer(g: Game, a: Act): Game {
  switch (a.t) {
    case 'new':
      return fresh(a.number)
    case 'restart':
      return fresh(g.number)
    case 'set':
      return { ...g, state: a.state, history: [...g.history, g.state] }
    case 'undo':
      return g.history.length
        ? { ...g, state: g.history[g.history.length - 1], history: g.history.slice(0, -1) }
        : g
  }
}

/** With `?seed=N` the first game is #N and each New Game is the next number. */
const firstGame = () => (FIXED_SEED === null ? randomGame() : Math.max(1, FIXED_SEED))
const nextGame = (n: number) => (FIXED_SEED === null ? randomGame() : (n % MAX_GAME) + 1)

// ---- piles and focus ----
/** 16 piles in reading order: free cells, foundations, then cascades. */
type Pile = { kind: 'cell'; i: number } | { kind: 'found'; i: number } | { kind: 'col'; i: number }
const PILES: Pile[] = [
  ...Array.from({ length: CELLS }, (_, i) => ({ kind: 'cell' as const, i })),
  ...SUITS.map((_, i) => ({ kind: 'found' as const, i })),
  ...Array.from({ length: COLUMNS }, (_, i) => ({ kind: 'col' as const, i })),
]
const pileIndex = (p: Pile) => (p.kind === 'cell' ? p.i : p.kind === 'found' ? CELLS + p.i : 8 + p.i)
const pileKey = (p: Pile) => `${p.kind}${p.i}`
const toTarget = (p: Pile): Target =>
  p.kind === 'found' ? { kind: 'found' } : { kind: p.kind, i: p.i }

function pileLabel(s: State, p: Pile, sel: Source | null): string {
  if (p.kind === 'cell') {
    const c = s.cells[p.i]
    const selected = sel?.kind === 'cell' && sel.i === p.i ? ', selected' : ''
    return `Free cell ${p.i + 1}, ${c === null ? 'empty' : cardName(c)}${selected}`
  }
  if (p.kind === 'found') {
    const r = s.found[p.i]
    const name = SUITS[p.i][0].toUpperCase() + SUITS[p.i].slice(1)
    return `${name} foundation, ${r ? `up to ${cardName(makeCard(r, p.i))}` : 'empty'}`
  }
  const col = s.cols[p.i]
  const head = `Cascade ${p.i + 1}`
  if (!col.length) return `${head}, empty`
  let text = `${head}, ${col.length} card${col.length > 1 ? 's' : ''}, top to bottom: ${col.map(cardName).join(', ')}`
  if (sel?.kind === 'col' && sel.i === p.i) {
    const n = col.length - sel.start
    text += `. Selected: ${n > 1 ? `${n} cards from ` : ''}${cardName(col[sel.start])}`
  }
  return text
}

// ---- card art ----
function CardFace({ card }: { card: Card }) {
  const r = rankOf(card)
  const s = suitOf(card)
  const rank = RANK_LABELS[r - 1]
  return (
    <>
      <span className='fc-corner'>
        <span className='fc-rank'>{rank}</span>
        <span className='fc-suit'>{glyph(s)}</span>
      </span>
      {r > 10 ? (
        <span className='fc-face'>
          <span className='fc-face-rank'>{rank}</span>
          <span className='fc-suit'>{glyph(s)}</span>
        </span>
      ) : (
        <span className='fc-pip fc-suit'>{glyph(s)}</span>
      )}
      <span className='fc-corner fc-corner--end'>
        <span className='fc-rank'>{rank}</span>
        <span className='fc-suit'>{glyph(s)}</span>
      </span>
    </>
  )
}

function CardView({
  card,
  selected,
  top,
  k,
}: {
  card: Card
  selected: boolean
  top?: number
  k?: number
}) {
  return (
    <div
      className={`fc-card${isRed(card) ? ' fc-card--red' : ''}${selected ? ' fc-card--sel' : ''}`}
      style={top === undefined ? undefined : { top }}
      data-k={k}
      aria-hidden='true'
    >
      <CardFace card={card} />
    </div>
  )
}

/** Original decoration: a simple crowned card-king face. */
function King() {
  return (
    <svg className='fc-king' viewBox='0 0 40 40' aria-hidden='true'>
      <rect x='1' y='1' width='38' height='38' rx='3' fill='#c0c0c0' stroke='#000' />
      <path d='M9 18 L12 8 L16 14 L20 6 L24 14 L28 8 L31 18 Z' fill='#f4c430' stroke='#000' />
      <circle cx='20' cy='25' r='7' fill='#f2d2a9' stroke='#000' />
      <path d='M15 30 Q20 36 25 30' fill='#8b4513' stroke='#000' />
      <circle cx='17.5' cy='24' r='1' />
      <circle cx='22.5' cy='24' r='1' />
    </svg>
  )
}

function MenuItem(props: {
  label: string
  hint?: string
  disabled?: boolean
  onDone: () => void
  onRun: () => void
}) {
  return (
    <li role='none'>
      <button
        role='menuitem'
        type='button'
        disabled={props.disabled}
        onClick={() => {
          props.onDone()
          props.onRun()
        }}
      >
        <span>{props.label}</span>
        {props.hint && <span>{props.hint}</span>}
      </button>
    </li>
  )
}

// ---- layout ----
interface Layout {
  w: number
  h: number
  gap: number
  pad: number
  font: number
  step: number
  minStep: number
  tableauH: number
  king: boolean
}

function computeLayout(W: number, H: number): Layout {
  const pad = W < 480 ? 4 : 8
  const gap = W < 480 ? 3 : Math.max(6, Math.min(14, Math.floor(W / 60)))
  const ratio = 1.4
  const byWidth = Math.floor((W - 2 * pad - 7 * gap) / 8)
  const fontFor = (w: number) => Math.max(12, Math.min(16, Math.round(w * 0.24)))
  // Height must fit the top row plus a seven-card cascade at the tightest overlap.
  const minStepFor = (w: number) => fontFor(w) + 6
  let w = Math.min(84, byWidth)
  while (w > 30 && 2 * pad + 2 * w * ratio + gap + 6 * minStepFor(w) > H) w--
  w = Math.max(30, w)
  const h = Math.round(w * ratio)
  const font = fontFor(w)
  const minStep = minStepFor(w)
  const step = Math.max(minStep, Math.round(h * 0.26))
  const tableauH = Math.max(h, H - 2 * pad - h - gap)
  const king = W - 2 * pad - 8 * w - 6 * 2 >= 36
  return { w, h, gap, pad, font, step, minStep, tableauH, king }
}

function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 600, h: 420 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      setSize((s) =>
        Math.abs(s.w - r.width) < 0.5 && Math.abs(s.h - r.height) < 0.5
          ? s
          : { w: r.width, h: r.height },
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

// ---- the app ----
export function FreeCell({ close }: AppComponentProps<object>) {
  const [game, dispatch] = useReducer(reducer, undefined, () => fresh(firstGame()))
  const [sel, setSel] = useState<Source | null>(null)
  const [focus, setFocus] = useState(8)
  const [menuOpen, setMenuOpen] = useState(false)
  const [bad, setBad] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const pileRefs = useRef<(HTMLDivElement | null)[]>([])
  const lastClick = useRef<{ key: string; time: number } | null>(null)
  const badTimer = useRef<number | null>(null)
  const size = useSize(tableRef)
  const L = computeLayout(size.w, size.h)

  const s = game.state
  const won = isWon(s)
  const stuck = !won && !hasMoves(s)
  const showWin = won && dismissed !== game.history.length

  useEffect(
    () => () => {
      if (badTimer.current !== null) window.clearTimeout(badTimer.current)
    },
    [],
  )

  const flash = (p: Pile) => {
    if (badTimer.current !== null) window.clearTimeout(badTimer.current)
    setBad(pileKey(p))
    badTimer.current = window.setTimeout(() => setBad(null), 300)
  }
  const commit = (next: State | null, p: Pile) => {
    setSel(null)
    if (next) dispatch({ t: 'set', state: next })
    else flash(p)
    return !!next
  }
  const startNew = (n: number) => {
    dispatch({ t: 'new', number: n })
    setSel(null)
    setDismissed(null)
    lastClick.current = null
  }
  const restart = () => {
    dispatch({ t: 'restart' })
    setSel(null)
    setDismissed(null)
    lastClick.current = null
  }
  const newGame = () => startNew(nextGame(game.number))
  const closeMenu = () => setMenuOpen(false)
  const undo = () => {
    dispatch({ t: 'undo' })
    setSel(null)
    lastClick.current = null
  }

  /** A click or tap on a pile; `k` is the card index within a cascade, if any. */
  const activate = (p: Pile, k: number | undefined) => {
    if (won) return
    const key = `${pileKey(p)}:${k ?? ''}`
    const now = Date.now()
    const prev = lastClick.current
    lastClick.current = null
    // Second click on the card the first click just selected: send it home or to a cell.
    const atBottom = p.kind !== 'col' || k === undefined || k === s.cols[p.i].length - 1
    if (prev && prev.key === key && now - prev.time < DOUBLE_MS && atBottom) {
      const src: Source =
        p.kind === 'cell' ? p : { kind: 'col', i: p.i, start: s.cols[p.i].length - 1 }
      if (p.kind === 'col' && !s.cols[p.i].length) return
      commit(quickMove(s, src), p)
      return
    }
    if (sel) {
      const same = sel.kind === p.kind && sel.i === p.i
      if (same) setSel(null)
      else commit(play(s, sel, toTarget(p)), p)
      return
    }
    if (p.kind === 'cell') {
      if (s.cells[p.i] === null) return
      setSel(p)
    } else if (p.kind === 'col') {
      const col = s.cols[p.i]
      if (!col.length) return
      const start = k ?? runStart(col)
      if (!isRun(col, start)) return flash(p)
      setSel({ kind: 'col', i: p.i, start })
    } else return
    lastClick.current = { key, time: now }
  }

  const onPileClick = (p: Pile) => (e: MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')
    setFocus(pileIndex(p))
    activate(p, el ? Number(el.dataset.k) : undefined)
  }

  const moveFocus = (to: number) => {
    setFocus(to)
    pileRefs.current[to]?.focus()
  }
  const onBoardKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const f = focus
    const top = f < 8
    let next = -1
    if (e.key === 'ArrowLeft') next = top ? Math.max(0, f - 1) : Math.max(8, f - 1)
    else if (e.key === 'ArrowRight') next = top ? Math.min(7, f + 1) : Math.min(15, f + 1)
    else if (e.key === 'ArrowDown') next = top ? f + 8 : f
    else if (e.key === 'ArrowUp') next = top ? f : f - 8
    else if (e.key === 'Home') next = top ? 0 : 8
    else if (e.key === 'End') next = top ? 7 : 15
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      lastClick.current = null
      activate(PILES[f], undefined)
      return
    } else return
    e.preventDefault()
    moveFocus(next)
  }

  const onRootKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undo()
    } else if (e.key === 'F2') {
      e.preventDefault()
      newGame()
    } else if (e.key === 'Escape') {
      if (menuOpen) {
        e.preventDefault()
        setMenuOpen(false)
        rootRef.current?.querySelector<HTMLElement>('.fc-menu-btn')?.focus()
      } else if (sel) {
        e.preventDefault()
        setSel(null)
      }
    }
  }

  // Close the Game menu on an outside click.
  useEffect(() => {
    if (!menuOpen) return
    const away = (e: globalThis.PointerEvent) => {
      const menu = rootRef.current?.querySelector('.fc-menu')
      if (!menu?.contains(e.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [menuOpen])

  // Focus the Yes button when the win dialog appears.
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (showWin) dialogRef.current?.querySelector('button')?.focus()
  }, [showWin])

  const pileProps = (p: Pile) => {
    const idx = pileIndex(p)
    return {
      ref: (el: HTMLDivElement | null) => {
        pileRefs.current[idx] = el
      },
      role: 'button',
      tabIndex: idx === focus ? 0 : -1,
      'aria-label': pileLabel(s, p, sel),
      onClick: onPileClick(p),
      onFocus: () => setFocus(idx),
      'data-bad': bad === pileKey(p) ? '' : undefined,
    }
  }

  const cellSel = (i: number) => sel?.kind === 'cell' && sel.i === i

  const vars = {
    '--fc-w': `${L.w}px`,
    '--fc-h': `${L.h}px`,
    '--fc-gap': `${L.gap}px`,
    '--fc-pad': `${L.pad}px`,
    '--fc-font': `${L.font}px`,
  } as CSSProperties

  return (
    <div className='fc' ref={rootRef} data-autofocus tabIndex={-1} onKeyDown={onRootKey}>
      <div className='fc-menubar'>
        <div className='fc-menu'>
          <button
            type='button'
            className='fc-menu-btn'
            aria-haspopup='menu'
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <u>G</u>ame
          </button>
          {menuOpen && (
            <ul className='fc-menu-list' role='menu' aria-label='Game'>
              <MenuItem label='New Game' hint='F2' onDone={closeMenu} onRun={newGame} />
              <MenuItem label='Restart Game' onDone={closeMenu} onRun={restart} />
              <MenuItem
                label='Undo'
                hint='Ctrl+Z'
                disabled={!game.history.length}
                onDone={closeMenu}
                onRun={undo}
              />
              <li role='separator' className='fc-sep' />
              <MenuItem label='Exit' onDone={closeMenu} onRun={close} />
            </ul>
          )}
        </div>
      </div>
      <div className='fc-table' ref={tableRef} style={vars} data-narrow={L.w < 58 ? '' : undefined}>
        <div
          className='fc-board'
          role='group'
          aria-label={`FreeCell game ${game.number}`}
          onKeyDown={onBoardKey}
        >
          <div className='fc-top'>
            <div className='fc-group'>
              {s.cells.map((c, i) => (
                <div key={i} className='fc-slot' {...pileProps({ kind: 'cell', i })}>
                  {c !== null && <CardView card={c} selected={cellSel(i)} />}
                </div>
              ))}
            </div>
            {L.king && <King />}
            <div className='fc-group'>
              {s.found.map((r, i) => (
                <div
                  key={i}
                  className='fc-slot fc-slot--found'
                  {...pileProps({ kind: 'found', i })}
                >
                  {r ? (
                    <CardView card={makeCard(r, i)} selected={false} />
                  ) : (
                    <span className='fc-ghost fc-suit' aria-hidden='true'>
                      {glyph(i)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className='fc-tableau' style={{ height: L.tableauH }}>
            {s.cols.map((col, i) => {
              const n = col.length
              const fit = n > 1 ? Math.floor((L.tableauH - L.h) / (n - 1)) : L.step
              const step = Math.max(L.minStep, Math.min(L.step, fit))
              const selStart = sel?.kind === 'col' && sel.i === i ? sel.start : Infinity
              return (
                <div key={i} className='fc-col' {...pileProps({ kind: 'col', i })}>
                  <div className='fc-col-slot' aria-hidden='true' />
                  {col.map((c, k) => (
                    <CardView key={c} card={c} k={k} top={k * step} selected={k >= selStart} />
                  ))}
                </div>
              )
            })}
          </div>
        </div>
        {showWin && (
          <div className='fc-overlay'>
            <div
              className='fc-dialog'
              ref={dialogRef}
              role='alertdialog'
              aria-modal='true'
              aria-labelledby='fc-win-title'
              aria-describedby='fc-win-msg'
            >
              <div className='fc-dialog-title' id='fc-win-title'>
                Game Over
              </div>
              <p className='fc-dialog-msg' id='fc-win-msg'>
                Congratulations, you win! Play again?
              </p>
              <div className='fc-dialog-btns'>
                <Button onClick={newGame}>
                  Yes
                </Button>
                <Button onClick={() => setDismissed(game.history.length)}>No</Button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className='fc-status'>
        <span className='fc-status-cell'>Game #{game.number}</span>
        <span className='fc-status-cell fc-status-msg' role='status'>
          {won ? 'You win!' : stuck ? 'No more legal moves. Undo or start a new game.' : ''}
        </span>
        <span className='fc-status-cell' data-testid='cards-left'>
          Cards left: {cardsLeft(s)}
        </span>
      </div>
    </div>
  )
}
