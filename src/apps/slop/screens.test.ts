import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { F5, fillRect, measure, pack, surface } from './art.ts'
import {
  ALL_SCREEN_STRINGS,
  CONTROLS_DESKTOP,
  CONTROLS_TOUCH,
  EXCEEDED_BODY,
  EXCEEDED_HEADLINE,
  EXCEEDED_RETRY_KEY,
  EXCEEDED_RETRY_TOUCH,
  FOOTER,
  FOOTER_ON,
  START_KEY,
  START_TOUCH,
  SUBTITLE,
  drawExceeded,
  drawPaused,
  drawTitle,
  paintExceeded,
  paintTitle,
  screenKey,
} from './screens.ts'
import { createStill } from './still.ts'
import { newGame } from './rules.ts'
import { LEVEL1 } from './level1.ts'

describe('screen strings', () => {
  it('are capitals, at most 28 characters, and use known glyphs', () => {
    for (const s of ALL_SCREEN_STRINGS) {
      assert.equal(s, s.toUpperCase(), s)
      assert.ok(s.length <= 28, `${s} is ${s.length}`)
      for (const ch of s) assert.ok(F5.g[ch], `${s}: no glyph for ${ch}`)
    }
  })
  it('fit inside 320 px', () => {
    for (const s of ALL_SCREEN_STRINGS) assert.ok(measure(s) <= 320, s)
    assert.ok(measure('SLOP 3D', F5, 4) <= 320 - 2 * 60)
  })
  it('fit their layout columns', () => {
    for (const [k] of CONTROLS_DESKTOP.concat(CONTROLS_TOUCH)) assert.ok(measure(k) <= 98, k)
    for (const [, a] of CONTROLS_DESKTOP.concat(CONTROLS_TOUCH)) assert.ok(measure(a) <= 90, a)
    for (const s of [EXCEEDED_HEADLINE, ...EXCEEDED_BODY]) assert.ok(measure(s) <= 240 - 58 - 8, s)
    for (const s of [EXCEEDED_RETRY_KEY, EXCEEDED_RETRY_TOUCH]) assert.ok(measure(s) + 24 <= 240 - 16, s)
    for (const s of [SUBTITLE, START_KEY, START_TOUCH, FOOTER, FOOTER_ON]) assert.ok(measure(s) <= 300, s)
  })
})

describe('drawing', () => {
  const same = (a: Uint32Array, b: Uint32Array) => a.length === b.length && a.every((v, i) => v === b[i])
  const opaque = (px: Uint32Array) => px.every((v) => v >>> 24 === 0xff)

  it('title and exceeded fully cover the surface and differ by variant', () => {
    for (const draw of [drawTitle, drawExceeded]) {
      const a = surface(320, 200)
      const b = surface(320, 200)
      const c = surface(320, 200)
      draw(a, { touch: false, blink: true })
      draw(b, { touch: true, blink: true })
      draw(c, { touch: false, blink: false })
      assert.ok(opaque(a.px) && opaque(b.px) && opaque(c.px))
      assert.ok(!same(a.px, b.px))
      assert.ok(!same(a.px, c.px))
    }
  })
  it('is deterministic', () => {
    const a = surface(320, 200)
    const b = surface(320, 200)
    drawTitle(a, { touch: false, blink: true })
    drawTitle(b, { touch: false, blink: true })
    assert.ok(same(a.px, b.px))
  })
  it('paused draws over the existing pixels without clearing them', () => {
    const s = surface(320, 200)
    const bg = pack('#704030')
    fillRect(s, 0, 0, 320, 200, bg)
    drawPaused(s)
    assert.equal(s.px[0], bg)
    assert.equal(s.px[199 * 320 + 319], bg)
    assert.notEqual(s.px[100 * 320 + 160], bg)
    assert.ok(s.px.some((v) => v !== bg))
  })
})

describe('title sound footer', () => {
  it('says whether sound is on', () => {
    const off = surface(320, 200)
    const on = surface(320, 200)
    drawTitle(off, { touch: false, blink: true })
    drawTitle(on, { touch: false, blink: true, soundOn: true })
    const row = (s: typeof on) => [...s.px.subarray(188 * 320, 195 * 320)]
    assert.notDeepEqual(row(on), row(off))
    assert.ok(FOOTER_ON.length <= 28 && FOOTER.length <= 28)
  })
})

describe('cached full screens', () => {
  const same = (a: Uint32Array, b: Uint32Array) => a.every((v, i) => v === b[i])
  /** A surface with junk in it, so a screen that left pixels alone would show. */
  const dirty = (seed: number) => {
    const s = surface(320, 200)
    for (let i = 0; i < s.px.length; i++) s.px[i] = (Math.imul(i + seed, 2654435761) | 0xff000000) >>> 0
    return s
  }
  const titleOpts = [false, true].flatMap((touch) =>
    [false, true].flatMap((blink) => [false, true].map((soundOn) => ({ touch, blink, soundOn }))),
  )
  const exceededOpts = [false, true].flatMap((touch) => [false, true].map((blink) => ({ touch, blink })))

  it('have a key per picture: every option of both screens gets its own', () => {
    const keys = [
      ...titleOpts.map((o) => screenKey('title', o)),
      ...exceededOpts.map((o) => screenKey('exceeded', o)),
      ...exceededOpts.map((o) => screenKey('exceeded', { ...o, soundOn: true })),
    ]
    assert.equal(new Set(keys.slice(0, 12)).size, 12, 'all twelve differ')
    assert.deepEqual(keys.slice(12), keys.slice(8, 12), 'the exceeded screen ignores sound, as its picture does')
  })

  it('draw what the uncached painters draw, for every option, first time and again', () => {
    for (let pass = 0; pass < 2; pass++) {
      for (const o of titleOpts) {
        const a = dirty(1)
        const b = dirty(2)
        drawTitle(a, o)
        paintTitle(b, o)
        assert.ok(same(a.px, b.px), `title ${JSON.stringify(o)} pass ${pass}`)
      }
      for (const o of exceededOpts) {
        const a = dirty(3)
        const b = dirty(4)
        drawExceeded(a, o)
        paintExceeded(b, o)
        assert.ok(same(a.px, b.px), `exceeded ${JSON.stringify(o)} pass ${pass}`)
      }
    }
  })
  it('follow blink, sound and touch changes, and title to exceeded to title', () => {
    const shown = dirty(5)
    const want = dirty(6)
    const steps: ['title' | 'exceeded', { touch: boolean; blink: boolean; soundOn?: boolean }][] = [
      ['title', { touch: false, blink: true, soundOn: false }],
      ['title', { touch: false, blink: false, soundOn: false }],
      ['title', { touch: false, blink: false, soundOn: true }],
      ['title', { touch: true, blink: false, soundOn: true }],
      ['exceeded', { touch: true, blink: false }],
      ['exceeded', { touch: true, blink: true }],
      ['exceeded', { touch: false, blink: true }],
      ['title', { touch: true, blink: false, soundOn: true }],
      ['title', { touch: false, blink: true, soundOn: false }],
      ['exceeded', { touch: false, blink: true }],
    ]
    for (const [screen, o] of steps) {
      if (screen === 'title') {
        drawTitle(shown, o)
        paintTitle(want, o)
      } else {
        drawExceeded(shown, o)
        paintExceeded(want, o)
      }
      assert.ok(same(shown.px, want.px), `${screen} ${JSON.stringify(o)}`)
    }
  })
  it('do not hand out their kept picture to be scribbled on', () => {
    const a = dirty(7)
    drawTitle(a, { touch: false, blink: true })
    fillRect(a, 0, 0, 320, 200, pack('#ff0000'))
    const b = surface(320, 200)
    const c = surface(320, 200)
    drawTitle(b, { touch: false, blink: true })
    paintTitle(c, { touch: false, blink: true })
    assert.ok(same(b.px, c.px))
  })
  it('paint a surface of another size from scratch', () => {
    const a = surface(330, 210)
    const b = surface(330, 210)
    drawTitle(a, { touch: false, blink: true })
    paintTitle(b, { touch: false, blink: true })
    assert.ok(same(a.px, b.px))
  })
})

describe('the paused picture memory', () => {
  const game = () => newGame(LEVEL1, { seed: 3 })
  it('is stale until drawn, then fresh for the same inputs', () => {
    const g = game()
    const still = createStill()
    assert.equal(still.fresh(g, null, 0), false)
    still.drawn(g, null, 0)
    assert.equal(still.fresh(g, null, 0), true)
  })
  it('goes stale when anything shown changes', () => {
    const g = game()
    const still = createStill()
    still.drawn(g, 'LINE', 0.5)
    assert.equal(still.fresh(g, 'OTHER', 0.5), false, 'partner line')
    assert.equal(still.fresh(g, null, 0.5), false, 'line gone')
    assert.equal(still.fresh(g, 'LINE', 0.25), false, 'pickup flash')
    assert.equal(still.fresh(game(), 'LINE', 0.5), false, 'another game')
    g.tic++
    assert.equal(still.fresh(g, 'LINE', 0.5), false, 'tic')
    still.drawn(g, 'LINE', 0.5)
    g.message = 'NEW MESSAGE'
    assert.equal(still.fresh(g, 'LINE', 0.5), false, 'message')
    still.drawn(g, 'LINE', 0.5)
    g.phase = 'exceeded'
    assert.equal(still.fresh(g, 'LINE', 0.5), false, 'phase')
  })
  it('goes stale on reset, even for the same game and tic', () => {
    const g = game()
    const still = createStill()
    still.drawn(g, null, 0)
    still.reset()
    assert.equal(still.fresh(g, null, 0), false)
  })
})
