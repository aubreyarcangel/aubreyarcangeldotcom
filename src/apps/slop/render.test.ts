import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { surface } from './art.ts'
import { blankHud, createPainter, SCREEN_H, SCREEN_W } from './render.ts'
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
