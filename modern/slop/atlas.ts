import { WALL } from './rules.ts'
import { getArt } from './art.ts'
import type { Surface } from './art.ts'

declare const IMAGES: string[]
export const units: HTMLCanvasElement[] = []
export const gear: HTMLCanvasElement[] = []
export const panels = new Map<Surface, Uint32Array>()
export const rooms: HTMLCanvasElement[] = []
export const names = [
  'slop',
  'hallucination',
  'loop',
  'greenpr',
  'overthinker',
  'subagent',
  'trashmountain',
  'flakytest',
]
export const accents = ['#ff581f', '#d087ff', '#56faff', '#58ff88', '#f969bf', '#ff5158', '#ffa228', '#65a0ff']
export const toolColors = ['#ff9c30', '#55ffed', '#d887ff', '#ffda57']
export function sheet(n: number) {
  const c = document.createElement('canvas')
  c.width = c.height = n
  return c.getContext('2d', { willReadFrequently: true })!
}
export async function loadArt() {
  const images = await Promise.all(
    IMAGES.map(async (src) => {
      const i = new Image()
      i.src = src
      await i.decode()
      return i
    }),
  )
  for (const [idx, img] of images.entries()) {
    const grid = idx === 0 || idx === 3 ? 3 : 2,
      size = idx === 3 ? 224 : idx === 0 ? 384 : 512
    const w = img.width / grid,
      h = img.height / grid
    for (let i = 0; i < grid ** 2; i++) {
      const c = sheet(size)
      if (idx === 0) {
        const [x, y, r, b] = [
          [0, 0, 222, 160],
          [228, 0, 381, 164],
          [383, 0, 520, 161],
          [25, 161, 165, 320],
          [180, 164, 350, 315],
          [358, 170, 520, 310],
          [0, 321, 191, 520],
          [191, 315, 345, 520],
          [354, 324, 520, 520],
        ][i]
        const f = size / Math.max(r - x, b - y)
        c.drawImage(
          img,
          (x * img.width) / 520,
          (y * img.height) / 520,
          ((r - x) * img.width) / 520,
          ((b - y) * img.height) / 520,
          (size - (r - x) * f) / 2,
          size - (b - y) * f,
          (r - x) * f,
          (b - y) * f,
        )
      } else if (idx === 1) {
        const y = i < 2 ? 0 : 248
        c.drawImage(
          img,
          (i % 2) * w,
          (y * img.height) / 520,
          w,
          ((i < 2 ? 248 : 272) * img.height) / 520,
          0,
          0,
          size,
          size,
        )
      } else c.drawImage(img, (i % grid) * w, Math.floor(i / grid) * h, w, h, 0, 0, size, size)
      if (idx === 2 || idx === 4) {
        rooms.push(c.canvas)
        continue
      }
      const frame = c.getImageData(0, 0, size, size),
        d = frame.data
      for (let j = 0; j < d.length; j += 4) {
        const excess = d[j + 1] - Math.max(d[j], d[j + 2])
        if (excess > 12) {
          d[j + 3] = Math.max(0, 255 - 4 * (excess - 12))
          d[j + 1] -= excess
        }
      }
      c.putImageData(frame, 0, 0)
      ;(idx === 0 ? units : idx === 3 ? items : gear).push(c.canvas)
    }
  }
  const art = getArt()
  function panel(surface: Surface, id: number, caption = '', color = '#73fff5') {
    const c = sheet(512)
    c.drawImage(rooms[id], 0, 0)
    if (caption) {
      c.fillStyle = '#030913ef'
      c.fillRect(100, 158, 312, 96)
      c.shadowBlur = 18
      c.shadowColor = color
      c.fillStyle = color
      c.textAlign = 'center'
      c.font = 'bold 43px monospace'
      c.fillText(caption, 256, 220, 284)
      c.fillRect(100, 248, 312, 4)
    }
    panels.set(surface, new Uint32Array(c.getImageData(0, 0, 512, 512).data.buffer))
  }
  for (const id of Object.values(WALL)) {
    const label = ['', '', '', 'CARGO', 'BAY 04', 'TRANSIT', '', 'VAULT', 'DEPLOY', 'PIPELINE', 'QA LAB', '', 'NOC'][id]
    panel(art.walls[id], [0, 3, 0, 2, 2, 0, 3, 2, 2, 0, 2, 3, 0][id], label, '#ffad47')
  }
  panel(art.deployOn, 2, 'ONLINE')
  panel(art.jamb, 2)
  panel(art.doors.plain, 1, 'ACCESS')
  panel(art.doors.api, 1, 'API KEY', '#ffb33b')
  panel(art.doors.approval, 1, 'APPROVAL', '#ff6b76')
}
export const items: HTMLCanvasElement[] = []
export function collectible(id: string) {
  return items[
    ['tokens', 'context', 'compaction', 'skill', 'sandbox', 'gpu', 'floppy', 'approval', 'api'].indexOf(
      id === 'tokens_drop' ? 'tokens' : id,
    )
  ]
}
