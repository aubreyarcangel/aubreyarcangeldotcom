/**
 * `?seed=N` (read once at load) makes the games deterministic, for testing:
 * Evalsweeper places its mines with it and FreeCell deals game #N.
 */
export const FIXED_SEED: number | null = (() => {
  try {
    const v = new URLSearchParams(window.location.search).get('seed')
    return v !== null && /^\d+$/.test(v) ? Number(v) : null
  } catch {
    return null
  }
})()
