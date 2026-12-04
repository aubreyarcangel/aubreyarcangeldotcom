import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { routeKey } from './keys.ts'
import type { KeyMods, KeyState, Screen } from './keys.ts'

const NO_MODS: KeyMods = { ctrl: false, alt: false, meta: false, repeat: false }
const at = (screen: Screen, patch: Partial<KeyState> = {}): KeyState => ({
  screen,
  helpOpen: false,
  tallyOpen: false,
  lockGuard: false,
  ...patch,
})
const kind = (state: KeyState, code: string, mods: Partial<KeyMods> = {}) => routeKey(state, code, { ...NO_MODS, ...mods }).kind

const BROWSER_KEYS = ['Tab', 'F5', 'F12', 'CapsLock', 'NumLock', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'AltLeft', 'MetaLeft', 'ContextMenu']
const START_KEYS = [
  'Enter',
  'NumpadEnter',
  'Space',
  'KeyA',
  'KeyE',
  'KeyF',
  'KeyQ',
  'KeyW',
  'KeyZ',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Digit0',
  'Digit1',
  'Digit4',
  'Digit9',
  'Numpad0',
  'Numpad7',
]
const NOT_START_KEYS = ['NumpadAdd', 'NumpadDecimal', 'Minus', 'Backquote', 'Backspace', 'Home', 'PageDown', 'Insert', 'Delete']

describe('routeKey: title and context exceeded', () => {
  for (const screen of ['title', 'exceeded'] as const) {
    it(`${screen}: any letter, digit, Space, Enter or arrow is a press (the session starts the game)`, () => {
      for (const code of START_KEYS) assert.equal(kind(at(screen), code), 'press', code)
    })
    it(`${screen}: browser keys pass through untouched`, () => {
      for (const code of BROWSER_KEYS) assert.equal(kind(at(screen), code), 'pass', code)
      // Shift+Tab is Tab with Shift held: e.code is still Tab.
      assert.equal(kind(at(screen), 'Tab'), 'pass')
      assert.equal(kind(at(screen), 'Tab', { repeat: true }), 'pass')
    })
    it(`${screen}: punctuation and editing keys do not advance`, () => {
      for (const code of NOT_START_KEYS) assert.equal(kind(at(screen), code), 'pass', code)
    })
    it(`${screen}: Ctrl, Alt or Cmd shortcuts pass`, () => {
      assert.equal(kind(at(screen), 'KeyW', { meta: true }), 'pass')
      assert.equal(kind(at(screen), 'Enter', { ctrl: true }), 'pass')
      assert.equal(kind(at(screen), 'KeyM', { alt: true }), 'pass')
      assert.equal(kind(at(screen), 'KeyQ', { ctrl: true }), 'pass')
      assert.equal(kind(at(screen), 'Digit1', { meta: true }), 'pass')
    })
    it(`${screen}: a held key does not advance twice`, () => {
      assert.equal(kind(at(screen), 'Space', { repeat: true }), 'swallow')
    })
    it(`${screen}: Esc may close the window`, () => {
      assert.equal(kind(at(screen), 'Escape'), 'pass')
    })
  }
  it('M and H work on the title instead of starting', () => {
    assert.equal(kind(at('title'), 'KeyM'), 'sound')
    assert.equal(kind(at('title'), 'KeyH'), 'help')
    assert.equal(kind(at('title'), 'F1'), 'help')
    assert.equal(kind(at('title'), 'KeyH', { repeat: true }), 'swallow')
  })
  it('M and H keep sound and help on the context-exceeded screen and the pause', () => {
    for (const screen of ['exceeded', 'paused'] as const) {
      assert.equal(kind(at(screen), 'KeyM'), 'sound', screen)
      assert.equal(kind(at(screen), 'KeyH'), 'help', screen)
    }
  })
})

describe('routeKey: playing', () => {
  const s = at('playing')
  it('Esc pauses instead of closing the window', () => {
    assert.equal(kind(s, 'Escape'), 'pause')
    assert.equal(kind(at('playing', { lockGuard: true }), 'Escape'), 'pause')
  })
  it('movement, run and fire are held; Space and E use; digits pick a tool', () => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowRight', 'ShiftLeft', 'KeyF'])
      assert.deepEqual(routeKey(s, code, NO_MODS), { kind: 'hold', code })
    assert.equal(kind(s, 'Space'), 'use')
    assert.equal(kind(s, 'KeyE'), 'use')
    assert.equal(kind(s, 'KeyE', { repeat: true }), 'swallow')
    assert.deepEqual(routeKey(s, 'Digit3', NO_MODS), { kind: 'tool', slot: 3 })
  })
  it('other keys and shortcuts pass', () => {
    for (const code of ['Tab', 'F5', 'F12', 'CapsLock', 'Enter', 'KeyQ']) assert.equal(kind(s, code), 'pass', code)
    assert.equal(kind(s, 'KeyW', { ctrl: true }), 'pass')
  })
  it('M toggles sound, H and F1 open help', () => {
    assert.equal(kind(s, 'KeyM'), 'sound')
    assert.equal(kind(s, 'KeyM', { repeat: true }), 'swallow')
    assert.equal(kind(s, 'KeyH'), 'help')
    assert.equal(kind(s, 'F1'), 'help')
  })
})

describe('routeKey: paused by Esc', () => {
  const s = at('paused')
  it('any letter, digit, Space, Enter or arrow is a press (the session resumes)', () => {
    for (const code of START_KEYS) assert.equal(kind(s, code), 'press', code)
    assert.equal(kind(s, 'KeyW', { repeat: true }), 'swallow')
  })
  it('browser keys and Shift alone pass', () => {
    for (const code of [...BROWSER_KEYS, ...NOT_START_KEYS]) assert.equal(kind(s, code), 'pass', code)
    assert.equal(kind(s, 'KeyQ', { ctrl: true }), 'pass')
  })
  it('a second Esc may close the window, but not the press that released mouse look', () => {
    assert.equal(kind(s, 'Escape'), 'pass')
    assert.equal(kind(at('paused', { lockGuard: true }), 'Escape'), 'swallow')
  })
})

describe('routeKey: help open', () => {
  for (const screen of ['title', 'playing', 'paused'] as const) {
    const s = at(screen, { helpOpen: true })
    it(`${screen}: Esc closes help only`, () => {
      assert.equal(kind(s, 'Escape'), 'closeHelp')
      assert.equal(kind(s, 'Escape', { meta: true }), 'closeHelp')
    })
    it(`${screen}: F1 is swallowed, never the browser's help`, () => {
      assert.equal(kind(s, 'F1'), 'swallow')
      assert.equal(kind(s, 'F1', { repeat: true }), 'swallow')
    })
    it(`${screen}: other keys belong to the panel`, () => {
      for (const code of ['Tab', 'Enter', 'Space', 'KeyW', 'KeyH', 'KeyM', 'ArrowLeft']) assert.equal(kind(s, code), 'pass', code)
    })
  }
})

describe('routeKey: tally open', () => {
  const s = at('complete', { tallyOpen: true })
  it('Esc keeps the window open and goes to the dialog', () => {
    assert.equal(kind(s, 'Escape'), 'focusDialog')
  })
  it('F1 is swallowed', () => {
    assert.equal(kind(s, 'F1'), 'swallow')
  })
  it('Enter, Space and Tab reach the buttons; nothing starts or moves', () => {
    for (const code of ['Enter', 'Space', 'Tab', 'KeyW', 'KeyM', 'KeyH', 'Digit1']) assert.equal(kind(s, code), 'pass', code)
    assert.equal(kind(s, 'Tab', { ctrl: true }), 'pass')
  })
})
