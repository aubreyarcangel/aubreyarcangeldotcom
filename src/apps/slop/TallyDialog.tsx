import { useEffect, useRef } from 'react'
import { formatTime, percent, ratingFor } from './format.ts'
import './TallyDialog.css'

export interface TallyView {
  floor: number
  floorName: string
  timeSeconds: number
  parSeconds: number
  resolved: number
  resolvedTotal: number
  gpus: number
  gpusTotal: number
  secrets: number
  secretsTotal: number
  bonus: number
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

const ratio = (n: number, total: number) => `${n}/${total}  ${percent(n, total)}%`

export function TallyDialog({ tally: t, hasNextFloor, onNext, onRetry }: TallyDialogProps) {
  const primary = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    primary.current?.focus()
  }, [])

  const title = `Floor ${t.floor} Complete - ${t.floorName}`
  const rows: [string, string][] = [
    [`Time (par ${formatTime(t.parSeconds)})`, formatTime(t.timeSeconds)],
    ['Resolved', `${percent(t.resolved, t.resolvedTotal)}%`],
    ['GPUs', ratio(t.gpus, t.gpusTotal)],
    ['Secrets', ratio(t.secrets, t.secretsTotal)],
    ['Under budget bonus', `+${t.bonus}`],
  ]

  return (
    // tabIndex -1: a click on the dialog's text keeps focus in the dialog.
    <div className="tally" role="dialog" aria-label={title} tabIndex={-1}>
      <div className="tally-title">{title}</div>
      <div className="tally-body">
        <p className="tally-heading">Deployment successful.</p>
        <dl className="tally-rows">
          {rows.map(([k, v]) => (
            <div
              key={k}
              className={k === 'Under budget bonus' ? 'tally-row tally-row--bonus' : 'tally-row'}
            >
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <div className="tally-row tally-row--score">
            <dt>Score</dt>
            <dd>{t.score}</dd>
          </div>
          <div className="tally-row">
            <dt>Best</dt>
            <dd>
              {t.best}
              {t.isNewBest ? ' New best!' : ''}
            </dd>
          </div>
        </dl>
        <p className="tally-rating">{ratingFor(t)}</p>
        <div className="tally-buttons">
          <button
            type="button"
            ref={hasNextFloor ? primary : undefined}
            data-initial-focus={hasNextFloor || undefined}
            disabled={!hasNextFloor}
            onClick={onNext}
          >
            Next Floor
          </button>
          <button
            type="button"
            ref={hasNextFloor ? undefined : primary}
            data-initial-focus={!hasNextFloor || undefined}
            onClick={onRetry}
          >
            Retry Floor
          </button>
        </div>
        {!hasNextFloor && <p className="tally-note">More floors coming soon.</p>}
      </div>
    </div>
  )
}
