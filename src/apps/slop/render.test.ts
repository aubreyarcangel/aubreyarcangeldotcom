import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { F3, F5, fillRect, getArt, measure, pack, SCREEN_H, SCREEN_W, surface } from './art.ts'
import type { Surface } from './art.ts'
import { blankHud, BOX, createPainter, readoutFit, VIEW_H } from './render.ts'
import type { Hud, RenderWorld, ViewExtras, WorldSprite } from './render.ts'
import { PUSH_TICS, WALL } from './rules.ts'
import { getSprites } from './sprites.ts'
import { TOOL_NAMES } from './view.ts'

/** An 8x8 room: walls all round, open inside. */
function room(x: number, y: number, angle: number): RenderWorld & { level: { walls: Uint8Array; doorAt: Int8Array } } {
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

  it('have a texture for every wall id, in rules.WALL order', () => {
    const { walls } = getArt()
    assert.equal(walls.length, Math.max(...Object.values(WALL)) + 1, 'art.ts walls: one texture per WALL id, plus the unused 0')
    for (const [name, id] of Object.entries(WALL)) assert.ok(walls[id].px.some((p) => p !== 0), `no texture for WALL.${name}`)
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

// ---------------------------------------------------------------- pixel helpers

/** The view's half-width on the camera plane: about 66 degrees across (see render.ts). */
const PLANE = 0.66
/** Pixels per tile at distance 1, so a wall at distance d is PROJ / d rows tall. */
const PROJ = SCREEN_W / 2 / PLANE
/** Rows well inside every wall column these tests look at (the nearest is about 86 tall, the farthest about 54). */
const MID_ROWS = [60, 100] as const
/** The camera position across the view for screen column x. */
const camOf = (x: number) => (2 * (x + 0.5)) / SCREEN_W - 1

/** A painted frame of `world` with the given sprites. */
function paintOf(world: RenderWorld, sprites: WorldSprite[] = [], hud: Hud = blankHud()): Surface {
  const f = surface(SCREEN_W, SCREEN_H)
  createPainter().paint(f, world, { ...extras(), sprites, hud }, { kind: 'none' })
  return f
}

/** Multiply a packed pixel's RGB by s/256, as the painter shades walls. */
const shade = (c: number, s: number) =>
  (0xff000000 | ((((c >>> 16) & 0xff) * s) >> 8) << 16 | ((((c >>> 8) & 0xff) * s) >> 8) << 8 | (((c & 0xff) * s) >> 8)) >>> 0

/** Every color a wall texture can paint at distance `dist`; `dark` for the shaded side faces. */
function wallColors(tex: Surface, dist: number, dark: boolean): Set<number> {
  const s = ((dark ? 0.7 : 1) * Math.max(0.45, 1 - dist / 16) * 256) | 0
  return new Set(Array.from(tex.px, (c) => shade(c, s)))
}

/** The pixels of column x over MID_ROWS. */
function columnOf(f: Surface, x: number): number[] {
  const out: number[] = []
  for (let y = MID_ROWS[0]; y < MID_ROWS[1]; y++) out.push(f.px[y * SCREEN_W + x])
  return out
}

/** Share of a column's pixels that are in `colors`. */
const shareIn = (col: number[], colors: Set<number>) => col.filter((c) => colors.has(c)).length / col.length

/** Whole-frame equality (a boolean, so a failure does not print 64000 pixels). */
const sameFrame = (a: Surface, b: Surface) => a.px.every((c, i) => c === b.px[i])

const columnsEqual = (a: Surface, b: Surface, x: number) => {
  const ca = columnOf(a, x)
  const cb = columnOf(b, x)
  return ca.every((c, i) => c === cb[i])
}

// ---------------------------------------------------------------- sliding walls

describe('a wall mid-slide', () => {
  /** The room with crate tiles at (5,4) and (6,4): a block sliding east, `tics` along. */
  function sliding(tics: number): RenderWorld {
    const w = room(2.5, 4.5, 0)
    w.level.walls[4 * 8 + 5] = WALL.crate
    w.level.walls[4 * 8 + 6] = WALL.crate
    return { ...w, pushwall: { x: 5, y: 4, dx: 1, dy: 0, tics } }
  }
  /** A crate wall standing on tile 5 and nothing else, seen from `px`. */
  function standing(px: number): RenderWorld {
    const w = room(px, 4.5, 0)
    w.level.walls[4 * 8 + 5] = WALL.crate
    return w
  }

  it('is drawn half a tile further on, as a crate wall seen from that distance', () => {
    // Half a tile along, the block's face is at x = 5.5: 3 tiles from the player. A crate wall
    // standing on tile 5 is also 3 tiles from x = 2, and the middle columns hit its face alike.
    const slid = paintOf(sliding(PUSH_TICS / 2))
    const ref = paintOf(standing(2))
    for (let x = 130; x <= 190; x++) assert.ok(columnsEqual(slid, ref, x), `column ${x}`)
    // It is not drawn where it started, 2.5 away.
    assert.ok(!columnsEqual(slid, paintOf(sliding(0)), 160))
  })

  it('shrinks in the view as it moves away, in step with its distance', () => {
    const height = (tics: number) => {
      const f = paintOf(sliding(tics))
      const ceiling = f.px[0]
      const floor = f.px[(VIEW_H - 1) * SCREEN_W]
      let n = 0
      for (let y = 0; y < VIEW_H; y++) {
        const c = f.px[y * SCREEN_W + 160]
        if (c !== ceiling && c !== floor) n++
      }
      return n
    }
    for (const tics of [0, PUSH_TICS / 2, PUSH_TICS]) {
      const want = PROJ / (2.5 + tics / PUSH_TICS)
      assert.ok(Math.abs(height(tics) - want) <= 2, `${tics} tics: ${height(tics)} rows, want about ${want}`)
    }
  })

  it('leaves the rest of the room visible beside it', () => {
    // A tile along, the block spans x 6..7 and is 3.5 away; far to the left the view is the room's far wall.
    const f = paintOf(sliding(PUSH_TICS))
    const crate = wallColors(getArt().walls[WALL.crate], 3.5, false)
    assert.equal(shareIn(columnOf(f, 160), crate), 1)
    const panel = wallColors(getArt().walls[WALL.panel], 4.5, false)
    assert.equal(shareIn(columnOf(f, 20), panel), 1)
  })
})

// ---------------------------------------------------------------- doors

describe('a door half open', () => {
  /**
   * A corridor east of the player: crate walls above and below the door tile (5,4),
   * a door across the middle of that tile that slides toward lower y, and the room behind.
   */
  function doorWorld(steps: number, lock: 'approval' | 'api' | null = null): RenderWorld {
    const w = room(2.5, 4.5, 0)
    w.level.walls[3 * 8 + 5] = WALL.crate
    w.level.walls[5 * 8 + 5] = WALL.crate
    w.level.doorAt[4 * 8 + 5] = 0
    return { ...w, doors: [{ vertical: true, steps, lock }] }
  }
  const art = getArt()
  // The door plane is x = 5.5, 3 tiles from the player; the room wall behind is at x = 7, 4.5 away.
  const DOOR_AT = 3
  const BACK_AT = 4.5

  it('shows the door over the part still across the doorway and the room behind over the rest', () => {
    const f = paintOf(doorWorld(32))
    const door = wallColors(art.doors.plain, DOOR_AT, false)
    const back = wallColors(art.walls[WALL.panel], BACK_AT, false)
    // Half open: the door has slid off the y < 4.5 half, the left of the screen (cam < 0).
    // Rays right of the middle that stay inside the doorway (cam < 0.25) hit the door.
    for (let x = 164; x < 196; x++) assert.equal(shareIn(columnOf(f, x), door), 1, `door column ${x}`)
    // Rays left of the middle that leave the doorway by its far end (cam > -0.21), not by its side, pass through.
    for (let x = 128; x < 156; x++) assert.equal(shareIn(columnOf(f, x), back), 1, `open column ${x}`)
    // The two halves really are different pictures.
    assert.ok(shareIn(columnOf(f, 190), back) < 0.5)
    assert.ok(shareIn(columnOf(f, 130), door) < 0.5)
  })

  it('covers the whole doorway when shut and none of it when fully open', () => {
    const shut = paintOf(doorWorld(0))
    const door = wallColors(art.doors.plain, DOOR_AT, false)
    for (const x of [130, 150, 170, 190]) assert.equal(shareIn(columnOf(shut, x), door), 1, `shut column ${x}`)
    const open = paintOf(doorWorld(64))
    const back = wallColors(art.walls[WALL.panel], BACK_AT, false)
    for (const x of [150, 170, 190]) assert.equal(shareIn(columnOf(open, x), back), 1, `open column ${x}`)
  })

  it('slides its texture with it rather than clipping a fixed picture', () => {
    // The part of the door still showing is shifted by how far it has opened.
    const half = paintOf(doorWorld(32))
    const shut = paintOf(doorWorld(0))
    let differing = 0
    for (let x = 164; x < 196; x++) if (!columnsEqual(half, shut, x)) differing++
    assert.ok(differing > 8, `${differing} of 32 door columns changed`)
  })

  it('wears the lock color of its key', () => {
    for (const lock of ['approval', 'api'] as const) {
      const f = paintOf(doorWorld(32, lock))
      assert.equal(shareIn(columnOf(f, 180), wallColors(art.doors[lock], DOOR_AT, false)), 1, lock)
    }
  })

  it('shows the jamb on the side wall of the doorway, seen past the open part', () => {
    const f = paintOf(doorWorld(32))
    const jambColumns: number[] = []
    for (let x = 60; x < 160; x++) {
      // Rays that leave the doorway tile through its low-y side, before or after the door plane.
      const t = 0.5 / (-PLANE * camOf(x))
      if (t > 2.6 && t < 3.4) jambColumns.push(x)
    }
    assert.ok(jambColumns.length >= 3, 'the test should look at a few jamb columns')
    for (const x of jambColumns) {
      const t = 0.5 / (-PLANE * camOf(x))
      const jamb = wallColors(art.jamb, t, true)
      const crate = wallColors(art.walls[WALL.crate], t, true)
      assert.equal(shareIn(columnOf(f, x), jamb), 1, `jamb column ${x}`)
      assert.ok(shareIn(columnOf(f, x), crate) < 1, `column ${x} is only the plain wall`)
    }
  })
})

// ---------------------------------------------------------------- sprites

describe('sprites', () => {
  /** A flat-color sprite `w` x 64, standing on the floor. */
  const block = (hex: string, w = 64, h = 64): Surface => {
    const s = surface(w, h)
    fillRect(s, 0, 0, w, h, pack(hex))
    return s
  }
  /** Player at (1.5, 4.5) looking along +x: a sprite at x = 1.5 + d is d away. */
  const look = () => room(1.5, 4.5, 0)
  const at = (x: number, y: number, surface: Surface): WorldSprite => ({ x, y, surface })
  const px = (f: Surface, x: number, y = 80) => f.px[y * SCREEN_W + x]

  it('draw a near sprite over a far one where they overlap, whatever order they come in', () => {
    // Far: 64 wide at 5 away (about 48 px on screen). Near: 16 wide at 2 away (about 30 px), in front of its middle.
    const far = at(6.5, 4.5, block('#e02020'))
    const near = at(3.5, 4.5, block('#20e020', 16))
    const farOnly = paintOf(look(), [far])
    const center = px(paintOf(look(), [near]), 160)
    const side = px(farOnly, 140)
    assert.notEqual(center, side)
    assert.notEqual(side, px(paintOf(look()), 140), 'the far sprite is drawn')
    for (const order of [
      [far, near],
      [near, far],
    ]) {
      const both = paintOf(look(), order)
      assert.equal(px(both, 160), center, 'the near sprite covers the middle')
      assert.equal(px(both, 140), side, 'the far sprite shows beside it')
      assert.equal(px(both, 180), px(farOnly, 180))
    }
  })

  it('sort a run of sprites by distance, not by position in the list', () => {
    // Five sprites on one line, each wider than the one in front of it, listed nearest first.
    const colors = ['#e02020', '#20e020', '#2020e0', '#e0e020', '#20e0e0']
    const list = [2, 3, 4, 5, 6].map((d, i) => at(1.5 + d, 4.5, block(colors[i], 8 + i * 12)))
    const forward = paintOf(look(), list)
    const backward = paintOf(look(), [...list].reverse())
    assert.ok(sameFrame(forward, backward), 'the order of the list changed the picture')
    // The nearest (narrowest) is on top in the middle.
    assert.equal(px(forward, 160), px(paintOf(look(), [list[0]]), 160))
  })

  it('are hidden behind a wall in the columns the wall fills, and show where it does not', () => {
    // A one-tile pillar at (4,4), 2.5 away, fills columns up to about 208.
    const w = look()
    w.level.walls[4 * 8 + 4] = WALL.crate
    // A sprite 5 away and 1 to the right: it spans about columns 184..233.
    const sprite = at(6.5, 5.5, block('#e02020'))
    const without = paintOf(w)
    const withIt = paintOf(w, [sprite])
    for (let x = 186; x <= 205; x++) assert.ok(columnsEqual(without, withIt, x), `column ${x} behind the pillar`)
    const lone = paintOf(look(), [sprite])
    for (let x = 214; x <= 228; x++) {
      assert.notEqual(px(lone, x), px(paintOf(look()), x))
      assert.equal(px(withIt, x), px(lone, x), `column ${x} past the pillar`)
    }
  })

  it('are hidden behind a closed door, and show through an open one', () => {
    const w = look()
    w.level.walls[3 * 8 + 4] = WALL.crate
    w.level.walls[5 * 8 + 4] = WALL.crate
    w.level.doorAt[4 * 8 + 4] = 0
    const shut: RenderWorld = { ...w, doors: [{ vertical: true, steps: 0, lock: null }] }
    const open: RenderWorld = { ...w, doors: [{ vertical: true, steps: 64, lock: null }] }
    const sprite = at(6.5, 4.5, block('#e02020'))
    assert.ok(columnsEqual(paintOf(shut), paintOf(shut, [sprite]), 160))
    assert.ok(!columnsEqual(paintOf(open), paintOf(open, [sprite]), 160))
  })

  it('are skipped behind the player and when on top of them', () => {
    const base = paintOf(look())
    assert.ok(sameFrame(paintOf(look(), [at(0.5, 4.5, block('#e02020'))]), base), 'a sprite behind the player was drawn')
    assert.ok(sameFrame(paintOf(look(), [at(1.55, 4.5, block('#e02020'))]), base), 'a sprite on top of the player was drawn')
  })

  it('stand on the floor line and brighten with a hit flash', () => {
    const plain = paintOf(look(), [at(4.5, 4.5, block('#808080', 64, 32))])
    const flash = paintOf(look(), [{ ...at(4.5, 4.5, block('#808080', 64, 32)), flash: 1 }])
    const floor = px(plain, 160, VIEW_H - 1)
    let bottom = VIEW_H - 1
    while (bottom > 0 && px(plain, 160, bottom) === floor) bottom--
    // At 3 away a tile is about 81 rows tall; a half-height sprite still stands on the floor line at (160 + 81) / 2.
    assert.ok(Math.abs(bottom - (VIEW_H + PROJ / 3) / 2) <= 2, `bottom row ${bottom}`)
    const lum = (c: number) => (c & 0xff) + ((c >>> 8) & 0xff) + ((c >>> 16) & 0xff)
    assert.ok(lum(px(flash, 160)) > lum(px(plain, 160)))
  })

  it('grow with their scale: twice the scale stands twice as tall and wide, on the same floor line', () => {
    const one = block('#808080')
    assert.ok(sameFrame(paintOf(look(), [{ ...at(6.5, 4.5, one), scale: 1 }]), paintOf(look(), [at(6.5, 4.5, one)])))
    // A 64-pixel frame at scale 2 covers what a 128-pixel frame covers at scale 1.
    const big = paintOf(look(), [{ ...at(6.5, 4.5, one), scale: 2 }])
    assert.ok(sameFrame(big, paintOf(look(), [at(6.5, 4.5, block('#808080', 128, 128))])))
    const extent = (f: Surface) => {
      const bg = paintOf(look())
      let top = VIEW_H
      let bottom = -1
      let left = SCREEN_W
      let right = -1
      for (let y = 0; y < VIEW_H; y++)
        for (let x = 0; x < SCREEN_W; x++)
          if (px(f, x, y) !== px(bg, x, y)) {
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
            left = Math.min(left, x)
            right = Math.max(right, x)
          }
      return { h: bottom - top + 1, w: right - left + 1, bottom }
    }
    const small = extent(paintOf(look(), [at(6.5, 4.5, one)]))
    const large = extent(big)
    assert.equal(large.bottom, small.bottom)
    assert.ok(Math.abs(large.h - 2 * small.h) <= 2, `heights ${small.h} and ${large.h}`)
    assert.ok(Math.abs(large.w - 2 * small.w) <= 2, `widths ${small.w} and ${large.w}`)
  })
})

// ---------------------------------------------------------------- status bar

describe('the tool name in the status bar', () => {
  /** Left edge of a box, from the box widths (1 px margin and gaps). */
  const ids = Object.keys(BOX) as (keyof typeof BOX)[]
  const left = (id: keyof typeof BOX) => ids.slice(0, ids.indexOf(id)).reduce((x, k) => x + BOX[k] + 1, 1)
  const LABEL_INK = pack('#202020')
  /** The box's label strip: rows 5..9 of the status bar. */
  const strip = [VIEW_H + 5, VIEW_H + 10] as const

  /** Columns holding label ink across the strip, from the key box to the right edge. */
  function inkColumns(name: string): number[] {
    const f = paintOf(room(4.5, 4.5, 0), [], { ...blankHud(), toolName: name })
    const cols = new Set<number>()
    for (let y = strip[0]; y < strip[1]; y++) for (let x = left('keys'); x < SCREEN_W; x++) if (f.px[y * SCREEN_W + x] === LABEL_INK) cols.add(x)
    return [...cols].sort((a, b) => a - b)
  }
  const inBox = (cols: number[]) => cols.every((x) => x >= left('tool') + 1 && x < left('tool') + BOX.tool - 1)

  it('stays inside its box, whichever tool is held', () => {
    for (const [tool, name] of Object.entries(TOOL_NAMES)) {
      const cols = inkColumns(name)
      assert.ok(cols.length > 0, `${tool}: nothing drawn`)
      assert.ok(inBox(cols), `${tool} "${name}" spans ${cols[0]}..${cols[cols.length - 1]}, box is ${left('tool')}..${left('tool') + BOX.tool}`)
    }
  })

  it('is the tool name itself, not the TOOL fallback', () => {
    const fallback = inkColumns('TOOL').join()
    for (const [tool, name] of Object.entries(TOOL_NAMES)) {
      assert.notEqual(inkColumns(name).join(), fallback, `${tool} fell back to TOOL`)
    }
  })

  it('falls back to TOOL, still inside the box, for a name that cannot fit', () => {
    const cols = inkColumns('AN IMPOSSIBLY LONG TOOL NAME')
    assert.equal(cols.join(), inkColumns('TOOL').join())
    assert.ok(inBox(cols))
  })
})

describe('a painter that remembers its status bar', () => {
  const world = room(4.5, 4.5, 0)
  const sp = getSprites()
  /** One edit per input of the status bar's cache, each from the blank HUD. */
  const edits: [string, (h: Hud) => void][] = [
    ['floor', (h) => { h.floor = 2 }],
    ['score', (h) => { h.score = 900 }],
    ['tokens', (h) => { h.tokens = 55 }],
    ['context', (h) => { h.context = 40 }],
    ['gpus', (h) => { h.gpus = 2 }],
    ['gpusTotal', (h) => { h.gpusTotal = 7 }],
    ['costCents', (h) => { h.costCents = 1234 }],
    ['approval key', (h) => { h.keys = { approval: true, api: false } }],
    ['api key', (h) => { h.keys = { approval: false, api: true } }],
    ['tool name', (h) => { h.toolName = 'EVALS' }],
    ['owned tools', (h) => { h.ownedTools = [true, true, true, false] }],
    ['active tool', (h) => { h.activeTool = 2 }],
    ['face', (h) => { h.face = sp.faces.hurt }],
    ['tool icon', (h) => { h.toolIcon = sp.tools.linter.icon }],
  ]
  it('draws what a new painter draws after every input changes, and back', () => {
    const reused = createPainter()
    const out = surface(SCREEN_W, SCREEN_H)
    const check = (h: Hud, what: string) => {
      reused.paint(out, world, { ...extras(), hud: h }, { kind: 'none' })
      assert.ok(sameFrame(out, paintOf(world, [], h)), what)
    }
    check(blankHud(), 'blank')
    for (const [name, edit] of edits) {
      const h = blankHud()
      edit(h)
      check(h, name)
      check(h, `${name} again`)
      check(blankHud(), `${name} undone`)
    }
  })
  it('folds lowercase message text to capitals', () => {
    const lower = paintOf(world, [], { ...blankHud(), message: 'check the door', partnerLine: 'hello there' })
    const upper = paintOf(world, [], { ...blankHud(), message: 'CHECK THE DOOR', partnerLine: 'HELLO THERE' })
    assert.ok(sameFrame(lower, upper))
  })
  it('measures text the way it draws it, characters without a glyph included', () => {
    // One '?' per UTF-16 unit: two for the emoji, one for the accented letter.
    const odd = 'DONE \u{1f389} caf\u00e9'
    const plain = 'DONE ?? CAF?'
    assert.equal(measure(odd, F3), measure(plain, F3))
    assert.equal(measure(odd, F5), measure(plain, F5))
    const drawn = paintOf(world, [], { ...blankHud(), message: odd, partnerLine: odd })
    const expected = paintOf(world, [], { ...blankHud(), message: plain, partnerLine: plain })
    assert.ok(sameFrame(drawn, expected))
  })
  it('keeps timers, message and partner line off the next frame', () => {
    const painter = createPainter()
    const out = surface(SCREEN_W, SCREEN_H)
    const busy = { ...blankHud(), message: 'A MESSAGE', partnerLine: 'A LINE', powerups: { skill: 0.5, sandbox: 0.9 } }
    painter.paint(out, world, { ...extras(), hud: busy }, { kind: 'none' })
    painter.paint(out, world, extras(), { kind: 'none' })
    assert.ok(sameFrame(out, paintOf(world)))
  })
})
