const key = 'slop-modern-lite'
function preference() {
  try {
    return globalThis.localStorage?.getItem(key) === '1'
  } catch {
    return false
  }
}
export const graphics = { lite: preference(), available: true }
export function chooseLite(value: boolean) {
  graphics.lite = value
  try {
    globalThis.localStorage?.setItem(key, value ? '1' : '0')
  } catch {
    /* Session only. */
  }
}
