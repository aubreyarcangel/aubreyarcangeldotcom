/**
 * m:ss, rounded up to the whole second: a time over par never shows as par
 * (180.4 s reads 3:01), and a time at or under par never shows as over it.
 */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The rating line. Percentages come from the tally (rules.ts `percent`), so they match the bonuses. */
export function ratingFor(opts: {
  timeSeconds: number
  parSeconds: number
  resolvedPct: number
  gpuPct: number
  secretPct: number
}): string {
  const atOrUnderPar = opts.timeSeconds <= opts.parSeconds
  const complete = opts.resolvedPct === 100 && opts.gpuPct === 100 && opts.secretPct === 100
  if (complete && atOrUnderPar) return 'Perfect. Nothing left to review.'
  // On par: the shown time equals the par (within its last second).
  if (atOrUnderPar && Math.ceil(opts.timeSeconds) === opts.parSeconds) return 'On par. Exactly as estimated.'
  if (atOrUnderPar) return 'Under par. Standup will be short.'
  return 'Over par. The estimate was optimistic.'
}
