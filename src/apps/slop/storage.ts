const KEY = 'slop-records'

export interface Records {
  best: number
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

export function loadRecords(store: Store | undefined = defaultStore()): Records {
  try {
    const raw: unknown = JSON.parse(store?.getItem(KEY) ?? '{}')
    const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    return { best: num(o.best), furthestFloor: num(o.furthestFloor) }
  } catch {
    return { best: 0, furthestFloor: 0 }
  }
}

export function saveRecords(
  score: number,
  floor: number,
  store: Store | undefined = defaultStore(),
): Records & { isNewBest: boolean } {
  const prev = loadRecords(store)
  const s = num(score)
  const isNewBest = s > prev.best
  const next = {
    best: Math.max(prev.best, s),
    furthestFloor: Math.max(prev.furthestFloor, num(floor)),
  }
  try {
    store?.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode or full storage: the records just won't persist.
  }
  return { ...next, isNewBest }
}
