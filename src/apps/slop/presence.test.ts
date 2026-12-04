import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { enter, notice } from './actors.ts'
import {
  blocksPlayer,
  canAttack,
  FLAKY_BLINK,
  FLAKY_TELL,
  FLAKY_THERE,
  holdsTile,
  isShown,
  occupiesTile,
  sensesPlayer,
  toolReaches,
  toolStopsAt,
} from './presence.ts'
import type { Actor, Game } from './rules.ts'
import { gameOf } from './testkit.ts'

// A slop at (3,2), a Green PR at (6,2) and a Flaky Test at (9,2), all far from the player.
const HALL = ['############E#', '#............#', '#.>s..w..u...#', '#............#', '##############']

const kindOf = { slop: 0, greenpr: 1, flakytest: 2 } as const

/** One problem from a fresh HALL, put in a state. */
function stateOf(kind: keyof typeof kindOf, set: (g: Game, a: Actor) => void = () => {}): Actor {
  const g = gameOf(HALL)
  const a = g.actors[kindOf[kind]]
  assert.equal(a.kind, kind)
  if (a.kind === 'flakytest') a.flicker = 0
  set(g, a)
  return a
}

const QUESTIONS = ['blocksPlayer', 'holdsTile', 'occupiesTile', 'toolReaches', 'stops:linter', 'stops:evals', 'isShown', 'canAttack', 'sensesPlayer']
const answers = (a: Actor) =>
  [
    blocksPlayer(a),
    holdsTile(a),
    occupiesTile(a),
    toolReaches(a),
    toolStopsAt(a, 'linter'),
    toolStopsAt(a, 'evals'),
    isShown(a),
    canAttack(a),
    sensesPlayer(a),
  ].map((b) => (b ? 'yes' : 'no'))

describe('presence', () => {
  // One row per state, one column per question (in QUESTIONS order).
  // A disguised Green PR only stands, so its canAttack never comes up.
  const table: [string, () => Actor, string][] = [
    ['ordinary live problem', () => stateOf('slop'), 'yes yes yes yes yes yes yes yes yes'],
    ['disguised Green PR', () => stateOf('greenpr'), 'no  yes yes yes no  yes yes yes no '],
    ['found-out Green PR', () => stateOf('greenpr', notice), 'yes yes yes yes yes yes yes yes yes'],
    ['Flaky Test there', () => stateOf('flakytest'), 'yes yes yes yes yes yes yes yes yes'],
    [
      'Flaky Test in its tell, blinked off',
      () => stateOf('flakytest', (_, a) => (a.flicker = FLAKY_THERE - FLAKY_TELL + FLAKY_BLINK)),
      'yes yes yes yes yes yes no  yes yes',
    ],
    ['Flaky Test gone', () => stateOf('flakytest', (_, a) => (a.flicker = FLAKY_THERE)), 'no  no  yes no  no  no  no  no  yes'],
    ['resolving', () => stateOf('slop', (_, a) => enter(a, 'resolving')), 'no  no  no  no  no  no  yes no  no '],
    ['resolved', () => stateOf('slop', (_, a) => enter(a, 'resolved')), 'no  no  no  no  no  no  yes no  no '],
  ]
  for (const [name, make, row] of table) {
    it(`answers for a ${name}`, () => {
      const got = answers(make())
      assert.deepEqual(
        Object.fromEntries(QUESTIONS.map((q, i) => [q, got[i]])),
        Object.fromEntries(QUESTIONS.map((q, i) => [q, row.split(/\s+/).filter(Boolean)[i]])),
      )
    })
  }

  it('lets the Eval Suite, and the verifier, stop at a disguised Green PR that the linter and unit test pass', () => {
    const a = stateOf('greenpr')
    assert.deepEqual(
      (['linter', 'unittest', 'evals', 'verifier'] as const).map((t) => toolStopsAt(a, t)),
      [false, false, true, true],
    )
  })
})
