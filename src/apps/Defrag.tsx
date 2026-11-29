import { Button } from '@react95/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWindows } from '../wm/context.ts'

// Block kinds.
const FREE = 0
const NEED = 1
const FORGOT = 2
const SYSTEM = 3

const COLS = 48
const ROWS = 14
const CELL = 10
const SYSTEM_BLOCKS = 36
const COLORS: Record<number, string> = {
  [FREE]: '#ffffff',
  [NEED]: '#0000a8',
  [FORGOT]: '#d00000',
  [SYSTEM]: '#202020',
}
const LEGEND: [number, string][] = [
  [NEED, 'Tokens you need'],
  [FORGOT, 'Tokens you forgot'],
  [SYSTEM, 'System prompt (unmovable)'],
  [FREE, 'Free space'],
]
const DONE_TEXT =
  'Compaction complete. 640K context window free. Some details may have been lost.'

/** A pseudo-random but stable fragmented layout. */
function fragmented(): number[] {
  let seed = 95
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  return Array.from({ length: COLS * ROWS }, (_, i) => {
    if (i < SYSTEM_BLOCKS) return SYSTEM
    const r = rand()
    return r < 0.45 ? NEED : r < 0.65 ? FORGOT : FREE
  })
}

/** What the grid looks like when compaction is finished. */
function compacted(grid: number[]): number[] {
  const need = grid.filter((k) => k === NEED).length
  return grid.map((_, i) =>
    i < SYSTEM_BLOCKS ? SYSTEM : i < SYSTEM_BLOCKS + need ? NEED : FREE,
  )
}

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Phase = 'running' | 'paused' | 'stopped' | 'done'

export function Defrag() {
  const { open } = useWindows()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const initial = useMemo(() => fragmented(), [])
  const reduced = useMemo(() => prefersReducedMotion(), [])
  // Mutable simulation state; the canvas is redrawn from it.
  const sim = useRef({ grid: reduced ? compacted(initial) : initial.slice(), p: SYSTEM_BLOCKS })
  const needTotal = useMemo(
    () => initial.filter((k) => k === NEED).length,
    [initial],
  )
  const [phase, setPhase] = useState<Phase>(reduced ? 'done' : 'running')
  const [percent, setPercent] = useState(reduced ? 100 : 0)
  const [legend, setLegend] = useState(false)
  const [run, setRun] = useState(0)

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { grid, p } = sim.current
    grid.forEach((kind, i) => {
      const x = (i % COLS) * CELL
      const y = Math.floor(i / COLS) * CELL
      ctx.fillStyle = COLORS[kind]
      ctx.fillRect(x, y, CELL - 1, CELL - 1)
    })
    if (phase !== 'done') {
      // Highlight the write head.
      ctx.fillStyle = '#00a000'
      ctx.fillRect((p % COLS) * CELL, Math.floor(p / COLS) * CELL, CELL - 1, CELL - 1)
    }
  }, [phase])

  useEffect(() => draw())

  useEffect(() => {
    if (phase !== 'running') return
    const id = window.setInterval(() => {
      const s = sim.current
      const { grid } = s
      // Pull the next block we need into the write head, swapping places.
      let q = s.p
      while (q < grid.length && grid[q] !== NEED) q++
      if (q >= grid.length) {
        for (let i = s.p; i < grid.length; i++) grid[i] = FREE
        s.p = grid.length
        setPercent(100)
        setPhase('done')
        open('error-dialog', {
          title: 'Disk Defragmenter',
          kind: 'info',
          message: DONE_TEXT,
        })
        return
      }
      ;[grid[s.p], grid[q]] = [grid[q], grid[s.p]]
      s.p++
      setPercent(
        Math.min(99, Math.round(((s.p - SYSTEM_BLOCKS) / needTotal) * 100)),
      )
      draw()
    }, 60)
    return () => window.clearInterval(id)
  }, [phase, run, needTotal, open, draw])

  const restart = () => {
    sim.current = { grid: initial.slice(), p: SYSTEM_BLOCKS }
    setPercent(0)
    setRun((n) => n + 1)
    setPhase('running')
  }

  const status =
    phase === 'done'
      ? DONE_TEXT
      : phase === 'stopped'
        ? `Compaction stopped at ${percent}%.`
        : phase === 'paused'
          ? `Compaction paused at ${percent}%.`
          : `Compacting context window… ${percent}% complete`

  return (
    <div className='defrag' data-autofocus tabIndex={-1}>
      <p className='defrag-status' role='status'>
        {status}
      </p>
      <div className='pane defrag-pane'>
        <canvas
          ref={canvasRef}
          width={COLS * CELL}
          height={ROWS * CELL}
          role='img'
          aria-label='Context window blocks being compacted'
        />
      </div>
      <div className='defrag-buttons'>
        {!reduced && (
          <>
            <Button
              disabled={phase === 'done' || phase === 'stopped'}
              onClick={() => setPhase('stopped')}
            >
              Stop
            </Button>
            <Button
              disabled={phase === 'done' || phase === 'stopped'}
              onClick={() => setPhase(phase === 'paused' ? 'running' : 'paused')}
            >
              {phase === 'paused' ? 'Resume' : 'Pause'}
            </Button>
          </>
        )}
        <Button aria-pressed={legend} onClick={() => setLegend((v) => !v)}>
          Legend
        </Button>
        {!reduced && (phase === 'done' || phase === 'stopped') && (
          <Button onClick={restart}>Start over</Button>
        )}
      </div>
      {legend && (
        <ul className='defrag-legend'>
          {LEGEND.map(([kind, label]) => (
            <li key={kind}>
              <span style={{ background: COLORS[kind] }} aria-hidden /> {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
