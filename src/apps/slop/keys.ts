/**
 * Key routing for the game window, kept free of the DOM so it can be tested.
 * `routeKey` says whether a keydown is the game's and which input it is;
 * Slop.tsx hands that input to the session, whose gate decides what it may
 * do (a start key on the title starts the game, during a pause it resumes).
 * Every action except 'pass' calls preventDefault, which also keeps the key
 * from the window frame (it ignores handled keys, so Esc does not close it).
 */

/** Which screen the game is on when the key arrives. */
export type Screen = 'title' | 'playing' | 'paused' | 'exceeded' | 'complete'

export interface KeyState {
  screen: Screen
  helpOpen: boolean
  tallyOpen: boolean
  /** Mouse look is on, or was released a moment ago (by this same Esc press). */
  lockGuard: boolean
}

export interface KeyMods {
  ctrl: boolean
  alt: boolean
  meta: boolean
  repeat: boolean
}

export type KeyAction =
  /** Not the game's key: leave it to the browser and the window. */
  | { kind: 'pass' }
  /** The game's key, but nothing to do (a repeat, or a key to keep from the browser). */
  | { kind: 'swallow' }
  | { kind: 'closeHelp' }
  /** Esc on the tally: keep the window open and put focus on its main button. */
  | { kind: 'focusDialog' }
  | { kind: 'pause' }
  | { kind: 'sound' }
  | { kind: 'help' }
  /** A start key on the title, retry or paused screen: it starts the game or resumes. */
  | { kind: 'press' }
  | { kind: 'use' }
  | { kind: 'tool'; slot: 1 | 2 | 3 | 4 }
  /** A held key: movement, run or the tool. */
  | { kind: 'hold'; code: string }

/** Keys the game owns while playing (by `e.code`, so layouts don't matter). */
export const GAME_CODES: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ShiftLeft',
  'ShiftRight',
  'Space',
  'KeyE',
  'KeyF',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
])

/**
 * Keys that leave the title, retry, or resume from a pause: any letter,
 * digit (top row or keypad), Space, Enter or arrow. Tab, Esc, modifiers
 * alone, function and lock keys stay with the browser. H and M are routed
 * to help and sound before this is asked.
 */
const isStartKey = (code: string) =>
  /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right))$/.test(code) ||
  code === 'Space' ||
  code === 'Enter' ||
  code === 'NumpadEnter'

const PASS: KeyAction = { kind: 'pass' }
const SWALLOW: KeyAction = { kind: 'swallow' }

export function routeKey(state: KeyState, code: string, mods: KeyMods): KeyAction {
  const { screen, helpOpen, tallyOpen } = state
  if (code === 'Escape') {
    if (helpOpen) return { kind: 'closeHelp' }
    if (tallyOpen) return { kind: 'focusDialog' }
    if (screen === 'playing') return { kind: 'pause' }
    // The press that released mouse look (and paused) must not also close the window.
    if (state.lockGuard) return SWALLOW
    return PASS
  }
  // F1 is help here, never the browser's, whatever is open.
  if (code === 'F1') {
    if (helpOpen || tallyOpen || mods.repeat) return SWALLOW
    return { kind: 'help' }
  }
  // The tally dialog's buttons need Enter, Space and Tab; the help panel owns the keys while it is up.
  if (helpOpen || tallyOpen) return PASS
  // Modifier shortcuts (Ctrl+F, Cmd+W, ...) belong to the browser.
  if (mods.ctrl || mods.alt || mods.meta) return PASS
  if (code === 'KeyM') return mods.repeat ? SWALLOW : { kind: 'sound' }
  if (code === 'KeyH') return mods.repeat ? SWALLOW : { kind: 'help' }
  // Before play any start key is the game's, and a held one must not start it twice.
  if (screen === 'title' || screen === 'exceeded' || screen === 'paused') {
    if (!isStartKey(code)) return PASS
    return mods.repeat ? SWALLOW : { kind: 'press' }
  }
  if (screen !== 'playing' || !GAME_CODES.has(code)) return PASS
  if (code === 'Space' || code === 'KeyE') return mods.repeat ? SWALLOW : { kind: 'use' }
  if (code.startsWith('Digit')) return { kind: 'tool', slot: Number(code.slice(5)) as 1 | 2 | 3 | 4 }
  return { kind: 'hold', code }
}
