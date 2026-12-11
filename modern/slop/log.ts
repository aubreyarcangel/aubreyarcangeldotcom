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
}
export function openLog(g: Game) {
  const note = nearby(g)
  if (!note) return false
  if (readLog(g) === note) clearLog(g)
  else active.set(g, { note, until: g.tic + 420 })
  return true
}
