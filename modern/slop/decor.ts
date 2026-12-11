import { rooms, sheet, units } from './atlas.ts'
import { floors } from './universe.ts'
import { WALL } from './rules.ts'

export interface Skin {
  canvas: HTMLCanvasElement
  pixels: Uint32Array
}
export const decor: Skin[][] = []
export function prepareDecor() {
  for (const [index, f] of floors.entries()) {
    const set: Skin[] = []
    for (let j = 0; j < 6; j++) {
      const c = sheet(512)
      const accent = f.color
      const text = (s: string, y: number, size: number, color: string) => {
        c.fillStyle = color
        c.textAlign = 'center'
        c.font = '900 ' + size + 'px Arial'
        c.fillText(s, 256, y, 415)
      }
      c.fillStyle = '#091422'
      c.fillRect(0, 0, 512, 512)
      if (j < 2) {
        c.drawImage(rooms[j === 0 ? 4 + index : 7], 12, 15, 488, 460)
        c.fillStyle = '#101825'
        c.fillRect(0, 412, 512, 13)
        c.fillStyle = accent
        c.fillRect(6, 427, 500, 4)
        text(j === 0 ? ['CAMPUS  /  01', 'ASSEMBLY  /  02', 'CORE  /  03'][index] : 'RETIRED MODELS', 498, 19, accent)
      } else {
        c.drawImage(rooms[2], 0, 0)
        c.fillStyle = '#060e18'
        c.fillRect(26, 25, 460, 460)
        c.fillStyle = accent
        c.fillRect(37, 37, 438, 46)
        text('∞   SLOP SYSTEMS    /    0' + (index + 1), 70, 25, '#06111d')
        if (j === 2) {
          text(f.signal, 156, 37, accent)
          text(f.metric, 298, 110, '#f6fffc')
          for (let i = 0; i < 48; i++) {
            const h = 13 + ((i * 23) % 38) + i * 1.3
            c.fillStyle = accent
            c.fillRect(65 + i * 8, 425 - h, 5, h)
          }
        } else {
          const lines = f.lines[j - 3]
          text(lines[0], 193, 85, '#edf9ff')
          text(lines[1], 277, 80, accent)
          if (index === 0 && j === 4) {
            for (let n = 0; n < 7; n++) c.drawImage(units[8], 47 + 60 * n, 295, 60, 60)
          } else {
            c.strokeStyle = accent
            c.lineWidth = 6
            for (let n = 0; n < 14; n++) {
              c.beginPath()
              c.moveTo(56 + n * 28, 360)
              c.lineTo(82 + n * 28, 311)
              c.stroke()
            }
          }
          text(lines[2], 423, 31, '#edf9ff')
        }
        for (let y = 40; y < 470; y += 4) {
          c.fillStyle = '#0002'
          c.fillRect(38, y, 436, 1)
        }
      }
      set.push({ canvas: c.canvas, pixels: new Uint32Array(c.getImageData(0, 0, 512, 512).data.buffer) })
    }
    decor.push(set)
  }
}
// Repeatable placements keep wayfinding consistent on each run.
export function panelId(floor: number, x: number, y: number, id: number) {
  if (!id || id === WALL.deploy || id === WALL.vault) return
  const n = (x * 19 + y * 31) % 17
  const base = [6, 7, 8][floor]
  const row = [50, 49, 49][floor]
  if (y === row && Math.abs(x - base) <= 4) {
    const k = x - base
    if (k === -2) return 3
    if (k === 2) return 2
    if (Math.abs(k) === 3) return 0
    return
  }
  if (n === 0 || n === 9) return 3 + ((x + y) % 3)
  if (n === 3) return 2
  if (n === 12 && floor > 0) return 1
  if (id === WALL.panel || id === WALL.hall || id === WALL.office) return n % 3 === 1 ? undefined : 0
}

export function skin(floor: number, x: number, y: number, id: number) {
  const panel = panelId(floor, x, y, id)
  return panel === undefined ? undefined : decor[floor][panel]
}
