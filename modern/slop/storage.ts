const KEY = 'slop-modern-records'

/**
 * Best scores, one per floor. The score carries from floor to floor, so a
 * floor's best is the best run total at the end of that floor.
 */
export interface Records {
  /** Floor 1's best (the key kept from when there was one floor). */
  best: number
  /** The best of each later floor, by floor number. */
  later: Record<number, number>
  furthestFloor: number
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

const defaultStore = (): Store | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0

const laterOf = (v: unknown): Record<number, number> => {
  const out: Record<number, number> = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [k, score] of Object.entries(v)) {
    const floor = Number(k)
    if (Number.isInteger(floor) && floor > 1 && num(score)) out[floor] = num(score)
  }
  return out
}

export function loadRecords(store: Store | undefined = defaultStore()): Records {
  try {
    const raw: unknown = JSON.parse(store?.getItem(KEY) ?? '{}')
    const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    return { best: num(o.best), later: laterOf(o.later), furthestFloor: num(o.furthestFloor) }
  } catch {
    return { best: 0, later: {}, furthestFloor: 0 }
  }
}

/** Record a finished floor's score. Returns that floor's best and whether this score set it. */
export function saveRecords(
  score: number,
  floor: number,
  store: Store | undefined = defaultStore(),
): { best: number; isNewBest: boolean } {
  const prev = loadRecords(store)
  const s = num(score)
  const was = floor === 1 ? prev.best : (prev.later[floor] ?? 0)
  const best = Math.max(was, s)
  const next: Records = {
    best: floor === 1 ? best : prev.best,
    later: floor === 1 ? prev.later : { ...prev.later, [floor]: best },
    furthestFloor: Math.max(prev.furthestFloor, num(floor)),
  }
  try {
    store?.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode or full storage: the records just won't persist.
  }
  return { best, isNewBest: s > was }
}
