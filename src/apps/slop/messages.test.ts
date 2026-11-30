import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { F5 } from './art.ts'
import { MSG } from './common.ts'
import { listFiles, ROOT } from '../../textGuardsLib.ts'

describe('status messages', () => {
  // Numbers are worst cases: wider than anything the rules can add.
  const all = Object.values(MSG).map((m) => (typeof m === 'function' ? m(9999) : m))

  it('are capitals, at most 28 characters, and use known glyphs', () => {
    assert.ok(all.length > 0)
    for (const s of all) {
      assert.equal(s, s.toUpperCase(), s)
      assert.ok(s.length <= 28, `${s} is ${s.length} characters`)
      for (const ch of s) assert.ok(F5.g[ch], `${s}: no glyph for ${ch}`)
    }
  })

  it('are the only text passed to say()', () => {
    const bad: string[] = []
    for (const file of listFiles(['src/apps/slop'])) {
      if (!/\.ts$/.test(file) || file.endsWith('.test.ts')) continue
      readFileSync(`${ROOT}/${file}`, 'utf8').split('\n').forEach((line, i) => {
        if (/\bsay\(\s*\w+\s*,\s*['"`]/.test(line)) bad.push(`${file}:${i + 1}: ${line.trim()}`)
      })
    }
    assert.deepEqual(bad, [], `say() needs a MSG entry in common.ts:\n  ${bad.join('\n  ')}\n`)
  })
})
