/**
 * Headless difficulty bot for one Slop 3D floor. A bot estimate, not a player.
 *
 * Plays through the real rules (real loadout, damage and pickups, no cheats):
 * path-finds the route (approval key, APPROVE? door, API key, API-key door,
 * DEPLOY switch), turns to problems it can see or that just cost it context,
 * uses the best owned tool that has tokens, and detours for useful pickups.
 * Each skill level adds human-ish limits: reaction delay, aim jitter and a
 * turn-rate cap.
 *
 * Usage: node scripts/slop/balance.ts [seeds=50] [--floor=1] [--verbose]
 *   --floor=N  play floor N, starting with the game's opening loadout (a
 *              player arriving from the floor before usually has more)
 *   VARIANT="x,y,ch;x,y,ch"  swap level tiles (try pickup or layout changes)
 *   SKILLS_JSON='[{"name":"..","reaction":21,"jitterDeg":6,"turnDeg":6,"assistDeg":0}]'  replace the skill list
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEG, TIC_RATE } from '../../src/apps/slop/common.ts'
import { FLOORS } from '../../src/apps/slop/floors.ts'
import { isLive } from '../../src/apps/slop/presence.ts'
import { idleInput, newGame, parseLevel, playSeconds, stepTic, RUN_TURN_DEG } from '../../src/apps/slop/rules.ts'
import type { Actor, Tally, TicInput } from '../../src/apps/slop/rules.ts'
import { LINTER_RANGE, toolSlot } from '../../src/apps/slop/tools.ts'
import { bestToolSlot, exitRoom, navigate, nearestProblem, newNav, roomOf, wrap } from './floor.ts'
import { cliArgs, outDir, positiveInt, rel, usageError } from './lib.ts'

const args = cliArgs(['verbose', 'floor'], 1)
let runs = 50
let floor = 1
try {
  runs = positiveInt(args.positional[0] ?? '50', 'The seed count')
  floor = positiveInt(args.flags.get('floor') ?? '1', '--floor')
  if (floor > FLOORS.length) throw new Error(`--floor must be at most ${FLOORS.length}`)
} catch (e) {
  usageError(e)
}
let level = FLOORS[floor - 1].level
if (process.env.VARIANT) {
  const rows = FLOORS[floor - 1].rows.map((r) => r.split(''))
  for (const part of process.env.VARIANT.split(';')) {
    const [x, y, c] = part.split(',')
    rows[Number(y)][Number(x)] = c
  }
  level = parseLevel(level.name, rows.map((r) => r.join('')), level.parSeconds)
}
const lastRoom = exitRoom(level)
const verbose = args.flags.has('verbose')
/** Context below which the bot stops fighting in the last room and goes for DEPLOY. */
const BAIL_CONTEXT = 50
/**
 * How close it walks in with the linter. This and the problem range, touch
 * radius and cadences below differ from browser.ts, which acts on state one
 * round trip old with several tics per step; this bot sees every tic exactly.
 * The two sets were never tuned against each other.
 */
const LINTER_APPROACH = LINTER_RANGE - 0.2

interface Skill {
  name: string
  /** Tics before it acts on a new target or a hit from behind. */
  reaction: number
  jitterDeg: number
  /** Radians per tic. */
  turn: number
  /** Extra aim cone (the phone UI's aim assist). */
  assistDeg?: number
}
let skills: Skill[] = [
  { name: 'low (keyboard turning, slow to react, loose aim)', reaction: 35, jitterDeg: 10, turn: RUN_TURN_DEG * DEG },
  { name: 'mid (careful first-timer)', reaction: 21, jitterDeg: 6, turn: 6 * DEG },
  { name: 'high (practiced, mouse)', reaction: 10, jitterDeg: 2.5, turn: 10 * DEG },
]
if (process.env.SKILLS_JSON) {
  skills = (JSON.parse(process.env.SKILLS_JSON) as (Omit<Skill, 'turn'> & { turnDeg: number })[]).map((k) => ({ ...k, turn: k.turnDeg * DEG }))
}

// xorshift for the bot's own jitter, separate from the game's generator.
let bs = 1
const brnd = () => {
  bs ^= bs << 13
  bs >>>= 0
  bs ^= bs >>> 17
  bs ^= bs << 5
  bs >>>= 0
  return bs / 4294967296
}

interface Stats {
  done: boolean; exceeded: boolean; stuck: boolean; seconds: number; context: number; tokens: number
  minContext: number; hurt: number; spent: number; ranDry: number; misses: number; uses: number
  room: string; tally: Tally | null; lossBy: Record<string, number>; lossByKind: Record<string, number>
}

function play(seed: number, sk: Skill): Stats {
  bs = (seed * 2654435761) >>> 0 || 1
  const g = newGame(level, { seed })
  g.aimAssist = (sk.assistDeg ?? 0) * DEG
  const inp: TicInput = idleInput()
  const lv = g.level
  const n = lv.size
  let target: Actor | null = null, seen = 0, jitter = 0, jitterAge = 0
  const nav = newNav()
  let lastX = g.player.x, lastY = g.player.y, still = 0, unstick = 0
  let hurtDelay = -1, hurtAngle = 0, hurtLook = 0
  const lossBy: Record<string, number> = {}
  const lossByKind: Record<string, number> = {}
  let minContext = 100, hurt = 0, spent = 0, ranDry = 0, misses = 0, uses = 0
  const turnToward = (want: number) => {
    const diff = wrap(want - g.player.angle)
    inp.turnDelta = Math.max(-sk.turn, Math.min(sk.turn, diff))
    return diff
  }
  for (let t = 0; t < TIC_RATE * 900 && g.phase === 'playing'; t++) {
    const p = g.player
    Object.assign(inp, idleInput(), { run: true })
    if (p.toolFrame < 0) {
      const best = bestToolSlot(p)
      if (toolSlot(p.tool) !== best) inp.selectTool = best
    }
    // What it can react to: live problems on screen, or touching it with a clear line.
    // In the last room, low on context or out of tokens, it makes for DEPLOY instead of fighting.
    const bail = roomOf(lv, p.x, p.y) === lastRoom && (p.context < BAIL_CONTEXT || p.tokens === 0)
    const found = bail ? null : nearestProblem(g, 14, 1.6)
    const near = found?.actor ?? null
    const bd = found?.dist ?? 1e9
    if (near !== target) {
      if (!target || !near || !isLive(target)) seen = 0
      target = near
      jitter = (brnd() * 2 - 1) * sk.jitterDeg * DEG
      jitterAge = 0
    }
    if (hurtDelay > 0 && --hurtDelay === 0) hurtLook = 50
    if (target) {
      seen++
      hurtLook = 0
      if (++jitterAge > 35) {
        jitter = (brnd() * 2 - 1) * sk.jitterDeg * DEG
        jitterAge = 0
      }
      if (seen > sk.reaction) {
        const diff = turnToward(Math.atan2(target.y - p.y, target.x - p.x) + jitter)
        // It uses the tool once it believes it is on target (its own jittered aim).
        if (Math.abs(diff) < 2 * DEG) inp.fire = p.toolFrame >= 0 ? p.tool === 'evals' || p.tool === 'verifier' : !p.fireHeld
        // The linter walks in and holds its ground; other tools back off when touched.
        if (p.tool === 'linter') {
          if (bd > LINTER_APPROACH) inp.forward = 1
        } else if (bd < 1.6) inp.forward = -1
      }
    } else if (hurtLook > 0) {
      hurtLook--
      turnToward(hurtAngle)
    } else {
      // Navigation: a worthwhile pickup within its detour budget, else the next route goal.
      const { path, atExit } = navigate(g, nav, { refresh: 20, detours: true })
      if (atExit) {
        const diff = turnToward(Math.atan2(lv.exit.y + 0.5 - p.y, lv.exit.x + 0.5 - p.x))
        if (Math.abs(diff) < 0.2) inp.use = t % 10 === 0
      } else if (path && path.length) {
        const diff = turnToward(Math.atan2(((path[0] / n) | 0) + 0.5 - p.y, (path[0] % n) + 0.5 - p.x))
        const d = lv.doorAt[path[0]]
        if (d >= 0 && g.doors[d].state !== 'open') {
          if (Math.abs(diff) < 0.3) inp.use = t % 8 === 0
        } else if (Math.abs(diff) < 0.6) inp.forward = 1
        if (unstick > 0) {
          unstick--
          inp.strafe = Math.floor(t / 35) % 2 ? 1 : -1
          inp.forward = -0.5
        }
      }
    }
    const before = p.tokens
    stepTic(g, inp)
    spent += Math.max(0, before - g.player.tokens)
    let attacker = '?'
    for (const e of g.events) {
      if (e.type === 'attack' && e.hit) attacker = g.actors[e.actor].parent >= 0 ? `${e.kind} (spawned)` : e.kind
      if (e.type === 'hurt') {
        hurt += e.amount
        lossByKind[attacker] = (lossByKind[attacker] ?? 0) + e.amount
        const room = roomOf(lv, g.player.x, g.player.y)
        lossBy[room] = (lossBy[room] ?? 0) + e.amount
        if (!target) {
          hurtDelay = sk.reaction
          hurtAngle = e.from + (brnd() * 2 - 1) * 20 * DEG
        }
      }
      if (e.type === 'outOfTokens') ranDry++
      // One Eval Suite run can hit several problems: count runs, and runs that hit nothing.
      if (e.type === 'toolMissed') misses++
      if (e.type === 'toolUsed') uses++
    }
    g.events.length = 0
    minContext = Math.min(minContext, g.player.context)
    if (Math.abs(g.player.x - lastX) + Math.abs(g.player.y - lastY) < 0.001 && !target) {
      if (++still > 140) {
        unstick = 40
        still = 0
      }
    } else still = 0
    lastX = g.player.x
    lastY = g.player.y
  }
  return {
    done: g.phase === 'complete', exceeded: g.phase === 'exceeded', stuck: g.phase === 'playing',
    seconds: playSeconds(g), context: g.player.context, tokens: g.player.tokens,
    minContext, hurt, spent, ranDry, misses, uses, room: roomOf(lv, g.player.x, g.player.y), tally: g.tally, lossBy, lossByKind,
  }
}

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b)
const med = (xs: number[]) => (xs.length ? sorted(xs)[xs.length >> 1] : NaN)
const q = (xs: number[], f: number) => (xs.length ? sorted(xs)[Math.min(xs.length - 1, Math.floor(xs.length * f))] : NaN)
const pct = (k: number, of: number) => `${of ? Math.round((k / of) * 100) : 0}%`

const lines: string[] = []
const say = (s: string) => {
  console.log(s)
  lines.push(s)
}
const table: string[][] = [['skill', 'completed', 'exceeded', 'stuck', 'median s', 'exit context', 'lowest context', 'miss rate']]
say(`Slop 3D balance bot, floor ${floor} (${level.name}), ${runs} seeds per skill${process.env.VARIANT ? `, VARIANT ${process.env.VARIANT}` : ''}`)
for (const sk of skills) {
  const all: Stats[] = []
  for (let i = 0; i < runs; i++) all.push(play(1 + i * 7919, sk))
  const done = all.filter((s) => s.done)
  const ended: Record<string, number> = {}
  for (const s of all.filter((s) => !s.done)) {
    const k = `${s.exceeded ? 'exceeded' : 'stuck'} in ${s.room}`
    ended[k] = (ended[k] ?? 0) + 1
  }
  const missRate = pct(all.reduce((a, s) => a + s.misses, 0), all.reduce((a, s) => a + s.uses, 0))
  say(`\n== ${sk.name}: reaction ${sk.reaction} tics, jitter ${sk.jitterDeg} deg, turn ${(sk.turn / DEG).toFixed(1)} deg/tic`)
  say(`  completed ${done.length}/${runs} (${pct(done.length, runs)}), exceeded ${all.filter((s) => s.exceeded).length}, stuck ${all.filter((s) => s.stuck).length}`)
  say(`  finished runs: median time ${med(done.map((s) => s.seconds)).toFixed(0)} s, context at exit median ${med(done.map((s) => s.context))} (p25 ${q(done.map((s) => s.context), 0.25)}, p75 ${q(done.map((s) => s.context), 0.75)}, at 100: ${done.filter((s) => s.context === 100).length}), tokens at exit median ${med(done.map((s) => s.tokens))}`)
  say(`  all runs: median lowest context ${med(all.map((s) => s.minContext))}, median context lost ${med(all.map((s) => s.hurt))}, median tokens spent ${med(all.map((s) => s.spent))}, runs that ran dry ${all.filter((s) => s.ranDry > 0).length}, miss rate ${missRate}`)
  const tallies = done.flatMap((s) => (s.tally ? [s.tally] : []))
  if (tallies.length) {
    say(`  tally (finished): resolved median ${med(tallies.map((x) => x.resolvedPct))}% (100%: ${tallies.filter((x) => x.resolvedPct === 100).length}), GPUs median ${med(tallies.map((x) => x.gpus))}/${tallies[0].gpusTotal}, under par ${tallies.filter((x) => x.seconds < x.parSeconds).length}/${tallies.length}, score median ${med(tallies.map((x) => x.score))}`)
  }
  const rooms = new Map<string, number>()
  for (const s of all) for (const [k, v] of Object.entries(s.lossBy)) rooms.set(k, (rooms.get(k) ?? 0) + v)
  say(`  mean context lost per run by area: ${[...rooms].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / runs).toFixed(1)}`).join(', ')}`)
  const kinds = new Map<string, number>()
  for (const s of all) for (const [k, v] of Object.entries(s.lossByKind)) kinds.set(k, (kinds.get(k) ?? 0) + v)
  say(`  mean context lost per run by problem: ${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / runs).toFixed(1)}`).join(', ')}`)
  say(`  runs that reached the ${lastRoom} ${all.filter((s) => s.done || s.room === lastRoom).length}, of those ending there exceeded: ${all.filter((s) => s.exceeded && s.room === lastRoom).length}`)
  say(`  where unfinished runs ended: ${JSON.stringify(ended)}`)
  if (verbose) for (const s of all) say(JSON.stringify({ ...s, tally: undefined }))
  table.push([
    sk.name.split(' ')[0], `${done.length}/${runs}`, String(all.filter((s) => s.exceeded).length), String(all.filter((s) => s.stuck).length),
    med(done.map((s) => s.seconds)).toFixed(0), String(med(done.map((s) => s.context))), String(med(all.map((s) => s.minContext))), missRate,
  ])
}

const widths = table[0].map((_, c) => Math.max(...table.map((r) => r[c].length)))
say('\nSummary (median over finished runs for time and exit context, all runs for lowest context)')
for (const r of table) say(`  ${r.map((v, c) => v.padEnd(widths[c])).join('  ')}`)
const file = join(outDir('balance'), floor === 1 ? 'summary.txt' : `summary-floor${floor}.txt`)
writeFileSync(file, `${lines.join('\n')}\n`)
console.log(`\nWrote ${rel(file)}`)
