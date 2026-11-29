const KEY = 'latentspace.unlocked'

/** Storage can throw (private mode, blocked cookies): fail closed. */
export function readUnlocked(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function saveUnlocked() {
  try {
    window.localStorage.setItem(KEY, '1')
  } catch {
    // Works without storage; it just isn't remembered.
  }
}
