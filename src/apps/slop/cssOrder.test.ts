import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const DIR = new URL('.', import.meta.url)

// The cascade follows import order: each app stylesheet builds on win95.css,
// so a file importing both imports win95.css first (an import sort breaks this).
describe('Slop 3D stylesheet order', () => {
  for (const file of readdirSync(DIR).filter((f) => /\.tsx?$/.test(f))) {
    const sheets = [...readFileSync(new URL(file, DIR), 'utf8').matchAll(/^import ['"]\.\/([^'"]+\.css)['"]/gm)].map((m) => m[1])
    if (!sheets.includes('win95.css')) continue
    it(`${file} imports win95.css before its own stylesheets`, () => {
      assert.equal(sheets[0], 'win95.css', `stylesheets in order: ${sheets.join(', ')}`)
    })
  }
})
