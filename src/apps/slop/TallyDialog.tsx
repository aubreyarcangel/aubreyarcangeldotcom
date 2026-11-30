import { useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { formatTime, ratingFor } from './format.ts'
import './win95.css'
import './TallyDialog.css'

export interface TallyView {
  floor: number
  floorName: string
  timeSeconds: number
  parSeconds: number
  resolved: number
  resolvedTotal: number
  resolvedPct: number
  gpus: number
  gpusTotal: number
  gpuPct: number
  secrets: number
  secretsTotal: number
  secretPct: number
  /** The under-budget (time) bonus alone. */
  timeBonus: number
  /** The bonus for each ratio at 100%, 0 otherwise. */
  resolvedBonus: number
  gpuBonus: number
  secretBonus: number
  score: number
  best: number
  isNewBest: boolean
}

export interface TallyDialogProps {
  tally: TallyView
  hasNextFloor: boolean
  onNext(): void
  onRetry(): void
}

interface Row {
  label: string
  value: string
  /** A 100% bonus shown beside the value. */
  bonus?: number
  wide?: boolean
}

/** The small line under the heading. */
export const MODEL_LINE = 'MODEL: NUMBER ONE THIS WEEK'

const ratio = (n: number, total: number, pct: number) => `${n}/${total}  ${pct}%`

export function TallyDialog({ tally: t, hasNextFloor, onNext, onRetry }: TallyDialogProps) {
  const primary = useRef<HTMLButtonElement>(null)
  /**
   * A key pressed after the dialog opened. Until then a keyboard click is
   * ignored: in Firefox the release of the Space that flipped DEPLOY would
   * otherwise click the button that just took focus.
   */
  const freshKey = useRef(false)
  useEffect(() => {
    primary.current?.focus()
  }, [])
  const guard = (act: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    // detail 0: activated by a key, not a pointer.
    if (e.detail === 0 && !freshKey.current) return
    act()
  }

  const title = `Floor ${t.floor} Complete - ${t.floorName}`
  const rows: Row[] = [
    { label: `Time (par ${formatTime(t.parSeconds)})`, value: formatTime(t.timeSeconds) },
    { label: 'Resolved', value: `${t.resolvedPct}%`, bonus: t.resolvedBonus },
    { label: 'GPUs', value: ratio(t.gpus, t.gpusTotal, t.gpuPct), bonus: t.gpuBonus },
    { label: 'Secrets', value: ratio(t.secrets, t.secretsTotal, t.secretPct), bonus: t.secretBonus },
    { label: 'Under budget bonus', value: `+${t.timeBonus}`, wide: true },
  ]

  return (
    // tabIndex -1: a click on the dialog's text keeps focus in the dialog.
    <div
      className='tally'
      role='dialog'
      aria-label={title}
      tabIndex={-1}
      onKeyDownCapture={(e) => {
        if (!e.repeat) freshKey.current = true
      }}
    >
      <div className='tally-title'>{title}</div>
      <div className='tally-body'>
        <p className='tally-heading'>Deployment successful.</p>
        <p className='tally-model'>{MODEL_LINE}</p>
        <dl className='tally-rows'>
          {rows.map((r) => (
            <div key={r.label} className={r.wide ? 'tally-row tally-row--bonus' : 'tally-row'}>
              <dt>{r.label}</dt>
              <dd>
                {r.value}
                {r.bonus ? <span className='tally-plus'>{`+${r.bonus}`}</span> : null}
              </dd>
            </div>
          ))}
          <div className='tally-row tally-row--score'>
            <dt>Score</dt>
            <dd>{t.score}</dd>
          </div>
          <div className='tally-row'>
            <dt>Best</dt>
            <dd>
              {t.best}
              {t.isNewBest ? ' New best!' : ''}
            </dd>
          </div>
        </dl>
        <p className='tally-rating'>{ratingFor(t)}</p>
        <div className='tally-buttons'>
          <button
            type='button'
            ref={hasNextFloor ? primary : undefined}
            data-initial-focus={hasNextFloor || undefined}
            disabled={!hasNextFloor}
            onClick={guard(onNext)}
          >
            Next Floor
          </button>
          <button
            type='button'
            ref={hasNextFloor ? undefined : primary}
            data-initial-focus={!hasNextFloor || undefined}
            onClick={guard(onRetry)}
          >
            Retry Floor
          </button>
        </div>
        {!hasNextFloor && <p className='tally-note'>More floors coming soon.</p>}
      </div>
    </div>
  )
}
