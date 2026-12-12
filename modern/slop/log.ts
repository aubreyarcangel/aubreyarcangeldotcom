import { floorIndex } from './universe.ts'
import { panelId } from './decor.ts'
import type { Game } from './rules.ts'

const archive = [
  [
    ['HR  /  NIGHT SHIFT', 'Everyone accepted the buyout except you.', 'Your agent declined it on your behalf.'],
    ['SECURITY  /  BADGE 001', 'The doors require a human signature.', 'That is why we kept you.'],
    ['HR  /  STAFF DIRECTORY', 'Every headshot has the same face.', 'Payroll insists they are all contractors.'],
    ['ON CALL  /  SUNDAY 23:58', 'Ship before Monday. If you need more time,', 'change the time zone in Production.'],
  ],
  [
    ['BUILD  /  THROUGHPUT', 'We measure output in lines per hour.', 'Deleting a bug counts against your quota.'],
    ['QUALITY  /  POLICY UPDATE', 'All tests now pass on the first attempt.', 'We stopped running the second attempt.'],
    ['REVIEW  /  QUEUE 2064', 'We trained a model on your approvals.', 'It has never seen you reject anything.'],
    ['LEGAL  /  RETENTION', 'Do not delete the generated backups.', 'They are the only copies of the source.'],
  ],
  [
    ['INCIDENT  /  SEVERITY ZERO', 'The dashboard went green at 03:14.', 'That was when the sensors melted.'],
    ['SUPPORT  /  AUTO-REPLY', 'Every ticket was closed as a duplicate.', 'We are still looking for the original.'],
    ['FACILITIES  /  COOLING', 'The fans are running backwards.', 'The rollback included the firmware.'],
    ['HANDOFF  /  SUNDAY 23:58', 'The last engineer changed the time zone.', 'You have been here for six Mondays.'],
  ],
]
type Note = string[]
const active = new WeakMap<Game, { note: Note; until: number }>()
export function nearby(g: Game) {
  const { player: p, level: l } = g
  if (g.pushwall) return
  const dx = Math.cos(p.angle),
    dy = Math.sin(p.angle)
  for (let d = 0.08; d < 1.85; d += 0.04) {
    const x = Math.floor(p.x + dx * d),
      y = Math.floor(p.y + dy * d),
      i = y * l.size + x
    if (l.doorAt[i] >= 0) return
    if (!l.walls[i]) continue
    if (l.secrets.some((s) => s.x === x && s.y === y)) return
    const floor = floorIndex(l.name),
      id = panelId(floor, x, y, l.walls[i])
    return id !== undefined && id >= 2 ? archive[floor][id - 2] : undefined
  }
}
export function readLog(g: Game) {
  const current = active.get(g)
  return current && g.tic < current.until ? current.note : undefined
}
export function clearLog(g: Game) {
  active.delete(g)
  trail.delete(g)
  radio.delete(g)
}
export function openLog(g: Game) {
  const note = nearby(g)
  if (!note) return false
  if (readLog(g) === note) clearLog(g)
  else {
    active.set(g, { note, until: g.tic + 420 })
    if (note === archive[0][1]) trail.set(g, Math.max(1, trail.get(g) ?? 0))
    if (note === archive[0][0] && trail.get(g) === 1) trail.set(g, 2)
  }
  return true
}

const trail = new WeakMap<Game, number>()
const radio = new WeakMap<Game, { line: string; until: number }>()
export function report(g: Game) {
  if (g.level.name !== 'The Harness') return
  for (const e of g.events) {
    if (e.type === 'secret')
      radio.set(g, { line: 'Unlisted storage detected. Please forget what you just saw.', until: g.tic + 350 })
    if (e.type === 'key' && e.key === 'approval')
      radio.set(g, { line: 'Approval granted. Accountability transferred to the last human.', until: g.tic + 350 })
  }
}
export function broadcast(g: Game) {
  const event = radio.get(g)
  return event && event.until > g.tic ? event.line : undefined
}
export function hint(g: Game) {
  const note = readLog(g),
    state = trail.get(g)
  const i = g.level.secrets.findIndex((s) => s.x === 20 && s.y === 53)
  if (i < 0 || g.secretsPushed[i]) return
  if (state === 2) {
    const { x, y } = g.player
    // Follow the cold aisle around the separating wall and through both doors.
    const [tx, ty] =
      y >= 50 && x < 12
        ? Math.abs(x - 6.5) > 0.45
          ? [6.5, 51.5]
          : [6.5, 49.5]
        : y < 50
          ? Math.abs(x - 16.5) > 0.45
            ? [16.5, 49.5]
            : [16.5, 51.5]
          : [19.5, 53.5]
    const dx = tx - x,
      dy = ty - y
    if (x >= 19 && x < 20 && y >= 53 && y < 54) return 'FACE EAST  /  USE THE WALL'
    const angle = Math.atan2(dy, dx) - g.player.angle
    const direction = Math.cos(angle) > 0.96 ? 'AHEAD' : Math.sin(angle) > 0 ? 'RIGHT' : 'LEFT'
    return 'CACHE ROUTE  /  ' + direction + '  /  ' + Math.ceil(Math.hypot(dx, dy)) + ' m'
  }
  if (note === archive[0][0]) return 'PAIR  /  VERIFY YOUR BADGE AT HUMAN OVERSIGHT'
  if (state === 1) return 'PAIR  /  MATCH BADGE 001 TO HUMANS ON CALL'
}
