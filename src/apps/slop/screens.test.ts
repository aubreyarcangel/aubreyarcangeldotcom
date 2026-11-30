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
} from './screens.ts'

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

describe('title without sound', () => {
  it('drops the footer and the M row', () => {
    const on = surface(320, 200)
    const off = surface(320, 200)
    drawTitle(on, { touch: false, blink: true })
    drawTitle(off, { touch: false, blink: true, sound: false })
    // The footer row (y 188) is plain backdrop without sound.
    const row = (s: typeof on, y: number) => s.px.subarray(y * 320, (y + 7) * 320)
    const blank = surface(320, 200)
    drawTitle(blank, { touch: true, blink: false, sound: false })
    assert.ok(row(on, 188).some((v, i) => v !== row(off, 188)[i]))
    assert.deepEqual([...row(off, 188)], [...row(blank, 188)])
  })
})

describe('title sound footer', () => {
  it('says whether sound is on', () => {
    const off = surface(320, 200)
    const on = surface(320, 200)
    drawTitle(off, { touch: false, blink: true, sound: true })
    drawTitle(on, { touch: false, blink: true, sound: true, soundOn: true })
    const row = (s: typeof on) => [...s.px.subarray(188 * 320, 195 * 320)]
    assert.notDeepEqual(row(on), row(off))
    assert.ok(FOOTER_ON.length <= 28 && FOOTER.length <= 28)
  })
})
