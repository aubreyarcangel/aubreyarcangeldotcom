import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ABOUT_TEXT, HELP_SECTIONS, helpSectionsFor, NO_CANVAS_MESSAGE, spriteSurface } from './helpText.ts'
import type { SpriteKey } from './helpText.ts'
import { PROBLEM_SPECS } from './actors.ts'
import { TOOL_SLOTS } from './tools.ts'

const entries = HELP_SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.entries))

describe('help text', () => {
  it('has every section once, in order', () => {
    assert.deepEqual(
      HELP_SECTIONS.map((s) => s.id),
      ['controls', 'problems', 'tools', 'pickups', 'about'],
    )
  })

  it('gives every entry a name and a description', () => {
    for (const e of entries) {
      assert.ok(e.name.trim(), 'entry without a name')
      assert.ok(e.description.trim(), `${e.name} has no description`)
    }
    assert.ok(ABOUT_TEXT.length > 0 && NO_CANVAS_MESSAGE.length > 0)
  })

  it('draws every sprite key from a sprite that exists', () => {
    const keyed = entries.filter((e) => e.sprite)
    assert.equal(keyed.length, Object.keys(PROBLEM_SPECS).length + TOOL_SLOTS.length + 7 + 3, 'problems, tools, pickups, keys and the switch')
    for (const e of keyed) {
      const s = spriteSurface(e.sprite!)
      assert.ok(s && s.w > 0 && s.h > 0 && s.px.some((p) => p !== 0), `${e.name}: no sprite for ${e.sprite}`)
    }
    assert.equal(spriteSurface('problem:nothing' as SpriteKey), undefined)
  })

  it('lists only the problems that are built', () => {
    const problems = HELP_SECTIONS.find((s) => s.id === 'problems')!.groups[0]!.entries
    assert.deepEqual(
      problems.map((e) => e.name),
      ['Slop', 'Hallucination', 'Runaway Loop', 'Green PR', 'Overthinker', 'Sub-agent', 'Flaky Test', 'Trash Mountain'],
    )
  })

  it('lists the phone controls first on a touch screen and the keyboard first elsewhere', () => {
    const titles = (touch: boolean) => helpSectionsFor(touch).find((s) => s.id === 'controls')!.groups.map((g) => g.title)
    assert.deepEqual(titles(false), ['Keyboard and mouse', 'Phone'])
    assert.deepEqual(titles(true), ['Phone', 'Keyboard and mouse'])
    const phone = helpSectionsFor(true).find((s) => s.id === 'controls')!.groups[0]
    assert.deepEqual(
      phone.entries.map((e) => e.name),
      ['Left pad', 'CHECK', 'USE', 'TOOL', 'SOUND', '?'],
    )
    assert.equal(helpSectionsFor(false), HELP_SECTIONS)
    assert.deepEqual(
      helpSectionsFor(true).map((s) => s.id),
      HELP_SECTIONS.map((s) => s.id),
    )
  })
})
