export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function percent(count: number, total: number): number {
  if (!(total > 0)) return 100
  return Math.max(0, Math.min(100, Math.round((count / total) * 100)))
}

export function ratingFor(opts: {
  timeSeconds: number
  parSeconds: number
  resolved: number
  resolvedTotal: number
  gpus: number
  gpusTotal: number
  secrets: number
  secretsTotal: number
}): string {
  const atOrUnderPar = opts.timeSeconds <= opts.parSeconds
  const complete =
    percent(opts.resolved, opts.resolvedTotal) === 100 &&
    percent(opts.gpus, opts.gpusTotal) === 100 &&
    percent(opts.secrets, opts.secretsTotal) === 100
  if (complete && atOrUnderPar) return 'Perfect. Nothing left to review.'
  if (opts.timeSeconds === opts.parSeconds) return 'On par. Exactly as estimated.'
  if (atOrUnderPar) return 'Under par. Standup will be short.'
  return 'Over par. The estimate was optimistic.'
}
