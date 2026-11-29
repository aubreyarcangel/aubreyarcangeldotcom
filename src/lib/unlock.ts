/** Older builds remembered the jailbreak under this key; it now lasts one page load. */
const LEGACY_KEY = 'latentspace.unlocked'

/** Storage can throw (private mode, blocked cookies): ignore it. */
export function forgetLegacyUnlock() {
  try {
    window.localStorage.removeItem(LEGACY_KEY)
  } catch {
    // Nothing stored, or nothing we can reach.
  }
}
