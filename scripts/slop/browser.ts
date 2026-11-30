/**
 * Real-browser checks for Slop 3D against a served production build, in
 * headless Chrome at desktop (1280x800, keys and mouse) and phone (375x700,
 * touch) sizes. Input is real DevTools input; game state is only READ, through
 * React's fiber on `.slop`, so a route bot can play the floor and know when to
 * take each screenshot.
 *
 * Serve a build first:  npm run build && npx vite preview --port 4173 --strictPort
 * (the port is PREVIEW_PORT in lib.ts)
 *
 * Usage: node scripts/slop/browser.ts [flags]
 *   --url=http://localhost:4173/   the served site
 *   --size=desktop|phone           one size (default: both)
 *   --check=pause,tools            only these checks (default: all; see CHECKS)
 *   --page [--open="Slop 3D"] [--wait=1500]
 *                                  generic mode: open the site, optionally open an app by
 *                                  its desktop icon label, take one screenshot (desktop
 *                                  size unless --size is given)
 */
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { areaAt, isLive, lineClear, playerSees } from '../../src/apps/slop/actors.ts'
import { DEG, TIC_RATE } from '../../src/apps/slop/common.ts'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { newGame } from '../../src/apps/slop/rules.ts'
import type { Actor, Door, Entity, Player } from '../../src/apps/slop/rules.ts'
import { aimTarget, toolSlot } from '../../src/apps/slop/tools.ts'
import { launchChrome, sleep } from './cdp.ts'
import type { Box, Chrome, Page } from './cdp.ts'
import { bearing, bfs, detourPath, roomOf, routeGoal } from './floor.ts'
import { cliArgs, outDir, PREVIEW_URL, rel, SERVE_HINT, usageError } from './lib.ts'

const CHECKS: Record<string, string> = {
  problem: 'a live problem on screen a few tiles ahead',
  'tool-use': 'a tool mid-use with a problem in the aim cone',
  resolved: 'a resolved problem on screen',
  hurt: 'losing context (hurt flash)',
  pickup: 'a pickup message',
  tools: 'switching tools (keys 1-4 / the TOOL button) reaches every owned tool',
  tally: 'the floor-complete tally takes focus; Retry Floor restarts and keys work after',
  exceeded: 'running out of context shows the exceeded screen; input restarts',
  pause: 'the game pauses when its window loses focus and resumes on click',
  help: 'H (desktop) or the ? button (phone) opens help and holds game time; Esc or Close shuts it, the window stays open',
  'esc-pause': 'Esc during play shows the paused screen and keeps the window open; a key or tap resumes',
  secret: 'Use on the wall at (20,53) from the west slides it to (22,53) with UNDOCUMENTED FEATURE FOUND; the Formal Verifier behind it can be picked up',
}
const ROUTE_CHECKS = ['problem', 'tool-use', 'resolved', 'hurt', 'pickup', 'tally']
const SIZES = { desktop: { w: 1280, h: 800, phone: false }, phone: { w: 375, h: 700, phone: true } }
type Size = keyof typeof SIZES

const { flags } = cliArgs(['url', 'size', 'check', 'page', 'open', 'wait'])
const url = flags.get('url') ?? PREVIEW_URL
const pageMode = flags.has('page')
const sizeFlag = flags.get('size')
if (sizeFlag !== undefined && !Object.hasOwn(SIZES, sizeFlag)) usageError(`--size must be ${Object.keys(SIZES).join(' or ')}, not "${sizeFlag}"`)
const sizes: Size[] = sizeFlag ? [sizeFlag as Size] : pageMode ? ['desktop'] : ['desktop', 'phone']
const wanted = new Set(flags.get('check')?.split(',') ?? Object.keys(CHECKS))
for (const k of wanted) if (!Object.hasOwn(CHECKS, k)) usageError(`unknown --check "${k}"; one of: ${Object.keys(CHECKS).join(', ')}`)
const OUT = outDir('browser')

interface Row { size: Size; check: string; ok: boolean; detail: string }
const rows: Row[] = []
const consoleBySize: Record<string, { level: string; text: string }[]> = {}

try {
  await fetch(url)
} catch {
  console.error(`Nothing is served at ${url}. Start a build first:\n  ${SERVE_HINT}`)
  process.exit(1)
}

for (const size of sizes) {
  for (const f of readdirSync(OUT)) if (f.startsWith(`${size}-`)) rmSync(join(OUT, f), { force: true })
  const { w, h } = SIZES[size]
  console.log(`\n== ${size} (${w}x${h})`)
  let chrome: Chrome | null = null
  let c: Page | null = null
  try {
    chrome = await launchChrome(w, h)
    c = await chrome.page()
    await c.emulate(w, h, SIZES[size].phone)
    if (pageMode) await pageShot(c, size)
    else await runChecks(c, size)
  } catch (e) {
    rows.push({ size, check: 'run', ok: false, detail: e instanceof Error ? e.message : String(e) })
    console.error(e)
  } finally {
    if (c) consoleBySize[size] = c.consoleLog
    await chrome?.close()
  }
  const log = consoleBySize[size]
  const errors = (log ?? []).filter((m) => m.level === 'error')
  rows.push(log
    ? { size, check: 'console', ok: errors.length === 0, detail: `${errors.length} errors, ${log.length - errors.length} warnings` }
    : { size, check: 'console', ok: false, detail: 'no page to read' })
}

// Every wanted check reports at every size; a check that never got to run fails.
if (!pageMode) {
  for (const size of sizes) {
    for (const check of wanted) {
      if (!rows.some((r) => r.size === size && r.check === check)) rows.push({ size, check, ok: false, detail: 'no result: the run ended before this check' })
    }
  }
}

// ---- report
console.log('\nResults')
const width = Math.max(...rows.map((r) => r.check.length))
for (const r of rows) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.size.padEnd(7)}  ${r.check.padEnd(width)}  ${r.detail}`)
for (const [size, log] of Object.entries(consoleBySize)) {
  if (log.length) console.log(`\nConsole (${size}):\n${log.map((m) => `  ${m.level}: ${m.text}`).join('\n')}`)
}
const failed = rows.filter((r) => !r.ok).length
console.log(`\n${failed ? `${failed} failed` : 'All passed'}. Screenshots in ${rel(OUT)}/`)
process.exitCode = failed ? 1 : 0

// ---- shared steps

/** Open an app by its desktop icon label: double-click with a mouse, tap on a phone. */
async function openApp(c: Page, label: string, phone: boolean): Promise<void> {
  const icon = await c.rect(`[...document.querySelectorAll('.icon-btn, button, a, [role=button]')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`)
  if (!icon) throw new Error(`no desktop icon labeled "${label}"`)
  if (phone) {
    await c.tap(icon.x, icon.y)
    await sleep(120)
    await c.tap(icon.x, icon.y)
  } else await c.click(icon.x, icon.y, 2)
}

/** Poll an expression in the page until it is truthy; its value, or null after `ms`. */
async function waitFor<T>(c: Page, expr: string, ms = 10000): Promise<T | null> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) {
    const v = await c.evaluate(expr)
    if (v) return v as T
  }
  return null
}

/** Load the site and wait for its desktop icons. */
async function load(c: Page): Promise<void> {
  await c.send('Page.navigate', { url })
  if (!(await waitFor(c, `!!document.querySelector('.icon-btn')`, 15000))) throw new Error(`no desktop icons at ${url}`)
  await sleep(500)
}

async function pageShot(c: Page, size: Size): Promise<void> {
  await load(c)
  const app = flags.get('open')
  if (app) {
    await openApp(c, app, SIZES[size].phone)
    await sleep(Number(flags.get('wait') ?? 1500))
  }
  const file = await c.screenshot(join(OUT, `${size}-page.png`))
  rows.push({ size, check: 'page', ok: true, detail: `${app ? `opened "${app}", ` : ''}${rel(file)}` })
}

// ---- the game checks

interface Snap {
  mode: string; phase: string; tallyOpen: boolean; tic: number; msg: string; resolved: number; aimAssist: number
  p: Pick<Player, 'x' | 'y' | 'angle' | 'context' | 'tokens' | 'tool' | 'toolFrame' | 'keys' | 'tools' | 'damageFlash'>
  actors: Pick<Actor, 'x' | 'y' | 'state' | 'kind' | 'alerted' | 'tx' | 'ty'>[]
  doors: Pick<Door, 'state' | 'steps'>[]
  ents: Entity[]
}

async function runChecks(c: Page, size: Size): Promise<void> {
  const phone = SIZES[size].phone
  const pass = (check: string, ok: boolean, detail: string) => {
    rows.push({ size, check, ok, detail })
    console.log(`  ${ok ? 'pass' : 'FAIL'} ${check}: ${detail}`)
  }
  const note = (s: string) => console.log(`  ${s}`)
  const screen = (name: string) => c.screenshot(join(OUT, `${size}-${name}.png`))

  // ---- open the game from the desktop and start the floor
  await load(c)
  await screen('00-desktop')
  // The game's code loads on first open, so wait for its canvas. Headless Chrome
  // can sit on input sent in the first seconds after a load, so a lost open is
  // retried soon; the window is a singleton, so a late one does no harm.
  const canvasRect = `(() => { const e = document.querySelector('.slop canvas'); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height } : null })()`
  let canvas: Box | null = null
  for (let i = 0; i < 6 && !canvas; i++) {
    if (!(await c.evaluate(`!!document.querySelector('.slop')`))) await openApp(c, 'Slop 3D', phone)
    canvas = await waitFor<Box>(c, canvasRect, 2500)
  }
  if (!canvas) throw new Error('the game window did not open')
  await sleep(300)
  await screen('01-title')
  await c.evaluate(`(() => {
    const el = document.querySelector('.slop')
    const k = Object.keys(el).find((k) => k.startsWith('__reactFiber$'))
    for (let f = el[k]; f; f = f.return) {
      for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) {
        const ref = h.memoizedState
        if (ref && ref.current && ref.current.game && ref.current.keys) { window.__slopRef = ref; return true }
      }
    }
    throw new Error('no game session on .slop')
  })()`)
  const snap = (): Promise<Snap> => c.evaluate(`(() => { const s = window.__slopRef.current; const g = s.game; const p = g.player; return {
    mode: s.mode, phase: g.phase, tallyOpen: s.tallyOpen, tic: g.tic, msg: g.message, resolved: g.resolved, aimAssist: g.aimAssist,
    p: { x: p.x, y: p.y, angle: p.angle, context: p.context, tokens: p.tokens, tool: p.tool, toolFrame: p.toolFrame, keys: { ...p.keys }, tools: { ...p.tools }, damageFlash: p.damageFlash },
    actors: g.actors.map((a) => ({ x: a.x, y: a.y, state: a.state, kind: a.kind, alerted: a.alerted, tx: a.tx, ty: a.ty })),
    doors: g.doors.map((d) => ({ state: d.state, steps: d.steps })),
    ents: g.entities.map((e) => ({ ...e })),
  } })()`)
  const startInput = async () => {
    if (phone) await c.tap(canvas.x, canvas.y - canvas.h / 4)
    else await c.press('KeyW', 60)
  }
  await startInput()
  await sleep(400)
  let s = await snap()
  if (s.mode !== 'game') throw new Error(`the floor did not start (mode ${s.mode})`)
  await screen('02-started')

  // A local copy of the game the bot reasons on, refreshed from each snapshot.
  const g = newGame(LEVEL1, { seed: 1 })
  const n = g.level.size
  const sync = (s: Snap) => {
    Object.assign(g.player, s.p)
    g.player.area = areaAt(g, s.p.x, s.p.y, g.player.area)
    s.doors.forEach((d, i) => Object.assign(g.doors[i], d))
    s.actors.forEach((a, i) => Object.assign(g.actors[i], a))
    g.entities = s.ents
    g.aimAssist = s.aimAssist
  }
  /** Copy the page's wall map (secret walls move it) into the local copy. */
  const syncWalls = async () => {
    const walls: number[] = await c.evaluate(`Array.from(window.__slopRef.current.game.level.walls)`)
    g.level.walls.set(walls)
  }
  const ticsIn500 = (): Promise<number> =>
    c.evaluate(`new Promise((r) => { const t = window.__slopRef.current.game.tic; setTimeout(() => r(window.__slopRef.current.game.tic - t), 500) })`)
  const windowOpen = (): Promise<boolean> => c.evaluate(`!!document.querySelector('.slop canvas')`)
  const facing = (a: { x: number; y: number }, maxDeg: number, minDeg = 0) => {
    const b = Math.abs(bearing(g, a.x, a.y))
    return b < maxDeg * DEG && b >= minDeg * DEG
  }
  const dist = (a: { x: number; y: number }) => Math.hypot(a.x - g.player.x, a.y - g.player.y)

  // ---- held keys (desktop) and the touch buttons (phone)
  const held = new Set<string>()
  const setKeys = async (want: Set<string>) => {
    for (const k of [...held]) if (!want.has(k)) { await c.key(k, 'keyUp'); held.delete(k) }
    for (const k of want) if (!held.has(k)) { await c.key(k, 'keyDown'); held.add(k) }
  }
  const btn = async (name: string) => (phone ? c.rect(`document.querySelector('.slop-btn--${name}')`) : null)
  const fireBtn = await btn('fire')
  const useBtn = await btn('use')
  const toolBtn = await btn('tool')
  let touchingFire = false
  const setTouchFire = async (on: boolean) => {
    if (on === touchingFire || !fireBtn) return
    touchingFire = on
    if (on) await c.touch('touchStart', [{ x: fireBtn.x, y: fireBtn.y, id: 2 }])
    else await c.touch('touchEnd', [])
  }
  const releaseAll = async () => {
    await setKeys(new Set())
    await setTouchFire(false)
  }

  // ---- the route bot: one control step from a snapshot
  let path: number[] | null = null, goalKey = '', pathAge = 0, last = { x: 0, y: 0 }, still = 0, unstick = 0, step = 0
  let passive = false
  /** A goal that replaces the route's (the secret check), or null. */
  let goalOverride: ReturnType<typeof routeGoal> | null = null
  let fireToggle = false
  const control = async (s: Snap) => {
    sync(s)
    const p = g.player
    step++
    const want = new Set<string>()
    let use = false
    let slot = 0
    if (p.toolFrame < 0 && p.tokens > 0) {
      const best = p.tools.verifier ? 4 : p.tools.evals ? 3 : 2
      if (toolSlot(p.tool) !== best) slot = best
    }
    let target: Actor | null = null, bd = 1e9
    if (!passive) {
      for (const a of g.actors) {
        const d = dist(a)
        if (!isLive(a) || d > 12 || d >= bd) continue
        if (!(playerSees(g, a) || (d < 1.8 && lineClear(g, p.x, p.y, a.x, a.y)))) continue
        target = a
        bd = d
      }
    }
    let fire = false
    if (target) {
      // Turn to the target (fast when far off), then hold still and use the tool
      // whenever the game's own aim test finds a problem in the cone.
      const diff = bearing(g, target.x, target.y)
      if (Math.abs(diff) > 20 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft').add('ShiftLeft')
      else if (Math.abs(diff) > 2 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft')
      if (aimTarget(g)) {
        if (p.tool === 'evals' || p.tool === 'verifier') fire = true
        else fire = fireToggle = !fireToggle
      }
      // The linter needs to be close; everything else keeps a little distance, more when context is low.
      if (p.tool === 'linter') {
        if (bd > 1.2) want.add('KeyW')
      } else if (bd < 1.6 || (p.context < 35 && bd < 3)) want.add('KeyS')
    } else {
      fireToggle = false
      const near = passive || goalOverride ? null : detourPath(g)
      let { key, goal } = goalOverride ?? routeGoal(g)
      if (near) {
        const end = near[near.length - 1]
        key = `item${end}`
        goal = (x, y) => y * n + x === end
      }
      if (key !== goalKey || !path || pathAge++ > 10) {
        path = bfs(g, p.x, p.y, goal)
        goalKey = key
        pathAge = 0
      }
      const here = Math.floor(p.y) * n + Math.floor(p.x)
      if (path) {
        const k = path.indexOf(here)
        if (k >= 0) path = path.slice(k + 1)
      }
      const ex = g.level.exit
      if (key === 'exit' && (!path || path.length === 0) && goal(Math.floor(p.x), Math.floor(p.y))) {
        const diff = bearing(g, ex.x + 0.5, ex.y + 0.5)
        if (Math.abs(diff) > 4 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft')
        else use = step % 4 === 0
      } else if (path && path.length) {
        // Aim a couple of tiles down the path when the line is clear (smoother).
        let k = 0
        while (k + 1 < Math.min(path.length, 3)) {
          const next = path[k + 1]
          if (g.level.doorAt[next] >= 0 || !lineClear(g, p.x, p.y, (next % n) + 0.5, ((next / n) | 0) + 0.5)) break
          k++
        }
        const diff = bearing(g, (path[k] % n) + 0.5, ((path[k] / n) | 0) + 0.5)
        const d = g.level.doorAt[path[0]]
        if (Math.abs(diff) > 6 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft')
        if (d >= 0 && g.doors[d].state !== 'open') {
          if (Math.abs(diff) < 0.3) use = step % 6 === 0
        } else if (Math.abs(diff) < 35 * DEG) want.add('KeyW')
        want.add('ShiftLeft')
        if (unstick > 0) {
          unstick--
          want.delete('KeyW')
          want.add(Math.floor(step / 10) % 2 ? 'KeyD' : 'KeyA').add('KeyS')
        }
      }
      if (Math.hypot(p.x - last.x, p.y - last.y) < 0.01) {
        if (++still > 50) {
          unstick = 12
          still = 0
        }
      } else still = 0
      last = { x: p.x, y: p.y }
    }
    if (phone) await setTouchFire(fire)
    else if (fire) want.add('KeyF')
    await setKeys(want)
    if (use) {
      if (useBtn) await c.tap(useBtn.x, useBtn.y, 30, 3)
      else await c.press('KeyE')
    }
    if (slot) await c.press(`Digit${slot}`)
  }

  // ---- tools: every owned tool is reachable by keys 1-4 or the TOOL button
  const toolSwitch = async (tag: string) => {
    await releaseAll()
    const owned = Object.entries((await snap()).p.tools).filter(([, v]) => v).map(([k]) => k)
    const seen = new Set<string>()
    const inputs = phone ? owned.map(() => 'tap') : ['Digit1', 'Digit2', 'Digit3', 'Digit4']
    for (const [i, input] of inputs.entries()) {
      if (toolBtn && input === 'tap') await c.tap(toolBtn.x, toolBtn.y, 50, 4)
      else await c.press(input)
      await sleep(250)
      const tool = (await snap()).p.tool
      seen.add(tool)
      await screen(`05-tools-${tag}-${i + 1}-${tool}`)
    }
    const missing = owned.filter((t) => !seen.has(t))
    return { ok: missing.length === 0, detail: `${tag}: reached ${[...seen].join(', ')}${missing.length ? `; never reached ${missing.join(', ')}` : ''}` }
  }
  const toolResults: { ok: boolean; detail: string }[] = []
  if (wanted.has('tools')) toolResults.push(await toolSwitch('start'))

  // ---- help: H (or the ? button on a phone) opens it and holds game time; Esc (or Close) shuts it
  if (wanted.has('help')) {
    await releaseAll()
    if (phone) {
      const b = await c.rect(`document.querySelector('.slop-helpbtn')`)
      if (b) await c.tap(b.x, b.y)
    } else await c.press('KeyH')
    await sleep(400)
    const opened: boolean = await c.evaluate(`!!document.querySelector('.slop-help') && window.__slopRef.current.helpOpen`)
    const heldTics = await ticsIn500()
    await screen('2-help')
    if (phone) {
      const b = await c.rect(`[...document.querySelectorAll('.slop-help button')].find((b) => b.textContent.trim() === 'Close')`)
      if (b) await c.tap(b.x, b.y)
    } else await c.press('Escape')
    await sleep(400)
    const closed: boolean = await c.evaluate(`!document.querySelector('.slop-help') && !window.__slopRef.current.helpOpen`)
    const open = await windowOpen()
    const after = await ticsIn500()
    pass('help', opened && heldTics === 0 && closed && open && after > 0,
      `${phone ? '? button' : 'H'}: help ${opened ? 'opened' : 'did not open'}, tics per 0.5 s while open ${heldTics}; ${phone ? 'Close' : 'Esc'}: help ${closed ? 'closed' : 'still open'}, window ${open ? 'open' : 'gone'}, tics per 0.5 s after ${after}`)
  }

  // ---- esc-pause: Esc during play shows the paused screen; the window stays open; a key (or tap) resumes
  if (wanted.has('esc-pause')) {
    await releaseAll()
    await c.press('Escape')
    await sleep(400)
    const paused: boolean = await c.evaluate(`window.__slopRef.current.userPaused`)
    const pausedTics = await ticsIn500()
    const open = await windowOpen()
    await screen('3-esc-paused')
    if (phone) await c.tap(canvas.x, canvas.y - canvas.h / 4)
    else await c.press('KeyW', 40)
    await sleep(400)
    const resumed: boolean = !(await c.evaluate(`window.__slopRef.current.userPaused`))
    const after = await ticsIn500()
    pass('esc-pause', paused && pausedTics === 0 && open && resumed && after > 0,
      `Esc: paused ${paused}, tics per 0.5 s ${pausedTics}, window ${open ? 'open' : 'gone'}; ${phone ? 'tap' : 'W'}: resumed ${resumed}, tics per 0.5 s ${after}`)
  }

  // ---- secret: walk to (19,53), face east, Use; the wall rests at (22,53); take the Formal Verifier at (21,53)
  if (wanted.has('secret')) {
    const goTo = async (tx: number, ty: number, done: (s: Snap) => boolean, ms: number) => {
      goalOverride = { key: `go${tx},${ty}`, goal: (x, y) => x === tx && y === ty }
      path = null
      const t0 = Date.now()
      while (Date.now() - t0 < ms) {
        s = await snap()
        if (done(s)) break
        if (s.phase === 'exceeded') {
          await releaseAll()
          await sleep(800)
          await startInput()
          await sleep(300)
          await syncWalls()
          continue
        }
        await control(s)
        await sleep(15)
      }
      goalOverride = null
      await releaseAll()
      return done(await snap())
    }
    const atWest = (s: Snap) => Math.floor(s.p.x) === 19 && Math.floor(s.p.y) === 53
    let detail = ''
    let ok = await goTo(19, 53, atWest, 90_000)
    if (!ok) detail = 'never reached (19,53)'
    let msg = ''
    if (ok) {
      // Face east, then Use.
      for (let i = 0; i < 100; i++) {
        sync(await snap())
        const diff = Math.atan2(Math.sin(-g.player.angle), Math.cos(-g.player.angle))
        if (Math.abs(diff) < 3 * DEG) break
        await setKeys(new Set([diff > 0 ? 'ArrowRight' : 'ArrowLeft']))
        await sleep(15)
      }
      await releaseAll()
      if (useBtn) await c.tap(useBtn.x, useBtn.y, 30, 3)
      else await c.press('KeyE')
      await sleep(150)
      msg = (await snap()).msg
      await screen('4-secret-pushed')
      for (let i = 0; i < 60 && (await c.evaluate(`!!window.__slopRef.current.game.pushwall`)); i++) await sleep(100)
      await syncWalls()
      const wall = (x: number, y: number) => g.level.walls[y * n + x]
      const rest = !wall(20, 53) && !wall(21, 53) && !!wall(22, 53)
      detail = `status "${msg}"; walls at x 20/21/22 on row 53: ${wall(20, 53)}/${wall(21, 53)}/${wall(22, 53)}`
      ok = msg === 'UNDOCUMENTED FEATURE FOUND' && rest
      const got = await goTo(21, 53, (s) => s.p.tools.verifier, 30_000)
      await screen('4-secret-verifier')
      detail += `; Formal Verifier ${got ? 'picked up' : 'not picked up'}`
      ok &&= got
    }
    pass('secret', ok, detail)
  }

  const restartAfterTally = async () => {
    if (phone) {
      const b = await c.rect(`[...document.querySelectorAll('.slop-tally button')].find((b) => b.textContent === 'Retry Floor')`)
      if (b) await c.tap(b.x, b.y)
    } else await c.press('Enter')
    await sleep(600)
  }

  // ---- play the floor, catching the route checks as they happen
  const routeWanted = ROUTE_CHECKS.filter((k) => wanted.has(k))
  const seen: Record<string, string> = {}
  let resets = 0
  if (routeWanted.length) {
    const capture = async (check: string, detail: string) => {
      if (seen[check] || !wanted.has(check)) return
      await releaseAll()
      await screen(`1-${check}`)
      seen[check] = detail
    }
    let prevFlash = 0, prevContext = 100, prevMsg = '', timing: 'off' | 'on' | 'done' = 'off'
    let switchedWithEvals = false
    const t0 = Date.now()
    const untilTally = wanted.has('tally')
    while (Date.now() - t0 < 8 * 60 * 1000) {
      s = await snap()
      if (s.tallyOpen || s.phase === 'complete') break
      if (!untilTally && routeWanted.every((k) => seen[k])) break
      if (s.phase === 'exceeded') {
        resets++
        note(`route: context exceeded in ${roomOf(s.p.x, s.p.y)}; retrying (${resets})`)
        await releaseAll()
        await sleep(800)
        await startInput()
        await sleep(300)
        await syncWalls()
        continue
      }
      sync(s)
      if (step % 40 === 0) await syncWalls()
      const p = g.player
      const live = g.actors.find((a) => isLive(a) && playerSees(g, a) && dist(a) < 7 && facing(a, 12))
      if (live) await capture('problem', `${live.kind} (${live.state}) ${dist(live).toFixed(1)} tiles ahead in ${roomOf(p.x, p.y)}`)
      const aim = p.toolFrame >= 0 && p.toolFrame <= 1 && p.tool !== 'linter' ? aimTarget(g) : null
      if (aim && aim.ahead < 5) await capture('tool-use', `${p.tool} frame ${p.toolFrame} aimed at ${aim.actor.kind} (${aim.actor.state})`)
      const done = g.actors.find((a) => a.state === 'resolved' && playerSees(g, a) && dist(a) < 4 && facing(a, 25, 6))
      if (done) await capture('resolved', `${done.kind} resolved ${dist(done).toFixed(1)} tiles away`)
      if (p.damageFlash > prevFlash && p.context <= prevContext - 5) await capture('hurt', `context ${prevContext} -> ${p.context}`)
      prevFlash = p.damageFlash
      prevContext = p.context
      if (s.msg && s.msg !== prevMsg && /^\+\d+ TOKENS|^CONTEXT \+|^COMPACTED|^GPU ACQUIRED|INSTALLED$|^BACKUP FOUND|^SKILL\.MD|^SANDBOX ON/.test(s.msg)) await capture('pickup', `"${s.msg}"`)
      prevMsg = s.msg
      // Once the eval suite is owned and nothing is close, switch tools again.
      if (wanted.has('tools') && !switchedWithEvals && p.tools.evals && p.tokens > 0 && p.toolFrame < 0 && !g.actors.some((a) => isLive(a) && a.alerted && dist(a) < 10)) {
        switchedWithEvals = true
        toolResults.push(await toolSwitch('with-evals'))
      }
      // Frame times over 10 s in the loading bay, the busiest room (no screenshots meanwhile).
      if (timing === 'off' && roomOf(p.x, p.y) === 'loading bay') {
        timing = 'on'
        await c.evaluate(`(() => { const d = []; let last = 0; const t0 = performance.now(); window.__ft = { d, done: false };
          const f = (t) => { if (last) d.push(t - last); last = t; if (t - t0 < 10000) requestAnimationFrame(f); else window.__ft.done = true }; requestAnimationFrame(f) })()`)
      }
      if (timing === 'on') {
        const ft: number[] | null = await c.evaluate(`window.__ft.done ? window.__ft.d : null`)
        if (ft) {
          timing = 'done'
          const sorted = [...ft].sort((a, b) => a - b)
          const avg = ft.reduce((a, b) => a + b, 0) / ft.length
          note(`frame times, 10 s in the loading bay: ${ft.length} frames, avg ${avg.toFixed(1)} ms, p99 ${sorted[Math.floor(sorted.length * 0.99)].toFixed(1)} ms, over 34 ms: ${ft.filter((x) => x > 34).length}`)
        }
      }
      await control(s)
      await sleep(15)
    }
    await releaseAll()
    s = await snap()
    note(`route ended: phase ${s.phase}, tally ${s.tallyOpen ? 'open' : 'closed'}, ${(s.tic / TIC_RATE).toFixed(0)} s game time, ${resets} exceeded, ${s.resolved} resolved, context ${s.p.context}, tokens ${s.p.tokens}`)
    for (const k of routeWanted) if (k !== 'tally') pass(k, !!seen[k], seen[k] ?? `not seen on the route (${CHECKS[k]})`)
  }
  if (wanted.has('tools')) pass('tools', toolResults.every((r) => r.ok), toolResults.map((r) => r.detail).join('; '))

  // ---- tally: focus lands in the dialog; Retry Floor restarts; keys drive the game after
  if (wanted.has('tally')) {
    await sleep(800)
    const focus = await c.evaluate(`(() => { const a = document.activeElement; return { text: a?.textContent, inTally: !!a?.closest('.slop-tally') } })()`)
    await screen('7a-tally')
    if (!s.tallyOpen) pass('tally', false, `the floor was not completed (phase ${s.phase})`)
    else {
      await restartAfterTally()
      const after = await snap()
      await screen('7b-after-retry')
      const before = after.p.angle
      await c.press('ArrowRight', 300)
      const turned = (await snap()).p.angle
      const ok = focus.inTally && !after.tallyOpen && after.phase === 'playing' && turned !== before
      pass('tally', ok, `focus on "${focus.text}" (in dialog: ${focus.inTally}); after Retry Floor: tally ${after.tallyOpen ? 'open' : 'closed'}, phase ${after.phase}, context ${after.p.context}; ArrowRight turned ${before.toFixed(2)} -> ${turned.toFixed(2)}`)
    }
  }

  // ---- exceeded: walk the route without tools; once hurt, stand and face the problem
  if (wanted.has('exceeded')) {
    if ((await snap()).tallyOpen) await restartAfterTally()
    passive = true
    path = null
    goalKey = ''
    let hurtAt = 0
    const context0 = (await snap()).p.context
    const t1 = Date.now()
    while (Date.now() - t1 < 3 * 60 * 1000) {
      s = await snap()
      if (s.phase === 'exceeded' || s.tallyOpen) break
      sync(s)
      if (s.p.context < context0) hurtAt ||= Date.now()
      if (hurtAt) {
        const near = g.actors.filter((a) => isLive(a) && a.alerted).sort((a, b) => dist(a) - dist(b))[0]
        const want = new Set<string>()
        if (near) {
          const diff = bearing(g, near.x, near.y)
          if (Math.abs(diff) > 6 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft')
        }
        await setKeys(want)
      } else await control(s)
      await sleep(30)
    }
    await releaseAll()
    passive = false
    const at = await snap()
    await sleep(300)
    await screen('6a-exceeded')
    // Input right away is ignored (retry guard); a later one restarts.
    await sleep(700)
    await startInput()
    await sleep(500)
    s = await snap()
    await screen('6b-restarted')
    pass('exceeded', at.phase === 'exceeded' && s.phase === 'playing' && s.p.context === 100,
      `phase ${at.phase} in ${roomOf(at.p.x, at.p.y)}; after retry input: phase ${s.phase}, context ${s.p.context}`)
  }

  // ---- pause: tics stop when focus leaves the game window (the taskbar's Start button takes it), start again on a click in the game
  if (wanted.has('pause')) {
    await c.press('KeyW', 200)
    const focused = await ticsIn500()
    const start = await c.rect(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Start')`)
    if (!start) throw new Error('no Start button on the taskbar')
    if (phone) await c.tap(start.x, start.y)
    else await c.click(start.x, start.y)
    await sleep(500)
    const away = await ticsIn500()
    await screen('8a-paused')
    const game = (await c.rect(`document.querySelector('.slop canvas')`)) ?? canvas
    if (phone) await c.tap(game.x, game.y - game.h / 4)
    else await c.click(game.x, game.y - game.h / 4)
    await sleep(400)
    const back = await ticsIn500()
    await releaseAll()
    await c.evaluate(`document.exitPointerLock?.()`)
    await screen('8b-resumed')
    pass('pause', focused > 0 && away === 0 && back > 0, `tics per 0.5 s: focused ${focused}, after focus loss ${away}, after clicking back ${back}`)
  }
}
