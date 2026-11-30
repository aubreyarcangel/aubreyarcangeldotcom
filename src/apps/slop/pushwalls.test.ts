import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lineClear, notice } from './actors.ts'
import { SCREEN_H, SCREEN_W, surface } from './art.ts'
import { FLOORS } from './floors.ts'
import { LEVEL1 } from './level1.ts'
import { blankHud, createPainter } from './render.ts'
import { blockedAt, DIRS, newGame, PUSH_TICS, RATIO_BONUS, reachable, restartFloor, stepTic, tileBlocks, WALL } from './rules.ts'
import type { Game } from './rules.ts'
import { at, eventsOf, gameOf, input, run, runUntil } from './testkit.ts'

/** A room with a secret wall standing free at (4, 3), room on every side. */
const OPEN = ['####E####', '#.......#', '#.......#', '#...*...#', '#.......#', '#.......#', '#>......#', '#########']
/** Two secret walls in a row with room to push each outward. */
const TWO = ['#########E#', '#.........#', '#..*...*..#', '#.........#', '#>........#', '###########']

const wallAt = (g: Game, x: number, y: number) => g.level.walls[y * g.level.size + x]
/** Press Use once (one tic). */
const use = (g: Game) => stepTic(g, input({ use: true }))
/** Tics until the moving wall is at rest. */
const settle = (g: Game) => runUntil(g, () => g.pushwall === null, 1000)

describe('push walls', () => {
  it('slide 2 tiles away from the player, from each side', () => {
    const cases: [number, number, number, [number, number]][] = [
      [3.5, 3.5, 0, [6, 3]], // from the west, facing east
      [5.5, 3.5, 180, [2, 3]], // from the east
      [4.5, 2.5, 90, [4, 5]], // from the north, facing south
      [4.5, 4.5, 270, [4, 1]], // from the south
    ]
    for (const [x, y, deg, [ex, ey]] of cases) {
      const g = gameOf(OPEN)
      const wall = wallAt(g, 4, 3)
      assert.ok(wall > 0)
      at(g, x, y, deg)
      use(g)
      assert.ok(g.pushwall, `pushed from ${x},${y}`)
      assert.equal(g.pushwall.dist, 2)
      const tics = settle(g)
      assert.equal(tics, 2 * PUSH_TICS - 1, 'a steady 2 x PUSH_TICS in all (the push tic moves it once)')
      assert.equal(wallAt(g, 4, 3), 0, 'where it stood is floor')
      assert.equal(wallAt(g, ex, ey), wall, 'an ordinary wall with the same look where it stopped')
      const between = [(4 + ex) / 2, (3 + ey) / 2]
      assert.equal(wallAt(g, between[0], between[1]), 0)
      assert.equal(g.level.walls.reduce((n, w) => n + (w ? 1 : 0), 0), gameOf(OPEN).level.walls.reduce((n, w) => n + (w ? 1 : 0), 0))
    }
  })

  it('slides only 1 tile when that is all the room there is, and not at all with none', () => {
    let g = gameOf(['#####E#', '#>.*..#', '#.....#', '#######'])
    at(g, 2.5, 1.5, 0)
    g.level.walls[1 * 64 + 5] = WALL.panel // leave one free tile past it
    use(g)
    assert.equal(g.pushwall?.dist, 1)
    assert.equal(settle(g), PUSH_TICS - 1)
    assert.deepEqual([wallAt(g, 3, 1), wallAt(g, 4, 1) > 0], [0, true])

    g = gameOf(['#####E#', '#>.*#.#', '#.....#', '#######'])
    at(g, 2.5, 1.5, 0)
    use(g)
    assert.equal(g.pushwall, null)
    assert.deepEqual([g.secretsFound, g.message, g.events.length], [0, '', 0])
    assert.ok(wallAt(g, 3, 1) > 0)
  })

  it('will not slide into a door or onto a problem', () => {
    const g = gameOf(['#####E#', '#>.*D.#', '#...#.#', '#######'])
    at(g, 2.5, 1.5, 0)
    use(g)
    assert.equal(g.pushwall, null)
    const h = gameOf(['#####E#', '#>.*s.#', '#.....#', '#######'])
    at(h, 2.5, 1.5, 0)
    use(h)
    assert.equal(h.pushwall, null)
  })

  it('counts the secret once, with a message and events, and cannot be pushed twice', () => {
    const g = gameOf(OPEN)
    at(g, 3.5, 3.5, 0)
    use(g)
    assert.equal(g.secretsFound, 1)
    assert.equal(g.message, 'UNDOCUMENTED FEATURE FOUND')
    assert.deepEqual(
      g.events.filter((e) => e.type === 'pushwall' || e.type === 'secret'),
      [{ type: 'pushwall', x: 4, y: 3 }, { type: 'secret' }],
    )
    g.events.length = 0
    use(g) // again while it moves: the tile ahead is the same wall
    run(g, 2 * PUSH_TICS)
    assert.equal(g.pushwall, null)
    // Walk up to where it came to rest and try again.
    at(g, 5.5, 3.5, 0)
    use(g)
    assert.equal(g.pushwall, null)
    assert.equal(g.secretsFound, 1)
    assert.equal(eventsOf(g, 'secret').length, 0)
    assert.equal(eventsOf(g, 'pushwall').length, 0)
  })

  it('only one wall moves at a time', () => {
    const g = gameOf(TWO)
    at(g, 4.5, 2.5, 180)
    use(g)
    assert.equal(g.pushwall?.x, 3)
    at(g, 6.5, 2.5, 0)
    use(g)
    assert.equal(g.pushwall?.x, 3, 'the second wall waits')
    assert.equal(g.secretsFound, 1)
    settle(g)
    use(g)
    assert.equal(g.pushwall?.x, 7)
    assert.equal(g.secretsFound, 2)
  })

  it('blocks movement, sight and tools on both tiles it spans while it moves', () => {
    const g = gameOf(OPEN)
    at(g, 3.5, 3.5, 0)
    use(g)
    const blocks = () => [3, 4, 5, 6, 7].map((x) => +tileBlocks(g, x, 3))
    assert.deepEqual(blocks(), [0, 1, 1, 0, 0], 'leaving 4, entering 5')
    assert.equal(lineClear(g, 3.5, 3.5, 7.5, 3.5), false)
    assert.equal(blockedAt(g, 4.5, 3.5), true)
    run(g, PUSH_TICS - 2)
    assert.equal(g.pushwall?.tics, PUSH_TICS - 1)
    assert.deepEqual(blocks(), [0, 1, 1, 0, 0])
    run(g, 1) // fully in tile 5: tile 4 opens, tile 6 closes
    assert.deepEqual(blocks(), [0, 0, 1, 1, 0])
    assert.equal(lineClear(g, 3.5, 3.5, 7.5, 3.5), false)
    // The player can follow it in.
    run(g, 30, { forward: 1 })
    assert.ok(g.player.x > 4.2, `followed to ${g.player.x}`)
    settle(g)
    assert.deepEqual(blocks(), [0, 0, 0, 1, 0])
  })

  it('stops early if something steps into its path', () => {
    const g = gameOf(OPEN.map((r, y) => (y === 6 ? '#>....s#' + r.slice(8) : r)))
    at(g, 3.5, 3.5, 0)
    use(g)
    // A problem claims the second tile before the wall gets there.
    Object.assign(g.actors[0], { x: 6.5, y: 3.5, tx: 6, ty: 3, reaction: 1e9 })
    settle(g)
    assert.equal(g.pushwall, null)
    assert.ok(wallAt(g, 5, 3) > 0)
    assert.equal(wallAt(g, 6, 3), 0)
  })

  it('never comes to rest on a pickup: it stops short of one, or passes over it', () => {
    // A GPU on the second tile: the wall stops after one, and the GPU stays in reach around it.
    const g = gameOf(['#######E#', '#>.*.g..#', '#.......#', '#########'])
    at(g, 2.5, 1.5, 0)
    use(g)
    assert.equal(g.pushwall?.dist, 1)
    settle(g)
    assert.deepEqual([wallAt(g, 3, 1), wallAt(g, 4, 1) > 0, wallAt(g, 5, 1)], [0, true, 0])
    assert.equal(reachable(g.level, g.player, {}, { pushWalls: false })[1 * 64 + 5], 1)
    // A GPU on the first tile and room past it: it slides over the GPU and leaves it free.
    const h = gameOf(['#######E#', '#>.*g..##', '#.......#', '#########'])
    at(h, 2.5, 1.5, 0)
    use(h)
    assert.equal(h.pushwall?.dist, 2)
    settle(h)
    assert.deepEqual([wallAt(h, 4, 1), wallAt(h, 5, 1) > 0], [0, true])
    // With only the GPU's tile free it does not move at all.
    const k = gameOf(['#######E#', '#>.*g#..#', '#.......#', '#########'])
    at(k, 2.5, 1.5, 0)
    use(k)
    assert.equal(k.pushwall, null)
    assert.equal(k.secretsFound, 0)
  })

  it('stops short of a pickup that lands on its last tile after the push began', () => {
    const g = gameOf(['#######E#', '#>.*....#', '#.......#', '#########'])
    at(g, 2.5, 1.5, 0)
    use(g)
    run(g, 40)
    // A token drop appears on (5,1), the tile it would have come to rest on.
    g.entities.push({ kind: 'pickup', item: 'tokens_drop', x: 5.5, y: 1.5, active: true, blocks: false })
    assert.ok(settle(g) > 0)
    assert.equal(wallAt(g, 5, 1), 0)
    assert.ok(wallAt(g, 4, 1), 'at rest one tile along')
    assert.equal(wallAt(g, 3, 1), 0)
    assert.equal(g.entities.at(-1)!.active, true)
  })

  it('waits on a pickup tile while something blocks its way on, then carries on', () => {
    const g = gameOf(['#######E#', '#>.*g..##', '#.......#', '#########'])
    at(g, 2.5, 1.5, 0)
    use(g)
    assert.equal(g.pushwall?.dist, 2)
    at(g, 5.5, 1.5, 0) // stand where it is going next
    run(g, PUSH_TICS + 30)
    assert.ok(g.pushwall, 'still moving')
    assert.equal(g.pushwall.tics, PUSH_TICS, 'held at the end of the GPU tile')
    assert.deepEqual([wallAt(g, 3, 1), wallAt(g, 4, 1) > 0, wallAt(g, 5, 1)], [0, true, 0])
    at(g, 5.5, 2.5, 0) // step aside
    settle(g)
    assert.deepEqual([wallAt(g, 4, 1), wallAt(g, 5, 1) > 0], [0, true])
    const gpu = g.entities.find((e) => e.kind === 'pickup' && e.item === 'gpu')!
    at(g, gpu.x, gpu.y, 0)
    run(g, 1)
    assert.equal(gpu.active, false)
  })

  it('problems never push walls', () => {
    const g = gameOf(['#######E#', '#>......#', '#.....s.#', '###*#####', '#.......#', '#########'])
    at(g, 3.5, 4.5, 0) // in the room past the wall
    notice(g, g.actors[0])
    run(g, 600)
    assert.equal(g.secretsFound, 0)
    assert.ok(wallAt(g, 3, 3) > 0)
  })

  it('links the opened room into the hearing areas once it comes to rest', () => {
    const g = gameOf(['#####E#####', '#...#.....#', '#.>.*.....#', '#...#....s#', '###########'])
    const a = g.actors[0]
    a.reaction = 1e9
    assert.notEqual(a.area, g.player.area)
    at(g, 3.5, 2.5, 0)
    use(g)
    run(g, 2)
    assert.equal(g.areaLinked[a.area], 0, 'still sealed while it moves')
    settle(g)
    run(g, 1)
    assert.equal(a.area, g.player.area)
    assert.equal(g.areas.of[2 * 64 + 4], g.player.area, 'the old wall tile is floor in the same area')
    assert.equal(g.areaLinked[a.area], 1)
  })

  it('puts both secrets in the tally: 2/2 earns the ratio bonus', () => {
    const g = gameOf(TWO)
    at(g, 4.5, 2.5, 180)
    use(g)
    settle(g)
    at(g, 6.5, 2.5, 0)
    use(g)
    settle(g)
    assert.equal(g.secretsFound, 2)
    at(g, 9.5, 1.5, 270)
    use(g)
    assert.equal(g.phase, 'complete')
    const t = g.tally!
    assert.deepEqual([t.secrets, t.secretsTotal, t.secretPct, t.secretBonus], [2, 2, 100, RATIO_BONUS])
  })

  it('restartFloor puts the walls back', () => {
    const g = gameOf(OPEN)
    at(g, 3.5, 3.5, 0)
    use(g)
    settle(g)
    restartFloor(g)
    assert.ok(wallAt(g, 4, 3) > 0)
    assert.equal(wallAt(g, 6, 3), 0)
    assert.deepEqual([g.secretsFound, g.pushwall, [...g.secretsPushed]], [0, null, [0]])
    assert.equal(g.source.walls[3 * 64 + 6], 0, 'the parsed level is untouched')
  })

  it('is deterministic', () => {
    const play = () => {
      const g = gameOf(['#####E#####', '#...#.....#', '#.>.*.....#', '#...#....s#', '###########'], { seed: 9 })
      at(g, 3.5, 2.5, 0)
      for (let i = 0; i < 400; i++) stepTic(g, input({ use: i === 3, fire: i > 200 && i % 20 < 10, forward: i > 190 ? 1 : 0 }))
      return g
    }
    assert.deepEqual(play(), play())
  })
})

describe('level 1 secrets', () => {
  const lv = LEVEL1
  // Approach tile and facing for each secret: the GPU room is pushed west, the verifier closet east.
  const pushes = lv.secrets.map((s) => {
    const n = lv.size
    const west = lv.walls[s.y * n + s.x + 1] === 0
    return { s, from: west ? [s.x + 1.5, s.y + 0.5] : [s.x - 0.5, s.y + 0.5], deg: west ? 180 : 0 }
  })

  it('both walls slide the full 2 tiles and leave their pickup free to take', () => {
    const items = []
    for (const { s, from, deg } of pushes) {
      const g = newGame(lv)
      g.actors = []
      at(g, from[0], from[1], deg)
      use(g)
      assert.equal(g.pushwall?.dist, 2, `secret at ${s.x},${s.y}`)
      settle(g)
      const r = reachable(g.level, g.player, {}, { pushWalls: false })
      const inside = g.entities.filter((e) => e.kind === 'pickup' && Math.abs(e.x - (s.x + 0.5)) <= 3 && Math.abs(e.y - (s.y + 0.5)) <= 3)
      const hidden = inside.filter((e) => e.kind === 'pickup' && (e.item === 'gpu' || e.item === 'tool_verifier'))
      assert.equal(hidden.length, 1)
      const p = hidden[0]
      assert.equal(r[Math.floor(p.y) * lv.size + Math.floor(p.x)], 1, `${p.kind === 'pickup' && p.item} reachable`)
      // Walk onto it.
      at(g, p.x, p.y, 0)
      run(g, 1)
      assert.equal(p.active, false)
      if (p.kind === 'pickup') items.push(p.item)
    }
    assert.deepEqual(items.sort(), ['gpu', 'tool_verifier'])
  })

  it('look like the walls beside them', () => {
    for (const s of lv.secrets) {
      const n = lv.size
      const w = lv.walls[s.y * n + s.x]
      const vertical = lv.walls[(s.y - 1) * n + s.x] && lv.walls[(s.y + 1) * n + s.x]
      const beside = vertical ? [lv.walls[(s.y - 1) * n + s.x], lv.walls[(s.y + 1) * n + s.x]] : [lv.walls[s.y * n + s.x - 1], lv.walls[s.y * n + s.x + 1]]
      assert.deepEqual(beside, [w, w])
    }
  })
})

/** Every level in the game. */
const LEVELS = FLOORS.map((f) => f.level)
const ALL_KEYS = { approval: true, api: true }

describe('secret walls in every level', () => {
  it('each slides at least one tile and opens a hidden room', () => {
    for (const lv of LEVELS) {
      const n = lv.size
      const before = reachable(lv, lv.start, ALL_KEYS, { pushWalls: false })
      for (const s of lv.secrets) {
        const label = `${lv.name}: secret at ${s.x},${s.y}`
        // Reached on foot from one side, with the hidden side opposite.
        const dir = DIRS.find(([dx, dy]) => before[(s.y - dy) * n + s.x - dx] && !before[(s.y + dy) * n + s.x + dx])
        assert.ok(dir, `${label} has a reachable side facing a hidden one`)
        const [dx, dy] = dir
        const g = newGame(lv)
        g.actors = []
        at(g, s.x - dx + 0.5, s.y - dy + 0.5, (Math.atan2(dy, dx) * 180) / Math.PI)
        use(g)
        assert.ok((g.pushwall?.dist ?? 0) >= 1, `${label} slides`)
        settle(g)
        const after = reachable(g.level, g.player, ALL_KEYS, { pushWalls: false })
        const opened = after.filter((v, i) => v && !before[i] && i !== s.y * n + s.x).length
        assert.ok(opened > 0, `${label} opens tiles that were out of reach`)
      }
    }
  })
})

describe('floor 1 secrets', () => {
  it('hide the Formal Verifier at (21,53) and a GPU at (4,24), out of reach until the walls are pushed', () => {
    const lv = LEVEL1
    const n = lv.size
    const itemAt = (x: number, y: number) => lv.pickups.find((p) => Math.floor(p.x) === x && Math.floor(p.y) === y)?.item
    const closed = reachable(lv, lv.start, ALL_KEYS, { pushWalls: false })
    const pushed = reachable(lv, lv.start, ALL_KEYS)
    for (const [x, y, item] of [[21, 53, 'tool_verifier'], [4, 24, 'gpu']] as const) {
      assert.equal(itemAt(x, y), item)
      assert.equal(closed[y * n + x], 0, `${item} hidden with the walls in place`)
      assert.equal(pushed[y * n + x], 1, `${item} reachable once they are pushed`)
    }
  })
})

describe('push wall rendering', () => {
  const extras = () => ({ sprites: [], toolView: null, hurtFlash: 0, pickupFlash: 0, hud: blankHud() })
  const frame = () => surface(SCREEN_W, SCREEN_H)

  it('a wall that has not moved yet draws exactly like the wall it was', () => {
    const painter = createPainter()
    for (const deg of [0, 25, -30]) {
      const g = gameOf(OPEN)
      at(g, 1.5, 3.2, deg)
      const before = frame()
      painter.paint(before, g, extras(), { kind: 'none' })
      at(g, 3.5, 3.5, 0)
      use(g)
      g.pushwall!.tics = 0
      at(g, 1.5, 3.2, deg)
      const after = frame()
      painter.paint(after, g, extras(), { kind: 'none' })
      assert.deepEqual(after.px, before.px, `at ${deg} degrees`)
    }
  })

  it('a wall that has come to rest draws like an ordinary wall there', () => {
    const painter = createPainter()
    const g = gameOf(OPEN)
    at(g, 3.5, 3.5, 0)
    use(g)
    // Just before it stops, it is nearly at its final tile; at rest it is a plain wall.
    settle(g)
    const a = frame()
    at(g, 1.5, 2.2, 20)
    painter.paint(a, g, extras(), { kind: 'none' })
    const h = gameOf(OPEN)
    h.level.walls[3 * 64 + 4] = 0
    h.level.walls[3 * 64 + 6] = g.level.walls[3 * 64 + 6]
    at(h, 1.5, 2.2, 20)
    const b = frame()
    painter.paint(b, h, extras(), { kind: 'none' })
    assert.deepEqual(a.px, b.px)
  })
})
