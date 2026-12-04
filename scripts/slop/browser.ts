/**
 * Real-browser checks for Slop 3D against a served production build, in
 * headless Chrome at desktop (1280x800, keys and mouse) and phone (375x700,
 * touch) sizes. Input is real DevTools input; game state is only READ, through
 * React's fiber on `.slop`, so a route bot can play the floor and know when to
 * take each screenshot. The route checks that draw something (problem,
 * tool-use, resolved, hurt, pickup) also read the game canvas's pixels in the
 * same page task as the state and compare them with what the game's own
 * painter draws for that state (pixels.ts), so a renderer that draws nothing,
 * or the wrong thing, fails them.
 *
 * Serve a build first:  npm run build && npx vite preview --port 4173 --strictPort
 * (the port is PREVIEW_PORT in lib.ts), or pass --serve. `npm run slop:smoke`
 * builds and passes --serve, so it needs nothing running.
 *
 * Usage: node scripts/slop/browser.ts [flags]
 *   --url=http://localhost:4173/   the served site
 *   --serve                        serve the current dist/ with vite preview for the run and stop it
 *                                  after; the port must be free, and dist/ is not rebuilt
 *   --size=desktop|phone           one size (default: both)
 *   --check=pause,tools            only these checks (default: all; see CHECKS)
 *   --seed=1|N|random              the page's Math.random is replaced by a seeded generator
 *                                  (default 1), so the game's seed and the partner's repeat
 *                                  from run to run; "random" leaves the page's own
 *   --page [--open="Slop 3D"] [--wait=1500]
 *                                  generic mode: open the site, optionally open an app by
 *                                  its desktop icon label, take one screenshot (desktop
 *                                  size unless --size is given)
 */
import { spawn } from 'node:child_process'
import { existsSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { areaAt, lineClear, playerSees } from '../../src/apps/slop/actors.ts'
import { SCREEN_H, SCREEN_W } from '../../src/apps/slop/art.ts'
import type { Surface } from '../../src/apps/slop/art.ts'
import { DEG, TIC_RATE } from '../../src/apps/slop/common.ts'
import { FLOORS } from '../../src/apps/slop/floors.ts'
import { LEVEL1 } from '../../src/apps/slop/level1.ts'
import { isLive, isShown } from '../../src/apps/slop/presence.ts'
import { newGame, POWERUP_TICS } from '../../src/apps/slop/rules.ts'
import type { Actor, Door, Entity, Game, Player } from '../../src/apps/slop/rules.ts'
import { getSprites } from '../../src/apps/slop/sprites.ts'
import { aimTarget, aimTargets, LINTER_RANGE, toolSlot } from '../../src/apps/slop/tools.ts'
import { launchChrome, sleep } from './cdp.ts'
import type { Box, Chrome, Page } from './cdp.ts'
import { bearing, bestToolSlot, navigate, nearestProblem, newNav, roomOf } from './floor.ts'
import type { RouteGoal } from './floor.ts'
import { hurtFlashOf, matchHurtTint, matchMessage, matchSprite, matchTool, surfaceOf, toolFrames } from './pixels.ts'
import type { SpriteCandidate, Tint } from './pixels.ts'
import { cliArgs, outDir, parseSeed, PREVIEW_PORT, PREVIEW_URL, rel, ROOT, SERVE_HINT, seededRandomScript, usageError, writePng } from './lib.ts'

const CHECKS: Record<string, string> = {
  problem: 'a live problem on screen a few tiles ahead; its sprite is on the canvas',
  'tool-use': 'a tool mid-use with a problem in the aim cone; the fire frame, not the idle one, is on the canvas',
  resolved: 'a resolved problem on screen; its resolved sprite is on the canvas',
  hurt: 'losing context (hurt flash); the view is tinted red',
  pickup: 'a pickup message; its text is drawn in the message row',
  tools: 'switching tools (keys 1-4 / the TOOL button) reaches every owned tool',
  tally: 'the tally takes focus on Next Floor; Next Floor starts floor 2 (desktop, Enter), Retry Floor restarts (phone); keys work after',
  exceeded: 'running out of context shows the exceeded screen; input restarts',
  pause: 'the game pauses when its window loses focus and resumes on click',
  help: 'H (desktop) or the ? button (phone) opens help and holds game time; Esc or Close shuts it, the window stays open',
  'esc-pause': 'Esc during play shows the paused screen and keeps the window open; a key or tap resumes',
  pad: 'phone only: a touch whose lift never comes, or whose capture is lost, does not lock the pad or CHECK; after a second finger lifts, the first takes them back',
  secret: 'Use on the wall at (20,53) from the west slides it to (22,53) with UNDOCUMENTED FEATURE FOUND; the Formal Verifier behind it can be picked up',
}
/** Checks of the touch controls, which a desktop page does not have. */
const PHONE_CHECKS = ['pad']
const ROUTE_CHECKS = ['problem', 'tool-use', 'resolved', 'hurt', 'pickup', 'tally']
/** What a pixel check found: whether the game drew it, and the numbers behind that. */
interface Verdict { ok: boolean; /** Nothing to judge yet (the sprite is out of view, the tool idle, the flash spent): not a failure. */ inconclusive?: boolean; detail: string; /** Frames to save when it fails: what the page drew, and what the painter did. */ frames?: Record<string, Surface> }
/**
 * How close the route bot walks in with the linter. This and its problem range,
 * touch radius and cadences (in steps, not tics) differ from balance.ts: this
 * bot acts on state one round trip old and one step spans several tics, while
 * that one sees every tic exactly. The two sets were never tuned against each other.
 */
const LINTER_APPROACH = LINTER_RANGE - 0.3
/** Pixel-check thresholds: the share of expected pixels the page must have exactly (the hurt tint included: the painter draws that view, sprites and all). */
const SPRITE_MATCH = 0.85
const TOOL_MATCH = 0.9
/** How much better the fire frame must fit than the idle frame, so a frame that never changed fails. */
const TOOL_MARGIN = 0.05
const TINT_MATCH = 0.9
const TEXT_MATCH = 0.9
/** Least pixels worth judging: a sprite's in the open view, a message's ink, and a hurt flash's tics. */
const MIN_SPRITE_PX = 40
const MIN_INK = 20
const MIN_FLASH = 3
const SIZES = { desktop: { w: 1280, h: 800, phone: false }, phone: { w: 375, h: 700, phone: true } }
type Size = keyof typeof SIZES

const { flags } = cliArgs(['url', 'serve', 'size', 'check', 'seed', 'page', 'open', 'wait'])
const serve = flags.has('serve')
if (serve && flags.has('url')) usageError('--serve serves on the preview port; it does not take --url')
const url = flags.get('url') ?? PREVIEW_URL
let seed: number | null = 1
try {
  seed = parseSeed(flags.get('seed') ?? '1')
} catch (e) {
  usageError(e)
}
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

const PREVIEW_LOG = join(OUT, 'vite-preview.log')
if (serve) await startPreview()
try {
  await fetch(url)
} catch {
  console.error(`Nothing is served at ${url}. Start a build first:\n  ${SERVE_HINT}\nor pass --serve.`)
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
    if (seed !== null) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: seededRandomScript(seed) })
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

// Every wanted check reports at every size it runs at (phone checks only at phone size); a check that never got to run fails.
if (!pageMode) {
  for (const size of sizes) {
    for (const check of wanted) {
      if (size === 'desktop' && PHONE_CHECKS.includes(check)) continue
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

/**
 * --serve: run `vite preview` on dist/ until this script exits, logging to
 * PREVIEW_LOG, which is printed if the run fails. It is spawned detached so
 * the exit hook can stop its whole process group, and a signal exits through
 * that hook too; a busy port or a missing build ends the run with the reason.
 */
async function startPreview(): Promise<void> {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) {
    console.error('--serve: no build in dist/. Run npm run build first.')
    process.exit(1)
  }
  const busy = await fetch(url).then(() => true, () => false)
  if (busy) {
    console.error(`--serve: something already answers at ${url} (the site-production preview?). Stop it, or drop --serve to test what it serves.`)
    process.exit(1)
  }
  const log = openSync(PREVIEW_LOG, 'w')
  const vite = spawn(join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--port', String(PREVIEW_PORT), '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', log, log], detached: true,
  })
  vite.unref()
  let exited = false
  vite.on('exit', () => { exited = true })
  vite.on('error', (e) => {
    console.error(`--serve: could not start vite preview: ${e.message}`)
    process.exit(1)
  })
  process.on('exit', (code) => {
    if (code !== 0) console.log(`\n--- vite preview log (${rel(PREVIEW_LOG)})\n${readFileSync(PREVIEW_LOG, 'utf8')}`)
    if (exited || vite.pid === undefined) return
    try {
      process.kill(-vite.pid, 'SIGTERM')
    } catch {
      vite.kill('SIGTERM')
    }
  })
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => process.exit(130))
  for (let i = 0; i < 300 && !exited; i++) {
    try {
      await fetch(url)
      return
    } catch {
      await sleep(100)
    }
  }
  console.error(`--serve: vite preview did not answer at ${url}${exited ? ' (it exited; is the port in use?)' : ''}.`)
  process.exit(1)
}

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

/**
 * Load the site and wait until its desktop takes input. A first visit (an empty
 * profile, as here) plays the boot screen: a full-screen overlay that sits on
 * top of the already-rendered icons for about 2 s, ignores input for its first
 * 300 ms and swallows the first input after that (src/power/). So the icons
 * existing is not ready; the boot screen being gone is.
 */
async function load(c: Page): Promise<void> {
  await c.send('Page.navigate', { url })
  if (!(await waitFor(c, `!!document.querySelector('.icon-btn')`, 15000))) throw new Error(`no desktop icons at ${url}`)
  if (!(await waitFor(c, `!document.querySelector('.power-screen')`, 15000))) throw new Error(`the boot screen did not finish at ${url}`)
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
  mode: string; floor: number; startContext: number; phase: string; tallyOpen: boolean; tic: number; msg: string; pickupFlash: number; resolved: number; aimAssist: number; exitOn: boolean
  pushwall: Game['pushwall']
  /** The wall map, read by look() only. */
  walls?: number[]
  p: Pick<Player, 'x' | 'y' | 'angle' | 'context' | 'tokens' | 'tool' | 'toolFrame' | 'keys' | 'tools' | 'damageFlash' | 'skillTics' | 'sandboxTics'>
  /** Whole copies: the page can gain problems during play (Trash Mountain's slop), and the local list is replaced by these. */
  actors: Actor[]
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
  // The game's code loads on first open, so wait for its canvas.
  const canvasRect = `(() => { const e = document.querySelector('.slop canvas'); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height } : null })()`
  await openApp(c, 'Slop 3D', phone)
  const canvas = await waitFor<Box>(c, canvasRect, 15000)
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
  // On the title screen no tic has run, so the game's generator still holds the seed it was made with.
  note(`game seed ${await c.evaluate('window.__slopRef.current.game.rng')} (--seed=${seed ?? 'random'})`)
  const SNAP = `(() => { const s = window.__slopRef.current; const g = s.game; const p = g.player; return {
    mode: s.mode, floor: s.floor, startContext: g.floorStart.context, phase: g.phase, tallyOpen: s.tallyOpen, tic: g.tic, msg: g.message, pickupFlash: s.ui.pickupFlash, resolved: g.resolved, aimAssist: g.aimAssist, exitOn: g.exitOn,
    pushwall: g.pushwall && { ...g.pushwall },
    p: { x: p.x, y: p.y, angle: p.angle, context: p.context, tokens: p.tokens, tool: p.tool, toolFrame: p.toolFrame, keys: { ...p.keys }, tools: { ...p.tools }, damageFlash: p.damageFlash, skillTics: p.skillTics, sandboxTics: p.sandboxTics },
    actors: g.actors.map((a) => ({ ...a })),
    doors: g.doors.map((d) => ({ state: d.state, steps: d.steps })),
    ents: g.entities.map((e) => ({ ...e })),
  } })()`
  const snap = (): Promise<Snap> => c.evaluate(SNAP)
  /**
   * The game state and the canvas it was drawn on, read in one page task: no
   * frame runs between the two reads, so the pixels are what this state painted.
   */
  const look = async (): Promise<{ s: Snap; page: Surface }> => {
    const r = await c.evaluate(`(() => {
      const s = ${SNAP}
      // The wall map too (secret walls move it): the pixel checks paint the whole scene from it.
      s.walls = Array.from(window.__slopRef.current.game.level.walls)
      const cv = document.querySelector('.slop canvas')
      if (cv.width !== ${SCREEN_W} || cv.height !== ${SCREEN_H}) throw new Error('the game canvas is ' + cv.width + 'x' + cv.height)
      // Copy to a canvas of our own made for reading: reading the game's canvas again and again makes Chrome warn.
      const copy = (window.__slopCopy ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true }))
      copy.canvas.width = ${SCREEN_W}
      copy.canvas.height = ${SCREEN_H}
      copy.drawImage(cv, 0, 0)
      const d = copy.getImageData(0, 0, ${SCREEN_W}, ${SCREEN_H}).data
      let bin = ''
      for (let i = 0; i < d.length; i += 0x8000) bin += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000))
      return { s, px: btoa(bin) }
    })()`)
    if (r.s.walls) g.level.walls.set(r.s.walls)
    return { s: r.s, page: surfaceOf(Buffer.from(r.px, 'base64')) }
  }
  const startInput = async () => {
    if (phone) await c.tap(canvas.x, canvas.y - canvas.h / 4)
    else await c.press('KeyW', 60)
  }
  await startInput()
  await sleep(400)
  let s = await snap()
  if (s.mode !== 'game') throw new Error(`the floor did not start (mode ${s.mode})`)
  await screen('02-started')

  // A local copy of the game the bot reasons on, refreshed from each snapshot
  // (and made again from the floor's level when the page moves to another floor).
  let g = newGame(LEVEL1, { seed: 1 })
  let botFloor = 1
  const sync = (s: Snap) => {
    if (s.floor !== botFloor) {
      botFloor = s.floor
      g = newGame(FLOORS[s.floor - 1].level, { seed: 1 })
      nav.path = null
      nav.goalKey = ''
      // look() copied the page's walls into the old copy.
      if (s.walls) g.level.walls.set(s.walls)
    }
    Object.assign(g.player, s.p)
    g.player.area = areaAt(g, s.p.x, s.p.y, g.player.area)
    s.doors.forEach((d, i) => Object.assign(g.doors[i], d))
    // The page's list is the source: it can be longer than the floor's start (spawned slop).
    g.actors = s.actors
    g.entities = s.ents
    g.aimAssist = s.aimAssist
    g.exitOn = s.exitOn
    // A sliding secret wall is drawn from it.
    g.pushwall = s.pushwall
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
  const nav = newNav()
  let last = { x: 0, y: 0 }, still = 0, unstick = 0, step = 0
  let passive = false
  /** A goal that replaces the route's (the secret check), or null. */
  let goalOverride: RouteGoal | null = null
  let fireToggle = false
  const control = async (s: Snap) => {
    sync(s)
    const p = g.player
    const n = g.level.size
    step++
    const want = new Set<string>()
    let use = false
    let slot = 0
    if (p.toolFrame < 0 && p.tokens > 0) {
      const best = bestToolSlot(p)
      if (toolSlot(p.tool) !== best) slot = best
    }
    const found = passive ? null : nearestProblem(g, 12, 1.8)
    const target = found?.actor ?? null
    const bd = found?.dist ?? 1e9
    let fire = false
    if (target) {
      // Turn to the target (fast when far off), then hold still and use the tool
      // whenever the game's own aim test finds a problem in the cone.
      const diff = bearing(g, target.x, target.y)
      if (Math.abs(diff) > 20 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft').add('ShiftLeft')
      else if (Math.abs(diff) > 2 * DEG) want.add(diff > 0 ? 'ArrowRight' : 'ArrowLeft')
      // Only at its own target: a disguised Green PR in the cone is a resolved file to the bot.
      if (aimTargets(g).some((t) => t.actor === target)) {
        if (p.tool === 'evals' || p.tool === 'verifier') fire = true
        else fire = fireToggle = !fireToggle
      }
      // The linter needs to be close; everything else keeps a little distance, more when context is low.
      if (p.tool === 'linter') {
        if (bd > LINTER_APPROACH) want.add('KeyW')
      } else if (bd < 1.6 || (p.context < 35 && bd < 3)) want.add('KeyS')
    } else {
      fireToggle = false
      const { path, atExit } = navigate(g, nav, { refresh: 10, detours: !passive, override: goalOverride })
      const ex = g.level.exit
      if (atExit) {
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

  /** After the exceeded screen: let go, wait out the retry guard, start again and re-read the walls. */
  const recoverFromExceeded = async () => {
    await releaseAll()
    await sleep(800)
    await startInput()
    await sleep(300)
    await syncWalls()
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

  // ---- pad: touches the phone loses track of must not lock the pad or CHECK; a second finger must not steal them for good
  if (wanted.has('pad') && phone) {
    await releaseAll()
    const pad = await c.rect(`document.querySelector('.slop-pad')`)
    if (!pad || !fireBtn) pass('pad', false, 'no pad or CHECK button on the page')
    else {
      type Pad = { forward: number; turn: number; nub: string; fire: boolean }
      const now = (): Promise<Pad> => c.evaluate(`({ ...window.__slopRef.current.pad, fire: window.__slopRef.current.touchFire, nub: document.querySelector('.slop-nub').style.transform })`)
      const fmt = (p: Pad) => `forward ${p.forward.toFixed(2)} turn ${p.turn.toFixed(2)}`
      const still = (p: Pad) => p.forward === 0 && p.turn === 0 && /\(0px, 0px\)/.test(p.nub)
      const top = { x: pad.x, y: pad.y - pad.h * 0.4 }
      const right = { x: pad.x + pad.w * 0.4, y: pad.y }
      const parts: string[] = []
      let ok = true
      const step = (good: boolean, detail: string) => {
        ok &&= good
        parts.push(`${good ? '' : 'WRONG '}${detail}`)
      }

      // 1. A lift that never comes: a synthetic pointer down at the upper left, never lifted. The next touch takes the pad.
      await c.evaluate(`document.querySelector('.slop-pad').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: ${pad.x - pad.w * 0.45}, clientY: ${pad.y - pad.h * 0.45} }))`)
      const orphan = await now()
      await c.touch('touchStart', [{ ...top, id: 3 }])
      await sleep(150)
      const taken = await now()
      await c.touch('touchEnd', [{ ...top, id: 3 }])
      await sleep(150)
      const lifted = await now()
      step(orphan.turn < 0 && taken.forward > 0.5 && taken.turn === 0 && still(lifted), `lost lift ${fmt(orphan)}, new touch ${fmt(taken)}, lifted ${fmt(lifted)}`)

      // 2. A second finger on the pad steers; once it lifts, the first takes the pad back when it moves.
      await c.touch('touchStart', [{ ...top, id: 3 }])
      await c.touch('touchStart', [{ ...top, id: 3 }, { ...right, id: 4 }])
      await sleep(150)
      const second = await now()
      await c.touch('touchEnd', [{ ...right, id: 4 }])
      await c.touch('touchMove', [{ x: top.x + 1, y: top.y, id: 3 }])
      await sleep(150)
      const back = await now()
      await c.touch('touchEnd', [{ x: top.x + 1, y: top.y, id: 3 }])
      await sleep(150)
      step(second.turn > 0.5 && back.forward > 0.5 && back.turn === 0 && still(await now()), `second finger ${fmt(second)}, first again ${fmt(back)}`)

      // 3. The browser stops tracking a held touch (lost pointer capture): the pad and CHECK let go.
      await c.evaluate(`window.__slopDowns = []; document.addEventListener('pointerdown', (e) => window.__slopDowns.push(e.pointerId), true)`)
      await c.touch('touchStart', [{ ...top, id: 3 }, { x: fireBtn.x, y: fireBtn.y, id: 5 }])
      // The browser grants capture at a touch's next event: move once so the controls hold it.
      await c.touch('touchMove', [{ x: top.x, y: top.y + 1, id: 3 }, { x: fireBtn.x, y: fireBtn.y + 1, id: 5 }])
      await sleep(150)
      const holding = await now()
      await c.evaluate(`(() => { const [p, f] = window.__slopDowns.slice(-2); document.querySelector('.slop-pad').releasePointerCapture(p); document.querySelector('.slop-btn--fire').releasePointerCapture(f) })()`)
      // The browser reports the loss at the touches' next event.
      await c.touch('touchMove', [{ x: top.x + 1, y: top.y, id: 3 }, { x: fireBtn.x + 1, y: fireBtn.y, id: 5 }])
      await sleep(150)
      const dropped = await now()
      await c.touch('touchEnd', [{ x: top.x + 1, y: top.y, id: 3 }, { x: fireBtn.x + 1, y: fireBtn.y, id: 5 }])
      await sleep(150)
      step(holding.forward > 0.5 && holding.fire && still(dropped) && !dropped.fire, `held: ${fmt(holding)}, CHECK ${holding.fire ? 'on' : 'off'}; capture lost: ${fmt(dropped)}, CHECK ${dropped.fire ? 'on' : 'off'}`)

      // 4. Two fingers on CHECK: the second lifting leaves the first firing once it moves.
      const f1 = { x: fireBtn.x - 20, y: fireBtn.y, id: 5 }
      const f2 = { x: fireBtn.x + 20, y: fireBtn.y, id: 6 }
      await c.touch('touchStart', [f1])
      await c.touch('touchStart', [f1, f2])
      await c.touch('touchEnd', [f2])
      await c.touch('touchMove', [{ ...f1, x: f1.x + 1 }])
      await sleep(100)
      const firing = (await now()).fire
      await c.touch('touchEnd', [{ ...f1, x: f1.x + 1 }])
      await sleep(100)
      const stopped = !(await now()).fire
      step(firing && stopped, `CHECK with a second finger lifted: ${firing ? 'firing' : 'stopped'}, after both lift: ${stopped ? 'stopped' : 'firing'}`)

      pass('pad', ok, parts.join('; '))
    }
  }

  // ---- secret: walk to (19,53), face east, Use; the wall rests at (22,53); take the Formal Verifier at (21,53)
  if (wanted.has('secret')) {
    const goTo = async (tx: number, ty: number, done: (s: Snap) => boolean, ms: number) => {
      goalOverride = { key: `go${tx},${ty}`, goal: (x, y) => x === tx && y === ty }
      nav.path = null
      const t0 = Date.now()
      while (Date.now() - t0 < ms) {
        s = await snap()
        if (done(s)) break
        if (s.phase === 'exceeded') {
          await recoverFromExceeded()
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
      const wall = (x: number, y: number) => g.level.walls[y * g.level.size + x]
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

  /** Retry Floor: a tap on phones; on desktop, focus it and press Enter. */
  const restartAfterTally = async () => {
    const find = `[...document.querySelectorAll('.slop-tally button')].find((b) => b.textContent === 'Retry Floor')`
    if (phone) {
      const b = await c.rect(find)
      if (b) await c.tap(b.x, b.y)
    } else {
      await c.evaluate(`${find}?.focus()`)
      await c.press('Enter')
    }
    await sleep(600)
  }

  // ---- play the floor, catching the route checks as they happen
  const routeWanted = ROUTE_CHECKS.filter((k) => wanted.has(k))
  const seen: Record<string, string> = {}
  let resets = 0
  /** Where and why the route stopped short of the tally, for the tally check's failure message. */
  let routeShort = ''
  if (routeWanted.length) {
    const pct = (v: number) => `${Math.round(v * 100)}%`
    /** Each context loss since the last exceeded screen: when, where, and what was close. */
    const losses: { gameSeconds: number; room: string; context: string; tool: string; tokens: number; near: string[] }[] = []
    let lossContext = (await snap()).p.context
    /** Log a context loss since the last read, from a snapshot `sync`ed into `g`. */
    const noteLoss = (s: Snap) => {
      const p = g.player
      if (p.context < lossContext) {
        const near = g.actors.filter((a) => isLive(a) && dist(a) < 6).map((a) => `${a.kind} ${a.state} ${dist(a).toFixed(1)}`)
        losses.push({ gameSeconds: +(s.tic / TIC_RATE).toFixed(1), room: roomOf(g.level, p.x, p.y), context: `${lossContext} -> ${p.context}`, tool: p.tool, tokens: p.tokens, near })
      }
      lossContext = p.context
    }
    /**
     * Look at the page again and again, for up to `ms`, until `judge` is
     * satisfied. Otherwise the last look that could judge (a failure), or, if
     * none could, the last look. A game that is not playing is not judged.
     */
    const lookUntil = async (ms: number, judge: (s: Snap, page: Surface) => Verdict): Promise<Verdict> => {
      let failure: Verdict | null = null
      for (const t0 = Date.now(); ; await sleep(10)) {
        const { s, page } = await look()
        sync(s)
        noteLoss(s)
        // Out of context during the look (controls are released for it): the exceeded screen is not what these checks judge.
        if (s.phase !== 'playing' || s.mode !== 'game') return failure ?? { ok: false, inconclusive: true, detail: `the game was not playing (${s.mode}, ${s.phase})` }
        const v = judge(s, page)
        v.frames ??= { page }
        if (v.ok) return v
        if (!v.inconclusive) failure = v
        if (Date.now() - t0 >= ms) return failure ?? v
      }
    }
    /** The tint flashes the page had up when the state `s` was read. */
    const tintOf = (s: Snap): Tint => ({ hurtFlash: hurtFlashOf(s.p.damageFlash), pickupFlash: s.pickupFlash })
    // A moment that fails its pixel check is not the end: the next one gets a look, up to MAX_LOOKS.
    const rejected: Record<string, string[]> = {}
    const retryAt: Record<string, number> = {}
    /** The last moment each check could not judge, for the report if none ever could. */
    const skipped: Record<string, string> = {}
    const MAX_LOOKS = 3
    /**
     * Looks that could not judge, per check, and the time spent looking (the
     * controls are released meanwhile), for the route summary.
     */
    const skips: Record<string, number> = {}
    let lookMs = 0
    const exhausted = (check: string) => (rejected[check]?.length ?? 0) >= MAX_LOOKS
    /**
     * A route moment worth a screenshot, with the pixel check that says the
     * game drew it. `freeze` lets go of the controls first (for what stands
     * still); the moments that pass quickly (a hit, a tool frame, a message)
     * are read before anything else happens.
     */
    const capture = async (check: string, detail: string, verify: () => Promise<Verdict>, freeze: boolean): Promise<boolean> => {
      if (seen[check] || !wanted.has(check) || exhausted(check) || Date.now() < (retryAt[check] ?? 0)) return false
      const lookStart = Date.now()
      let v: Verdict | null = null
      if (!freeze) v = await verify()
      await releaseAll()
      v ??= await verify()
      lookMs += Date.now() - lookStart
      if (v.inconclusive) {
        skipped[check] = v.detail
        skips[check] = (skips[check] ?? 0) + 1
        retryAt[check] = Date.now() + 500
        return true
      }
      await screen(`1-${check}`)
      if (v.ok) seen[check] = `${detail}; ${v.detail}`
      else {
        ;(rejected[check] ??= []).push(`${detail}: ${v.detail}`)
        retryAt[check] = Date.now() + 2000
        note(`${check}: look ${rejected[check].length} of ${MAX_LOOKS} failed: ${v.detail}`)
        for (const [name, frame] of Object.entries(v.frames ?? {})) writePng(frame, join(OUT, `${size}-1-${check}-look${rejected[check].length}-${name}.png`), 3)
      }
      return true
    }
    const verifyActor = (i: number, resolved: boolean) => lookUntil(1500, (s, page) => {
      const a = g.actors[i]
      const set = getSprites().problems[a.kind]
      const frames: SpriteCandidate[] = resolved
        ? [{ label: 'resolved', surface: set.resolved }]
        : [
            { label: 'stand', surface: set.stand },
            ...set.walk.map((surface, k) => ({ label: `walk ${k}`, surface })),
            ...set.attack.map((surface, k) => ({ label: `attack ${k}`, surface })),
            { label: 'pain', surface: set.pain },
            { label: 'pain', surface: set.pain, flash: 0.6 },
            ...set.resolving.map((surface, k) => ({ label: `resolving ${k}`, surface })),
            { label: 'resolved', surface: set.resolved },
          ]
      const m = matchSprite(page, g, a, frames, tintOf(s))
      const text = `${a.kind} sprite (${m.label}, ${a.state}, ${dist(a).toFixed(1)} tiles, ${Math.round(bearing(g, a.x, a.y) / DEG)} deg): ${pct(m.score)} of ${m.pixels} px as the painter draws it, ${pct(m.empty)} still the empty view`
      if (m.pixels < MIN_SPRITE_PX) return { ok: false, inconclusive: true, detail: `${text}; too few of its pixels are in the open view`, frames: { page, expected: m.want } }
      return { ok: m.score >= SPRITE_MATCH && (!resolved || m.label === 'resolved'), detail: text, frames: { page, expected: m.want } }
    })
    const verifyToolFrame = () => lookUntil(400, (s, page) => {
      const p = g.player
      if (p.toolFrame < 0) return { ok: false, inconclusive: true, detail: 'the tool was idle again' }
      const t = toolFrames(p.tool)
      const tint = tintOf(s)
      const fire = matchTool(page, g, t.fire[Math.min(t.fire.length - 1, p.toolFrame)], tint)
      const idle = matchTool(page, g, t.idle, tint)
      const text = `${p.tool} fire frame ${p.toolFrame}: ${pct(fire.score)} drawn (bob ${fire.dx},${fire.dy}), the idle frame ${pct(idle.score)}`
      return { ok: fire.score >= TOOL_MATCH && fire.score - idle.score >= TOOL_MARGIN, detail: text }
    })
    const verifyHurt = () => lookUntil(250, (s, page) => {
      if (g.player.damageFlash < MIN_FLASH) return { ok: false, inconclusive: true, detail: `the flash was spent (${g.player.damageFlash} tics)` }
      const m = matchHurtTint(page, g, hurtFlashOf(s.p.damageFlash), s.pickupFlash)
      return { ok: m.score >= TINT_MATCH && m.untinted < 1 - TINT_MATCH, frames: { page, expected: m.expected }, detail: `hurt flash ${g.player.damageFlash} tics: ${pct(m.score)} of ${m.pixels} tinted view px as the painter draws them, ${pct(m.untinted)} still untinted` }
    })
    const verifyMessage = () => lookUntil(1000, (s, page) => {
      if (!s.msg) return { ok: false, inconclusive: true, detail: 'the message was gone' }
      const m = matchMessage(page, g, s.msg, { skill: s.p.skillTics / POWERUP_TICS, sandbox: s.p.sandboxTics / POWERUP_TICS })
      return { ok: m.pixels >= MIN_INK && m.score >= TEXT_MATCH, detail: `message "${s.msg}": ${pct(m.score)} of ${m.pixels} ink px drawn in its place` }
    })
    let prevFlash = 0, prevContext = 100, prevMsg = '', timing: 'off' | 'on' | 'done' = 'off'
    let switchedWithEvals = false
    const t0 = Date.now()
    const untilTally = wanted.has('tally')
    const budget = 8 * 60 * 1000
    let lastTile = -1, movedAt = Date.now()
    while (Date.now() - t0 < budget) {
      s = await snap()
      const tile = Math.floor(s.p.y) * g.level.size + Math.floor(s.p.x)
      if (tile !== lastTile) [lastTile, movedAt] = [tile, Date.now()]
      if (s.tallyOpen || s.phase === 'complete') break
      if (!untilTally && routeWanted.every((k) => seen[k] || exhausted(k))) break
      if (s.phase === 'exceeded') {
        resets++
        // What drained the context, for diagnosing a run that keeps running out.
        sync(s)
        noteLoss(s)
        const file = join(OUT, `${size}-route-exceeded-${resets}.json`)
        writeFileSync(file, JSON.stringify({ room: roomOf(g.level, s.p.x, s.p.y), gameSeconds: s.tic / TIC_RATE, losses }, null, 1))
        losses.length = 0
        note(`route: context exceeded in ${roomOf(g.level, s.p.x, s.p.y)}; retrying (${resets}); context losses in ${rel(file)}`)
        await recoverFromExceeded()
        lossContext = (await snap()).p.context
        continue
      }
      sync(s)
      noteLoss(s)
      if (step % 40 === 0) await syncWalls()
      const p = g.player
      /**
       * A capture can take a second or more with the controls released, so what came
       * before it is stale: read the game again, and judge the checks after it
       * (and steer) from that. The hurt bookkeeping (prevFlash, prevContext,
       * prevMsg) stays at the last iteration's values until then, so a hit or
       * pickup during the look is still noticed against them.
       */
      const looked = async (took: boolean) => {
        if (took) {
          s = await snap()
          sync(s)
          noteLoss(s)
        }
      }
      const live = g.actors.find((a) => isLive(a) && isShown(a) && playerSees(g, a) && dist(a) < 7 && facing(a, 12))
      if (live) await looked(await capture('problem', `${live.kind} (${live.state}) ${dist(live).toFixed(1)} tiles ahead in ${roomOf(g.level, p.x, p.y)}`, () => verifyActor(g.actors.indexOf(live), false), true))
      const aim = p.toolFrame >= 0 && p.toolFrame <= 1 && p.tool !== 'linter' ? aimTarget(g) : null
      if (aim && aim.ahead < 5) await looked(await capture('tool-use', `${p.tool} frame ${p.toolFrame} aimed at ${aim.actor.kind} (${aim.actor.state})`, verifyToolFrame, false))
      const done = g.actors.find((a) => a.state === 'resolved' && playerSees(g, a) && dist(a) < 4 && facing(a, 25, 6))
      if (done) await looked(await capture('resolved', `${done.kind} resolved ${dist(done).toFixed(1)} tiles away`, () => verifyActor(g.actors.indexOf(done), true), true))
      if (p.damageFlash > prevFlash && p.context <= prevContext - 5) await looked(await capture('hurt', `context ${prevContext} -> ${p.context}`, verifyHurt, false))
      prevFlash = p.damageFlash
      prevContext = p.context
      if (s.msg && s.msg !== prevMsg && /^\+\d+ TOKENS|^CONTEXT \+|^COMPACTED|^GPU ACQUIRED|INSTALLED$|^BACKUP FOUND|^SKILL\.MD|^SANDBOX ON/.test(s.msg)) await looked(await capture('pickup', `"${s.msg}"`, verifyMessage, false))
      prevMsg = s.msg
      // Out of context during a look: the next iteration recovers; nothing below may press keys on that screen.
      if (s.phase !== 'playing' || s.mode !== 'game') continue
      // Once the eval suite is owned and nothing is close, switch tools again.
      if (wanted.has('tools') && !switchedWithEvals && p.tools.evals && p.tokens > 0 && p.toolFrame < 0 && !g.actors.some((a) => isLive(a) && a.alerted && dist(a) < 10)) {
        switchedWithEvals = true
        toolResults.push(await toolSwitch('with-evals'))
      }
      // Frame times over 10 s in the loading bay, the busiest room (no screenshots meanwhile).
      if (timing === 'off' && roomOf(g.level, p.x, p.y) === 'loading bay') {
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
    if (!s.tallyOpen && s.phase !== 'complete') {
      const why = Date.now() - t0 >= budget ? `out of its ${budget / 1000} s` : 'stopped early'
      routeShort = `${why} in ${roomOf(g.level, s.p.x, s.p.y)} at (${s.p.x.toFixed(1)}, ${s.p.y.toFixed(1)}), heading for ${nav.goalKey || 'nothing'}, on that tile ${((Date.now() - movedAt) / 1000).toFixed(0)} s, keys ${JSON.stringify(s.p.keys)}, ${(s.tic / TIC_RATE).toFixed(0)} s game time`
    }
    note(`route ended: phase ${s.phase}, tally ${s.tallyOpen ? 'open' : 'closed'}, ${(s.tic / TIC_RATE).toFixed(0)} s game time, ${resets} exceeded, ${s.resolved} resolved, context ${s.p.context}, tokens ${s.p.tokens}, ${(lookMs / 1000).toFixed(1)} s looking, looks that could not judge ${JSON.stringify(skips)}`)
    for (const k of routeWanted) {
      if (k === 'tally') continue
      const bad = rejected[k]
      pass(k, !!seen[k], seen[k] ?? (bad ? `failed the pixel check ${bad.length} times: ${bad.join(' | ')}` : skipped[k] ? `seen, but never in a state to judge the pixels; last: ${skipped[k]}` : `not seen on the route (${CHECKS[k]})`))
    }
  }
  if (wanted.has('tools')) pass('tools', toolResults.every((r) => r.ok), toolResults.map((r) => r.detail).join('; '))

  // ---- tally: focus lands on Next Floor; it starts floor 2 (desktop) or Retry Floor restarts (phone); keys drive the game after
  if (wanted.has('tally')) {
    await sleep(800)
    const focus = await c.evaluate(`(() => { const a = document.activeElement; return { text: a?.textContent, disabled: a?.disabled, inTally: !!a?.closest('.slop-tally') } })()`)
    await screen('7a-tally')
    if (!s.tallyOpen) pass('tally', false, `the floor was not completed (phase ${s.phase})${routeShort ? `: the bot ran ${routeShort}` : ''}`)
    else {
      const floorBefore = s.floor
      if (phone) await restartAfterTally()
      else {
        await c.press('Enter')
        await sleep(600)
      }
      const after = await snap()
      await screen(phone ? '7b-after-retry' : '7b-next-floor')
      const before = after.p.angle
      await c.press('ArrowRight', 300)
      const turned = (await snap()).p.angle
      const wantFloor = phone ? floorBefore : floorBefore + 1
      const ok = focus.inTally && focus.text === 'Next Floor' && !focus.disabled && !after.tallyOpen && after.phase === 'playing' && after.floor === wantFloor && turned !== before
      pass('tally', ok, `focus on "${focus.text}" (in dialog: ${focus.inTally}, disabled: ${!!focus.disabled}); after ${phone ? 'Retry Floor' : 'Next Floor'}: floor ${floorBefore} -> ${after.floor}, tally ${after.tallyOpen ? 'open' : 'closed'}, phase ${after.phase}, context ${after.p.context}; ArrowRight turned ${before.toFixed(2)} -> ${turned.toFixed(2)}`)
    }
  }

  // ---- exceeded: walk the route without tools; once hurt, stand and face the problem
  if (wanted.has('exceeded')) {
    if ((await snap()).tallyOpen) await restartAfterTally()
    passive = true
    nav.path = null
    nav.goalKey = ''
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
    pass('exceeded', at.phase === 'exceeded' && s.phase === 'playing' && s.p.context === s.startContext,
      `phase ${at.phase} in ${roomOf(g.level, at.p.x, at.p.y)}; after retry input: phase ${s.phase}, context ${s.p.context}`)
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
