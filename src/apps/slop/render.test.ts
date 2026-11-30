import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { surface } from './art.ts'
import { blankHud, BOX, createPainter, readoutFit, SCREEN_H, SCREEN_W } from './render.ts'
import type { RenderWorld, ViewExtras } from './render.ts'

/** An 8x8 room: walls all round, open inside. */
function room(x: number, y: number, angle: number): RenderWorld {
  const n = 8
  const walls = new Uint8Array(n * n)
  for (let i = 0; i < n; i++) walls[i] = walls[(n - 1) * n + i] = walls[i * n] = walls[i * n + n - 1] = 1
  return { level: { size: n, walls, doorAt: new Int8Array(n * n).fill(-1) }, doors: [], exitOn: false, player: { x, y, angle } }
}
const extras = (): ViewExtras => ({ sprites: [], toolView: null, hurtFlash: 0, pickupFlash: 0, hud: blankHud() })

describe('walls', () => {
  it('fill every column even with the player exactly on a wall face', () => {
    const painter = createPainter()
    const f = surface(SCREEN_W, SCREEN_H)
    // Far from any wall the top row of the view is ceiling.
    painter.paint(f, room(4.5, 4.5, Math.PI), extras(), { kind: 'none' })
    const ceiling = f.px[0]
    // On the face of the west wall (x = 1), looking at it: the wall fills the view.
    painter.paint(f, room(1, 4.5, Math.PI), extras(), { kind: 'none' })
    const row = 2 * SCREEN_W
    let open = 0
    for (let x = 0; x < SCREEN_W; x++) if (f.px[row + x] === ceiling) open++
    assert.equal(open, 0, `${open} columns show ceiling at the top of the view`)
  })
})

describe('status readouts', () => {
  const fit = (main: string, box: keyof typeof BOX, affix = {}) => readoutFit(main, BOX[box], affix)
  // The affixes and air each box uses (see drawStatus).
  const SCORE = { air: 2 }
  const gpus = (total: number) => ({ post: `/${total}` })

  it('keep the big styles for everyday values', () => {
    assert.equal(fit('1', 'floor').style, 0)
    assert.equal(fit('123456', 'score', SCORE).style, 2)
    assert.deepEqual(fit('3', 'gpus', gpus(5)), { style: 1, pre: '', post: '/5', width: 18, room: 18 })
  })

  it('shrink rather than clip: floor 100, an 8-digit score, two-digit GPU counts', () => {
    const cases: [string, keyof typeof BOX, object][] = [
      ['10', 'floor', {}],
      ['100', 'floor', {}],
      ['12345678', 'score', SCORE],
      ['99999999', 'score', SCORE],
      ['3', 'gpus', gpus(12)],
      ['10', 'gpus', gpus(12)],
      ['12', 'gpus', gpus(12)],
      ['99', 'gpus', gpus(99)],
      ['9999.99', 'cost', { pre: '$', air: 2, fullAffix: true }],
    ]
    for (const [main, box, affix] of cases) {
      const f = fit(main, box, affix)
      assert.ok(f.width <= f.room, `${box} ${main}: ${f.width} px in ${f.room}`)
    }
    // Two-digit GPU counts leave the total out rather than cut it off.
    assert.equal(fit('10', 'gpus', gpus(12)).post, '')
    assert.equal(fit('3', 'gpus', gpus(12)).post, '/12')
  })
})
