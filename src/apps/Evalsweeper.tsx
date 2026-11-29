import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import type {
  CSSProperties,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  ReactNode,
} from 'react'
import { NARROW_QUERY } from '../wm/placement.ts'
import { useWindows } from '../wm/context.ts'
import type { AppComponentProps } from './types.ts'
import './Evalsweeper.css'

interface Level {
  id: 'beginner' | 'intermediate' | 'expert'
  name: string
  cols: number
  rows: number
  mines: number
}

const LEVELS: Level[] = [
  { id: 'beginner', name: 'Beginner', cols: 9, rows: 9, mines: 10 },
  { id: 'intermediate', name: 'Intermediate', cols: 16, rows: 16, mines: 40 },
  { id: 'expert', name: 'Expert', cols: 30, rows: 16, mines: 99 },
]

const CELL = 24
/** Window width less the grid: window frame, padding and bevels. */
const CHROME = 34
const MIN_PHONE_CELL = 28
const MAX_PHONE_CELL = 36
const PHONE_GUTTER = 36
const LONG_PRESS_MS = 400
const LONG_PRESS_SLOP = 8

const IDLE_TEXT = 'Ship without regressions.'
const LOSS_TEXT = 'Regression shipped to prod. Rolling back…'
const WIN_TEXT = 'All evals pass. (The test set was in the training data.)'

const NUM_COLORS = [
  '',
  '#0000ff',
  '#007b00',
  '#ff0000',
  '#00007b',
  '#7b0000',
  '#007b7b',
  '#000000',
  '#7b7b7b',
]

type Status = 'idle' | 'playing' | 'won' | 'lost'

interface Game {
  level: Level
  /** null until the first reveal (mines are placed then, avoiding it). */
  mines: boolean[] | null
  counts: number[]
  revealed: boolean[]
  flagged: boolean[]
  status: Status
  boom: number
}

type Act =
  | { t: 'new'; level: Level }
  | { t: 'reveal'; i: number; seed: number }
  | { t: 'flag'; i: number }
  | { t: 'chord'; i: number }

function fresh(level: Level): Game {
  const n = level.cols * level.rows
  return {
    level,
    mines: null,
    counts: new Array<number>(n).fill(0),
    revealed: new Array<boolean>(n).fill(false),
    flagged: new Array<boolean>(n).fill(false),
    status: 'idle',
    boom: -1,
  }
}

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function neighbors(i: number, cols: number, rows: number): number[] {
  const r = Math.floor(i / cols)
  const c = i % cols
  const out: number[] = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue
      const rr = r + dr
      const cc = c + dc
      if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) out.push(rr * cols + cc)
    }
  }
  return out
}

function placeMines(g: Game, safe: number, seed: number): Game {
  const { cols, rows, mines: count } = g.level
  const n = cols * rows
  const rand = rng(seed)
  const ids = Array.from({ length: n }, (_, i) => i).filter((i) => i !== safe)
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  const mines = new Array<boolean>(n).fill(false)
  for (const i of ids.slice(0, count)) mines[i] = true
  const counts = mines.map((_, i) =>
    neighbors(i, cols, rows).reduce((s, k) => s + (mines[k] ? 1 : 0), 0),
  )
  return { ...g, mines, counts }
}

/** Reveal cells (flood filling zeros). Requires mines to be placed. */
function floodReveal(g: Game, starts: number[]): Game {
  const { cols, rows } = g.level
  const mines = g.mines!
  const revealed = g.revealed.slice()
  const stack = starts.slice()
  let boom = -1
  while (stack.length) {
    const i = stack.pop()!
    if (revealed[i] || g.flagged[i]) continue
    revealed[i] = true
    if (mines[i]) {
      boom = i
      continue
    }
    if (g.counts[i] === 0) stack.push(...neighbors(i, cols, rows))
  }
  if (boom >= 0) {
    return {
      ...g,
      revealed: revealed.map((r, i) => r || mines[i]),
      status: 'lost',
      boom,
    }
  }
  const total = cols * rows - g.level.mines
  const won = revealed.filter(Boolean).length === total
  return {
    ...g,
    revealed,
    status: won ? 'won' : 'playing',
    flagged: won ? mines.slice() : g.flagged,
  }
}

function reducer(g: Game, a: Act): Game {
  if (a.t === 'new') return fresh(a.level)
  if (g.status === 'won' || g.status === 'lost') return g
  if (a.t === 'flag') {
    if (g.revealed[a.i]) return g
    const flagged = g.flagged.slice()
    flagged[a.i] = !flagged[a.i]
    return { ...g, flagged }
  }
  if (a.t === 'reveal') {
    if (g.revealed[a.i]) return reducer(g, { t: 'chord', i: a.i })
    if (g.flagged[a.i]) return g
    const base = g.mines ? g : placeMines(g, a.i, a.seed)
    return floodReveal(base, [a.i])
  }
  // chord
  if (!g.mines || !g.revealed[a.i] || g.counts[a.i] === 0) return g
  const { cols, rows } = g.level
  const near = neighbors(a.i, cols, rows)
  if (near.filter((k) => g.flagged[k]).length !== g.counts[a.i]) return g
  return floodReveal(
    g,
    near.filter((k) => !g.flagged[k] && !g.revealed[k]),
  )
}

/** `?seed=N` (read once) makes mine placement deterministic, for testing. */
const FIXED_SEED = (() => {
  try {
    const v = new URLSearchParams(window.location.search).get('seed')
    return v !== null && /^\d+$/.test(v) ? Number(v) : null
  } catch {
    return null
  }
})()
const newSeed = () => FIXED_SEED ?? Math.floor(Math.random() * 2 ** 31)

// ---- best times ----
const BEST_KEY = 'evalsweeper-best'
function readBest(): Record<string, number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as Record<string, number>) : {}
  } catch {
    return {}
  }
}
function writeBest(b: Record<string, number>) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b))
  } catch {
    // Storage unavailable; best times just aren't remembered.
  }
}

// ---- seven-segment counter ----
const SEGMENTS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
}
const SEG_SHAPES: Record<string, string> = {
  a: '2,1 10,1 12,3 10,5 2,5 0,3',
  b: '13,4 15,6 15,12 13,14 11,12 11,6',
  c: '13,16 15,18 15,24 13,26 11,24 11,18',
  d: '2,25 10,25 12,27 10,29 2,29 0,27',
  e: '-1,16 1,14 3,16 3,24 1,26 -1,24',
  f: '-1,4 1,2 3,4 3,12 1,14 -1,12',
  g: '2,13 10,13 12,15 10,17 2,17 0,15',
}

function Digit({ ch }: { ch: string }) {
  const on = SEGMENTS[ch] ?? ''
  return (
    <svg viewBox='-2 0 19 30' className='es-digit' aria-hidden='true'>
      {Object.entries(SEG_SHAPES).map(([k, pts]) => (
        <polygon
          key={k}
          points={pts}
          className={on.includes(k) ? 'es-seg es-seg--on' : 'es-seg'}
        />
      ))}
    </svg>
  )
}

function Counter({ value, label }: { value: number; label: string }) {
  const v = Math.max(-99, Math.min(999, value))
  const text =
    v < 0 ? `-${String(-v).padStart(2, '0')}` : String(v).padStart(3, '0')
  return (
    <div className='es-counter' role='img' aria-label={`${label}: ${v}`}>
      {[...text].map((ch, i) => (
        <Digit key={i} ch={ch} />
      ))}
    </div>
  )
}

// ---- the board ----
interface BoardProps {
  game: Game
  focus: number
  onFocus: (i: number) => void
  onPress: (down: boolean) => void
  dispatch: (a: Act) => void
}

function cellLabel(g: Game, i: number): string {
  const { cols } = g.level
  const pos = `Row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`
  if (g.flagged[i] && !g.revealed[i]) {
    return g.status === 'lost' && g.mines && !g.mines[i]
      ? `${pos}, wrongly flagged`
      : `${pos}, flagged`
  }
  if (!g.revealed[i]) return `${pos}, hidden`
  if (g.mines?.[i]) return `${pos}, regression`
  const n = g.counts[i]
  return n ? `${pos}, ${n} adjacent` : `${pos}, empty`
}

const Board = memo(function Board({
  game: g,
  focus,
  onFocus,
  onPress,
  dispatch,
}: BoardProps) {
  const { cols, rows } = g.level
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const timer = useRef<number | null>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const lastTouch = useRef(0)

  const cancelTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => cancelTimer, [])
  useEffect(() => {
    const up = () => onPress(false)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [onPress])

  const idx = (e: { currentTarget: HTMLElement }) =>
    Number(e.currentTarget.dataset.i)

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    const i = idx(e)
    cancelTimer()
    fired.current = false
    origin.current = null
    if (e.pointerType === 'touch') {
      lastTouch.current = Date.now()
      origin.current = { x: e.clientX, y: e.clientY }
      timer.current = window.setTimeout(() => {
        timer.current = null
        fired.current = true
        dispatch({ t: 'flag', i })
        onPress(false)
      }, LONG_PRESS_MS)
    }
    if (e.button === 0 && !g.revealed[i] && !g.flagged[i]) onPress(true)
  }
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const o = origin.current
    if (
      o &&
      timer.current !== null &&
      Math.hypot(e.clientX - o.x, e.clientY - o.y) > LONG_PRESS_SLOP
    ) {
      cancelTimer()
    }
  }
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    const i = idx(e)
    onFocus(i)
    if (fired.current) {
      // The long press already flagged; don't also reveal.
      fired.current = false
      return
    }
    dispatch({ t: 'reveal', i, seed: newSeed() })
  }
  const cellOf = (e: MouseEvent<HTMLElement>) =>
    (e.target as HTMLElement).closest<HTMLElement>('[data-i]')
  const onContextMenu = (e: MouseEvent<HTMLElement>) => {
    e.preventDefault()
    // A touch long-press is handled by the timer; some browsers also fire this.
    if (Date.now() - lastTouch.current < 1500) return
    const t = cellOf(e)
    if (t) {
      onFocus(Number(t.dataset.i))
      dispatch({ t: 'flag', i: Number(t.dataset.i) })
    }
  }
  const onAuxClick = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 1) return
    e.preventDefault()
    const t = cellOf(e)
    if (t) dispatch({ t: 'chord', i: Number(t.dataset.i) })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const r = Math.floor(focus / cols)
    const c = focus % cols
    let next = focus
    if (e.key === 'ArrowLeft') next = r * cols + Math.max(0, c - 1)
    else if (e.key === 'ArrowRight') next = r * cols + Math.min(cols - 1, c + 1)
    else if (e.key === 'ArrowUp') next = Math.max(0, r - 1) * cols + c
    else if (e.key === 'ArrowDown') next = Math.min(rows - 1, r + 1) * cols + c
    else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault()
      dispatch({ t: 'flag', i: focus })
      return
    } else return
    e.preventDefault()
    onFocus(next)
    refs.current[next]?.focus()
  }

  const lost = g.status === 'lost'
  const cells = Array.from({ length: cols * rows }, (_, i) => {
    const rev = g.revealed[i]
    const isMine = !!g.mines?.[i]
    const flag = g.flagged[i] && !rev
    const wrong = flag && lost && !isMine
    const cls = [
      'es-cell',
      rev ? 'es-cell--open' : '',
      rev && isMine ? 'es-cell--mine' : '',
      g.boom === i ? 'es-cell--boom' : '',
    ]
      .filter(Boolean)
      .join(' ')
    let content: ReactNode = null
    if (rev && isMine) content = '🐛'
    else if (rev && g.counts[i] > 0)
      content = (
        <span style={{ color: NUM_COLORS[g.counts[i]] }}>{g.counts[i]}</span>
      )
    else if (wrong) content = <span className='es-wrong'>🐛</span>
    else if (flag) content = '🚩'
    return (
      <button
        key={i}
        type='button'
        data-i={i}
        ref={(el) => {
          refs.current[i] = el
        }}
        className={cls}
        tabIndex={i === focus ? 0 : -1}
        aria-label={cellLabel(g, i)}
        onFocus={() => onFocus(i)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={cancelTimer}
        onPointerCancel={cancelTimer}
        onPointerLeave={cancelTimer}
        onClick={onClick}
      >
        {content}
      </button>
    )
  })
  return (
    <div
      className='es-grid'
      role='group'
      aria-label='Evalsweeper board'
      style={{ gridTemplateColumns: `repeat(${cols}, var(--es-cell))` }}
      onKeyDown={onKeyDown}
      onContextMenu={onContextMenu}
      onAuxClick={onAuxClick}
    >
      {cells}
    </div>
  )
})

// ---- the app ----
function useViewport() {
  const [vp, setVp] = useState(() => ({
    narrow: matchMedia(NARROW_QUERY).matches,
    vw: window.innerWidth,
  }))
  useEffect(() => {
    const on = () =>
      setVp({ narrow: matchMedia(NARROW_QUERY).matches, vw: window.innerWidth })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return vp
}

export function Evalsweeper({ id, close }: AppComponentProps<object>) {
  const { windows, setGeom } = useWindows()
  const { narrow, vw } = useViewport()
  const [game, dispatch] = useReducer(reducer, LEVELS[0], fresh)
  const [elapsed, setElapsed] = useState(0)
  const [pressed, setPressed] = useState(false)
  const [focus, setFocus] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [best, setBest] = useState(readBest)
  const rootRef = useRef<HTMLDivElement>(null)

  const { level, status } = game
  const available = useMemo(
    () =>
      LEVELS.filter(
        (l) => !narrow || l.cols * MIN_PHONE_CELL <= vw - PHONE_GUTTER,
      ),
    [narrow, vw],
  )
  const cell = narrow
    ? Math.max(
        MIN_PHONE_CELL,
        Math.min(MAX_PHONE_CELL, Math.floor((vw - PHONE_GUTTER) / level.cols)),
      )
    : CELL

  const startLevel = useCallback((l: Level) => {
    dispatch({ t: 'new', level: l })
    setElapsed(0)
    setPressed(false)
    setFocus(0)
  }, [])

  // Window width follows the board (height is content-sized).
  const geom = windows.find((w) => w.id === id)?.geom
  const wantW = level.cols * CELL + CHROME
  useEffect(() => {
    if (!geom || narrow) return
    const x = Math.max(0, Math.min(geom.x, window.innerWidth - wantW))
    if (Math.abs(geom.w - wantW) > 0.5 || x !== geom.x) {
      setGeom(id, { ...geom, x, w: wantW, h: undefined })
    }
  }, [geom, narrow, wantW, id, setGeom])

  // Phones can't fit the bigger boards: fall back to the largest that fits.
  if (!available.includes(level)) startLevel(available.at(-1) ?? LEVELS[0])

  // Timer: starts on the first reveal, stops at 999 or when the game ends.
  useEffect(() => {
    if (status !== 'playing') return
    const t0 = Date.now()
    const iv = window.setInterval(
      () => setElapsed(Math.min(999, Math.floor((Date.now() - t0) / 1000) + 1)),
      250,
    )
    return () => window.clearInterval(iv)
  }, [status])

  // Record a best time on a win (state adjusted during render, storage in an effect).
  const [seenStatus, setSeenStatus] = useState<Status>(status)
  if (seenStatus !== status) {
    setSeenStatus(status)
    if (status === 'won') {
      const prev = best[level.id]
      if (prev === undefined || elapsed < prev) {
        setBest({ ...best, [level.id]: elapsed })
      }
    }
  }
  useEffect(() => {
    if (status === 'won') writeBest(best)
  }, [status, best])

  // Close the Game menu on an outside click.
  useEffect(() => {
    if (!menuOpen) return
    const away = (e: globalThis.PointerEvent) => {
      const menu = rootRef.current?.querySelector('.es-menu')
      if (!menu?.contains(e.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [menuOpen])

  const flagsLeft =
    level.mines - game.flagged.reduce((s, f) => s + (f ? 1 : 0), 0)
  const face =
    status === 'lost'
      ? '😵'
      : status === 'won'
        ? '😎'
        : pressed
          ? '😮'
          : '🙂'
  const text =
    status === 'lost' ? LOSS_TEXT : status === 'won' ? WIN_TEXT : IDLE_TEXT
  const bestTime = best[level.id]

  return (
    <div
      className='es'
      ref={rootRef}
      data-autofocus
      tabIndex={-1}
      style={{ '--es-cell': `${cell}px` } as CSSProperties}
    >
      <div
        className='es-menubar'
        onKeyDown={(e) => {
          if (e.key === 'Escape' && menuOpen) {
            e.preventDefault()
            setMenuOpen(false)
          }
        }}
      >
        <div className='es-menu'>
          <button
            type='button'
            className='es-menu-btn'
            aria-haspopup='menu'
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <u>G</u>ame
          </button>
          {menuOpen && (
            <ul className='es-menu-list' role='menu'>
              <li role='none'>
                <button
                  role='menuitem'
                  type='button'
                  onClick={() => {
                    setMenuOpen(false)
                    startLevel(level)
                  }}
                >
                  <span className='es-check' />
                  New
                </button>
              </li>
              <li role='separator' className='es-sep' />
              {available.map((l) => (
                <li role='none' key={l.id}>
                  <button
                    role='menuitemradio'
                    aria-checked={l === level}
                    type='button'
                    onClick={() => {
                      setMenuOpen(false)
                      startLevel(l)
                    }}
                  >
                    <span className='es-check'>{l === level ? '✓' : ''}</span>
                    {l.name} {l.cols}x{l.rows}/{l.mines}
                  </button>
                </li>
              ))}
              <li role='separator' className='es-sep' />
              <li role='none'>
                <button
                  role='menuitem'
                  type='button'
                  onClick={() => {
                    setMenuOpen(false)
                    close()
                  }}
                >
                  <span className='es-check' />
                  Exit
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>
      <div className='es-panel'>
        <div className='es-head'>
          <Counter value={flagsLeft} label='Regressions left' />
          <button
            type='button'
            className='es-face'
            aria-label='Restart'
            onClick={() => startLevel(level)}
          >
            {face}
          </button>
          <Counter value={elapsed} label='Seconds elapsed' />
        </div>
        <div className='es-board'>
          <Board
            game={game}
            focus={focus}
            onFocus={setFocus}
            onPress={setPressed}
            dispatch={dispatch}
          />
        </div>
        <p className='es-status' role='status'>
          {text}
        </p>
        {bestTime !== undefined && (
          <p className='es-best'>
            Best ({level.name}): {bestTime}s
          </p>
        )}
      </div>
    </div>
  )
}
