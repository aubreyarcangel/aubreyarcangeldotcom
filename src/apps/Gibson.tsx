import { useEffect, useRef, useState } from 'react'
import './Gibson.css'

/*
 * "The Gibson": a first-person flight down the aisles of an endless GPU
 * cluster. Racks are wireframe boxes on a 2D canvas with a plain
 * perspective divide; files are model checkpoints. Only reachable from DOS.
 */

/** World units. Rows of racks repeat every ROW along z. */
const ROW = 12
const NEAR = 1.5
const FAR = 230
const SPEED = 14
const START_Z = 40
/** Racks closer than this get floating name/file tags. */
const TAG_RANGE = 60
/** Racks sit in columns either side of the aisle at x = 0. */
const COLS = [-46, -34, -22, -11, 11, 22, 34, 46]

const PALETTE = [
  { edge: '#46d4ff', glow: 'rgba(70, 212, 255, 0.55)' },
  { edge: '#ff5cc8', glow: 'rgba(255, 92, 200, 0.5)' },
  { edge: '#ffb43c', glow: 'rgba(255, 180, 60, 0.5)' },
  { edge: '#9b8cff', glow: 'rgba(155, 140, 255, 0.5)' },
]
const SKY = '#03030c'
const FLOOR = '#2a1d63'

const FILES = [
  'ckpt-0042.safetensors',
  'ckpt-1507.safetensors',
  'adapter_final_v2.bin',
  'adapter_final_v2_REAL.bin',
  'tokenizer.json',
  'optimizer.pt',
  'config.json',
  'lora_r16.safetensors',
  'rlhf_run_07.ckpt',
  'model-00003-of-00008',
  'eval_results.jsonl',
  'do_not_delete.pt',
  'merged_fp8.gguf',
  'vocab.txt',
]

/** Deterministic per-cell randomness, so the city is the same every visit. */
function hash(a: number, b: number, salt = 0): number {
  let h = (a * 374761393 + b * 668265263 + salt * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

interface Rack {
  x0: number
  x1: number
  z0: number
  z1: number
  h: number
  /** Height of one unit band. */
  unit: number
  color: (typeof PALETTE)[number]
  name: string
  file?: string
  /** Band index holding the labelled file. */
  fileBand: number
  seed: number
}

function rackAt(col: number, row: number): Rack | undefined {
  const cx = COLS[col]
  const r = hash(col, row)
  // Columns next to the aisle are always full; outer ones thin out.
  const outer = Math.abs(cx) > 30
  if (r < (outer ? 0.25 : 0.08)) return undefined
  const w = 3.2 + hash(col, row, 1) * 2.6
  const d = 3 + hash(col, row, 2) * 4
  const tall = hash(col, row, 3)
  const h = 6 + tall * tall * (outer ? 46 : 30)
  const unit = 1.6 + hash(col, row, 4) * 1.2
  const bands = Math.max(1, Math.floor(h / unit))
  const z0 = row * ROW + hash(col, row, 5) * 3
  const letter = String.fromCharCode(97 + ((col * 7 + row) % 26 + 26) % 26)
  return {
    x0: cx - w / 2,
    x1: cx + w / 2,
    z0,
    z1: z0 + d,
    h,
    unit: h / bands,
    color: PALETTE[Math.floor(hash(col, row, 6) * PALETTE.length)],
    name: `rack-${letter}${String(((row % 100) + 100) % 100).padStart(2, '0')}`,
    file:
      hash(col, row, 7) < 0.55
        ? FILES[Math.floor(hash(col, row, 8) * FILES.length)]
        : undefined,
    fileBand: Math.floor(hash(col, row, 9) * bands),
    seed: hash(col, row, 10),
  }
}

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const sectorOf = (z: number) =>
  `${String.fromCharCode(65 + (Math.floor(z / (ROW * 40)) % 26))}-${String(Math.floor(z / ROW) % 1000).padStart(3, '0')}`

export function Gibson() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hud, setHud] = useState({ sector: sectorOf(START_Z), hours: 1_507_000 })

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!wrap || !canvas || !ctx) return
    const still = prefersReducedMotion()

    let w = 0
    let h = 0
    let camZ = START_Z
    let t = 0
    let last = 0
    let raf = 0
    let hudAt = 0
    let hours = 1_507_000

    const draw = () => {
      ctx.fillStyle = SKY
      ctx.fillRect(0, 0, w, h)
      if (!w || !h) return

      const camX = still ? 0 : Math.sin(t * 0.23) * 3.2
      const camY = still ? 11 : 10 + Math.sin(t * 0.17) * 5
      const f = Math.max(w * 0.62, h * 0.7)
      const cx = w / 2
      const horizon = h * 0.42 + (still ? 0 : Math.sin(t * 0.31) * h * 0.02)
      const px = (x: number, z: number) => cx + ((x - camX) * f) / z
      const py = (y: number, z: number) => horizon - ((y - camY) * f) / z
      const fog = (z: number) => Math.max(0, Math.min(1, 1.15 - z / FAR))

      // Faint horizon haze.
      const haze = ctx.createLinearGradient(0, horizon - h * 0.25, 0, horizon + 4)
      haze.addColorStop(0, 'rgba(60, 40, 140, 0)')
      haze.addColorStop(1, 'rgba(60, 40, 140, 0.35)')
      ctx.fillStyle = haze
      ctx.fillRect(0, horizon - h * 0.25, w, h * 0.25 + 4)

      // Floor grid: lines along z, and cross lines that scroll past.
      ctx.lineWidth = 1
      ctx.strokeStyle = FLOOR
      ctx.beginPath()
      for (let x = -60; x <= 60; x += 5.5) {
        ctx.moveTo(px(x, NEAR + 2), py(0, NEAR + 2))
        ctx.lineTo(px(x, FAR), py(0, FAR))
      }
      ctx.stroke()
      const step = ROW / 2
      for (let gz = Math.ceil((camZ + NEAR) / step) * step; gz < camZ + FAR; gz += step) {
        const z = gz - camZ
        ctx.globalAlpha = fog(z) * 0.9
        ctx.beginPath()
        ctx.moveTo(px(-60, z), py(0, z))
        ctx.lineTo(px(60, z), py(0, z))
        ctx.stroke()
      }
      ctx.globalAlpha = 1

      // Collect visible racks, far to near (painter's order).
      const racks: Rack[] = []
      const firstRow = Math.floor((camZ - 8) / ROW)
      const lastRow = Math.ceil((camZ + FAR) / ROW)
      for (let row = lastRow; row >= firstRow; row--) {
        for (let col = 0; col < COLS.length; col++) {
          const r = rackAt(col, row)
          if (r && r.z0 - camZ > NEAR) racks.push(r)
        }
      }
      racks.sort((a, b) => b.z0 - a.z0)

      const labelPx = Math.max(9, Math.min(13, w / 40))
      for (const r of racks) {
        const zn = r.z0 - camZ
        const zf = r.z1 - camZ
        const a = fog(zn)
        if (a <= 0) continue
        const { edge, glow } = r.color

        // Front face corners.
        const fx0 = px(r.x0, zn)
        const fx1 = px(r.x1, zn)
        const fyb = py(0, zn)
        const fyt = py(r.h, zn)
        if (fx1 < -50 || fx0 > w + 50) continue
        // Back corners on the side facing the camera.
        const sideX = r.x0 > camX ? r.x0 : r.x1 < camX ? r.x1 : undefined
        const topVisible = r.h < camY

        ctx.globalAlpha = a
        // Solid dark body hides whatever is behind.
        ctx.fillStyle = SKY
        ctx.beginPath()
        if (sideX !== undefined) {
          const bx = px(sideX, zf)
          const fx = sideX === r.x0 ? fx0 : fx1
          ctx.moveTo(fx, fyb)
          ctx.lineTo(bx, py(0, zf))
          ctx.lineTo(bx, py(r.h, zf))
          ctx.lineTo(fx, fyt)
          ctx.closePath()
        }
        if (topVisible) {
          ctx.moveTo(fx0, fyt)
          ctx.lineTo(fx1, fyt)
          ctx.lineTo(px(r.x1, zf), py(r.h, zf))
          ctx.lineTo(px(r.x0, zf), py(r.h, zf))
          ctx.closePath()
        }
        ctx.rect(fx0, fyt, fx1 - fx0, fyb - fyt)
        ctx.fill()

        // Unit bands on the front and aisle-side faces; some glow like busy GPUs.
        const bands = Math.round(r.h / r.unit)
        const faceW = fx1 - fx0
        const sfx = sideX === r.x0 ? fx0 : fx1
        const sbx = sideX !== undefined ? px(sideX, zf) : 0
        for (let b = 0; b < bands; b++) {
          const lo = b * r.unit
          const hi = (b + 1) * r.unit
          const y0 = py(lo, zn)
          const y1 = py(hi, zn)
          const pulse = still
            ? hash(b, Math.floor(r.seed * 1e6)) > 0.72
            : Math.sin(t * (1.3 + r.seed * 2) + b * 1.7 + r.seed * 40) > 0.55
          const isFile = r.file !== undefined && b === r.fileBand
          if (pulse || isFile) {
            ctx.fillStyle = glow
            ctx.globalAlpha = a * (isFile ? 0.6 : 0.3)
            ctx.fillRect(fx0 + 1, y1 + 1, faceW - 2, y0 - y1 - 2)
            if (sideX !== undefined) {
              ctx.beginPath()
              ctx.moveTo(sfx, y0 - 1)
              ctx.lineTo(sbx, py(lo, zf) - 0.5)
              ctx.lineTo(sbx, py(hi, zf) + 0.5)
              ctx.lineTo(sfx, y1 + 1)
              ctx.closePath()
              ctx.fill()
            }
          }
          if (b > 0 && y0 - y1 > 2) {
            ctx.strokeStyle = edge
            ctx.globalAlpha = a * 0.35
            ctx.beginPath()
            ctx.moveTo(fx0, y0)
            ctx.lineTo(fx1, y0)
            if (sideX !== undefined) {
              ctx.moveTo(sfx, y0)
              ctx.lineTo(sbx, py(lo, zf))
            }
            ctx.stroke()
          }
          ctx.globalAlpha = a
        }

        // Wireframe edges.
        ctx.strokeStyle = edge
        ctx.lineWidth = zn < 25 ? 1.5 : 1
        ctx.shadowColor = glow
        ctx.shadowBlur = zn < 60 ? 8 : 0
        ctx.beginPath()
        ctx.rect(fx0, fyt, faceW, fyb - fyt)
        if (sideX !== undefined) {
          const bx = px(sideX, zf)
          const fx = sideX === r.x0 ? fx0 : fx1
          ctx.moveTo(fx, fyt)
          ctx.lineTo(bx, py(r.h, zf))
          ctx.lineTo(bx, py(0, zf))
          ctx.lineTo(fx, fyb)
        }
        if (topVisible) {
          ctx.moveTo(fx0, fyt)
          ctx.lineTo(px(r.x0, zf), py(r.h, zf))
          ctx.lineTo(px(r.x1, zf), py(r.h, zf))
          ctx.lineTo(fx1, fyt)
        }
        ctx.stroke()
        ctx.shadowBlur = 0
        ctx.lineWidth = 1

        // Floating tags at the aisle-side corner, once near enough to read.
        if (zn < TAG_RANGE && Math.abs(r.x0 + r.x1) < 50) {
          const la = a * Math.min(1, (TAG_RANGE - zn) / 15)
          const size = Math.min(labelPx * 1.2, Math.max(labelPx * 0.85, (f * 0.6) / zn))
          ctx.font = `${size.toFixed(1)}px "Courier New", Courier, monospace`
          ctx.textBaseline = 'middle'
          // Right of the aisle: the tag hangs left into the aisle, and vice versa.
          const toLeft = sideX === undefined ? r.x0 + r.x1 > 2 * camX : sideX === r.x0
          const anchor = sideX === undefined ? (fx0 + fx1) / 2 : sfx
          const tag = (label: string, y: number, color: string) => {
            const tw = ctx.measureText(label).width
            // Hang into the aisle, but keep the whole tag on screen.
            const x = Math.max(4, Math.min(w - tw - 4, toLeft ? anchor - 6 - tw : anchor + 6))
            ctx.globalAlpha = la * 0.8
            ctx.fillStyle = SKY
            ctx.fillRect(x - 3, y - size * 0.65, tw + 6, size * 1.3)
            ctx.globalAlpha = la
            ctx.strokeStyle = edge
            ctx.beginPath()
            ctx.moveTo(anchor, y)
            ctx.lineTo(toLeft ? x + tw + 3 : x - 3, y)
            ctx.stroke()
            ctx.fillStyle = color
            ctx.fillText(label, x, y)
          }
          ctx.textAlign = 'left'
          tag(r.name, py(r.unit * 0.5, zn), edge)
          if (r.file) {
            let fy = py((r.fileBand + 0.5) * r.unit, zn)
            const ny = py(r.unit * 0.5, zn)
            if (Math.abs(fy - ny) < size * 1.5) fy = ny - size * 1.5
            tag(r.file, fy, '#ffffff')
          }
        }
        ctx.globalAlpha = 1
      }
    }

    const frame = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
      last = now
      t += dt
      camZ += SPEED * dt
      hours += dt * 4096 / 3.6
      draw()
      if (now - hudAt > 250) {
        hudAt = now
        setHud({ sector: sectorOf(camZ), hours: Math.floor(hours) })
      }
      raf = requestAnimationFrame(frame)
    }

    const stop = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }
    const start = () => {
      if (still || raf || document.hidden) return
      last = 0
      raf = requestAnimationFrame(frame)
    }

    const resize = () => {
      const rect = wrap.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.round(rect.width))
      h = Math.max(1, Math.round(rect.height))
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()

    const onVisibility = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', onVisibility)
    start()

    return () => {
      stop()
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <div className='gibson'>
      <div ref={wrapRef} className='gibson-view'>
        <canvas
          ref={canvasRef}
          role='img'
          aria-label='Flying through a city of glowing GPU racks labelled with model checkpoints'
        />
      </div>
      <div className='statusbar gibson-hud'>
        <span>Sector {hud.sector}</span>
        <span>{hud.hours.toLocaleString('en-US')} GPU-hours burned</span>
      </div>
    </div>
  )
}
