import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getArt } from './art.ts'
import type { Surface } from './art.ts'
import { getSprites, TOOL_H, TOOL_W } from './sprites.ts'

const sp = getSprites()
const problems = Object.entries(sp.problems)
const toolSets = Object.entries(sp.tools)

/** Every frame has the pixel buffer its size says, and draws something. */
function assertDrawn(s: Surface, w: number, h: number, name: string): void {
  assert.equal(s.w, w, `${name}: width`)
  assert.equal(s.h, h, `${name}: height`)
  assert.equal(s.px.length, w * h, `${name}: pixel count`)
  assert.ok(
    s.px.some((c) => c !== 0),
    `${name} is fully transparent`,
  )
}

const same = (a: Surface, b: Surface) => a.px.every((c, i) => c === b.px[i])

describe('world sprites', () => {
  it('are 64x64: every problem frame, pickup and key', () => {
    for (const [kind, set] of problems) {
      const frames: [string, Surface][] = [
        ['stand', set.stand],
        ...set.walk.map((s, i): [string, Surface] => [`walk ${i}`, s]),
        ...set.attack.map((s, i): [string, Surface] => [`attack ${i}`, s]),
        ['pain', set.pain],
        ...set.resolving.map((s, i): [string, Surface] => [`resolving ${i}`, s]),
        ['resolved', set.resolved],
      ]
      for (const [name, s] of frames) assertDrawn(s, 64, 64, `${kind} ${name}`)
    }
    for (const [kind, s] of Object.entries(sp.pickups)) assertDrawn(s, 64, 64, `pickup ${kind}`)
    for (const [k, s] of Object.entries(getArt().keys)) assertDrawn(s, 64, 64, `key ${k}`)
  })

  it('give every problem four walk frames, two attack frames and three resolving frames', () => {
    for (const [kind, set] of problems) {
      // view.ts picks walk[frame & 3]; a missing frame would draw nothing.
      assert.equal(set.walk.length, 4, `${kind} walk`)
      assert.equal(set.attack.length, 2, `${kind} attack`)
      assert.equal(set.resolving.length, 3, `${kind} resolving`)
    }
  })

  it('walk frames are not all the same picture', () => {
    for (const [kind, set] of problems) {
      assert.ok(
        set.walk.some((s) => !same(s, set.walk[0])),
        `${kind} walks in place`,
      )
    }
  })
})

describe('tool sprites', () => {
  it('are 112x80 in hand and 24x12 as status bar icons', () => {
    assert.equal(TOOL_W, 112)
    assert.equal(TOOL_H, 80)
    for (const [kind, t] of toolSets) {
      assertDrawn(t.idle, 112, 80, `${kind} idle`)
      t.fire.forEach((s, i) => assertDrawn(s, 112, 80, `${kind} fire ${i}`))
      assertDrawn(t.icon, 24, 12, `${kind} icon`)
    }
  })

  it('have four fire frames, and the first one differs from idle', () => {
    for (const [kind, t] of toolSets) {
      assert.equal(t.fire.length, 4, `${kind} fire`)
      assert.ok(!same(t.fire[0], t.idle), `${kind} fire 0 matches idle`)
    }
  })
})

describe('faces', () => {
  it('are 32x32: the partner faces and the art faces', () => {
    const f = sp.faces
    const all: [string, Surface][] = [
      ...f.normal.map((s, i): [string, Surface] => [`normal ${i}`, s]),
      ...f.pleased.map((s, i): [string, Surface] => [`pleased ${i}`, s]),
      ...f.cheerful.map((s, i): [string, Surface] => [`cheerful ${i}`, s]),
      ['hurt', f.hurt],
      ['low', f.low],
      ['happy', f.happy],
      ['blank', f.blank],
      ...getArt().faces.map((s, i): [string, Surface] => [`art ${i}`, s]),
    ]
    for (const [name, s] of all) assertDrawn(s, 32, 32, `face ${name}`)
  })

  it('give every resting set three looks: left, ahead, right', () => {
    for (const set of [sp.faces.normal, sp.faces.pleased, sp.faces.cheerful]) {
      assert.equal(set.length, 3)
      assert.ok(!same(set[0], set[1]) && !same(set[1], set[2]))
    }
  })
})
