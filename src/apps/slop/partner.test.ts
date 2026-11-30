import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { F5 } from './art.ts'
import { CHATTY_GAP_TICS, LINE_TICS, PARTNER_LINES, createPartner } from './partner.ts'
import type { PartnerCue } from './partner.ts'

const cues = Object.keys(PARTNER_LINES) as PartnerCue[]

describe('partner lines', () => {
  it('are capitals, at most 28 characters, and drawable', () => {
    for (const c of cues)
      for (const l of PARTNER_LINES[c]) {
        assert.equal(l, l.toUpperCase(), l)
        assert.ok(l.length <= 28, `${l} is ${l.length}`)
        for (const ch of l) assert.ok(F5.g[ch], `${l}: no glyph for ${ch}`)
      }
  })
  it('has no duplicates within a cue', () => {
    for (const c of cues) assert.equal(new Set(PARTNER_LINES[c]).size, PARTNER_LINES[c].length)
  })
})

describe('createPartner', () => {
  it('shows a line for about three seconds, then expires', () => {
    const p = createPartner(1)
    const l = p.cue('floorStart', 100)
    assert.ok(l)
    assert.equal(p.current(100), l)
    assert.equal(p.current(100 + LINE_TICS - 1), l)
    assert.equal(p.current(100 + LINE_TICS), null)
  })
  it('never repeats a cue line twice in a row', () => {
    const p = createPartner(7)
    let prev: string | null = null
    for (let i = 0; i < 200; i++) {
      const l = p.cue('idle', i * 1000)
      assert.ok(l)
      assert.notEqual(l, prev)
      prev = l
    }
  })
  it('is deterministic for a seed and varies across seeds', () => {
    const run = (seed: number) => {
      const p = createPartner(seed)
      return Array.from({ length: 12 }, (_, i) => p.cue('floorComplete', i * 1000))
    }
    assert.deepEqual(run(5), run(5))
    assert.notDeepEqual(run(5), run(6))
  })
  it('rate-limits resolved and hurt to once every six seconds', () => {
    for (const c of ['resolved', 'hurt'] as const) {
      const p = createPartner(3)
      assert.ok(p.cue(c, 1000))
      assert.equal(p.cue(c, 1000 + LINE_TICS + 10), null)
      assert.equal(p.cue(c, 1000 + CHATTY_GAP_TICS - 1), null)
      assert.ok(p.cue(c, 1000 + CHATTY_GAP_TICS))
    }
  })
  it('does not replace a showing line with an ordinary cue', () => {
    const p = createPartner(2)
    const first = p.cue('floorStart', 0)
    assert.equal(p.cue('idle', 10), null)
    assert.equal(p.cue('resolved', 10), null)
    assert.equal(p.current(10), first)
  })
  it('lets important cues replace a showing line', () => {
    for (const c of ['lowContext', 'floorComplete', 'restart', 'secret'] as const) {
      const p = createPartner(2)
      p.cue('floorStart', 0)
      const l = p.cue(c, 10)
      assert.ok(l, c)
      assert.ok(PARTNER_LINES[c].includes(l))
      assert.equal(p.current(10), l)
      assert.equal(p.current(10 + LINE_TICS), null)
    }
  })
  it('starts a new floor with its own line, replacing the last floor\'s', () => {
    const p = createPartner(2)
    p.cue('floorComplete', 0)
    const l = p.cue('floorStart', 10)
    assert.ok(l && PARTNER_LINES.floorStart.includes(l))
    assert.equal(p.current(10), l)
  })
  it('accepts a new ordinary cue once the line has expired', () => {
    const p = createPartner(2)
    p.cue('floorStart', 0)
    assert.ok(p.cue('idle', LINE_TICS))
  })
  it('does not rate-limit a suppressed chatty cue', () => {
    const p = createPartner(4)
    p.cue('floorStart', 0)
    assert.equal(p.cue('hurt', 5), null)
    assert.ok(p.cue('hurt', LINE_TICS))
  })
})
