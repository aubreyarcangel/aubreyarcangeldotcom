import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  KeyboardEvent,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react'
import { NARROW_QUERY } from '../wm/placement.ts'
import type { AppComponentProps } from './types.ts'
import './Paint.css'

/** Logical bitmap size. The element keeps it however the canvas is scaled. */
const W = 480
const H = 320
const HISTORY = 20
const WHITE = '#ffffff'

type Tool =
  | 'pencil'
  | 'brush'
  | 'eraser'
  | 'fill'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'picker'

type SizeKind = 'brush' | 'eraser' | 'line'

const SIZES: Record<SizeKind, number[]> = {
  brush: [3, 5, 8],
  eraser: [6, 10, 16],
  line: [1, 2, 4],
}

const SIZE_OF: Partial<Record<Tool, SizeKind>> = {
  brush: 'brush',
  eraser: 'eraser',
  line: 'line',
  rect: 'line',
  ellipse: 'line',
}

// Small original glyphs on a 16px grid; outlines follow the text color.
const ICONS: Record<Tool, ReactNode> = {
  pencil: (
    <>
      <path d='M11 2l3 3-8 8-4 1 1-4z' fill='#f0d000' stroke='currentColor' />
      <path d='M3 10l3 3' stroke='currentColor' />
      <path d='M2.5 13.5l1 0 0-1z' fill='currentColor' stroke='currentColor' />
    </>
  ),
  brush: (
    <>
      <path d='M14 1l1 1-6 7-2-2z' fill='#a0602a' stroke='currentColor' />
      <path d='M7 7l2 2c-1 3-3 5-7 5 1-2 1-6 5-7z' fill='#3050e0' stroke='currentColor' />
    </>
  ),
  eraser: (
    <>
      <path d='M2 11l6-6 6 6-3 3H5z' fill='#ffffff' stroke='currentColor' />
      <path d='M5 8l6 6' stroke='currentColor' />
      <path d='M5.5 8.5l5.5 5.5H5l-3-3z' fill='#e070a0' />
    </>
  ),
  fill: (
    <>
      <path d='M7 2l6 6-5 5-6-6z' fill='#ffffff' stroke='currentColor' />
      <path d='M2.5 7.5h10' stroke='currentColor' />
      <path d='M13 8c1 2 2 3 2 4.5a1.2 1.2 0 0 1-2.4 0c0-1.5 .4-2.5 .4-4.5z' fill='#3050e0' stroke='currentColor' strokeWidth='.8' />
    </>
  ),
  line: <path d='M2 13L14 3' stroke='currentColor' strokeWidth='1.5' />,
  rect: <rect x='2.5' y='4.5' width='11' height='8' fill='none' stroke='currentColor' />,
  ellipse: <ellipse cx='8' cy='8.5' rx='6' ry='4.5' fill='none' stroke='currentColor' />,
  picker: (
    <>
      <path d='M12 1.5l2.5 2.5-2 2-2.5-2.5z' fill='currentColor' />
      <path d='M10.5 4.5l1 1-6.5 6.5-2 .5.5-2z' fill='#ffffff' stroke='currentColor' />
      <path d='M2 14l1.5-1.5' stroke='currentColor' />
    </>
  ),
}

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'pencil', label: 'Pencil', hint: 'Draws a free-form line one pixel wide.' },
  { id: 'brush', label: 'Brush', hint: 'Draws using a brush of the selected size.' },
  {
    id: 'eraser',
    label: 'Eraser',
    hint: 'Erases a portion of the picture with the background color.',
  },
  {
    id: 'fill',
    label: 'Fill With Color',
    hint: 'Fills an enclosed area with the current drawing color.',
  },
  {
    id: 'line',
    label: 'Line',
    hint: 'Draws a straight line with the selected line width.',
  },
  {
    id: 'rect',
    label: 'Rectangle',
    hint: 'Draws a rectangle. Hold Shift to draw a square.',
  },
  {
    id: 'ellipse',
    label: 'Ellipse',
    hint: 'Draws an ellipse. Hold Shift to draw a circle.',
  },
  {
    id: 'picker',
    label: 'Pick Color',
    hint: 'Picks up a color from the picture for drawing.',
  },
]

// The classic 28-color box: top row darks, bottom row lights.
const TOP = [
  '#000000', '#808080', '#800000', '#808000', '#008000', '#008080', '#000080',
  '#800080', '#808040', '#004040', '#0080ff', '#004080', '#8000ff', '#804000',
]
const BOTTOM = [
  '#ffffff', '#c0c0c0', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff',
  '#ff00ff', '#ffff80', '#00ff80', '#80ffff', '#8080ff', '#ff0080', '#ff8040',
]

// ---- pixel drawing: integer rectangles only, so there is no antialiasing ----

type Ctx = CanvasRenderingContext2D

const spanCache = new Map<number, [number, number][]>()
/** Horizontal spans [left, width] of a round dab of `size` px, one per row. */
function dabSpans(size: number): [number, number][] {
  let spans = spanCache.get(size)
  if (spans) return spans
  spans = []
  const r = size / 2
  for (let j = 0; j < size; j++) {
    const dy = j + 0.5 - r
    const half = size <= 2 ? r : Math.sqrt(Math.max(0, r * r - dy * dy))
    const left = Math.round(r - half)
    spans.push([left, Math.max(1, Math.round(r + half) - left)])
  }
  spanCache.set(size, spans)
  return spans
}

function dab(ctx: Ctx, x: number, y: number, size: number, square: boolean) {
  const o = Math.floor(size / 2)
  if (size <= 1) ctx.fillRect(x, y, 1, 1)
  else if (square) ctx.fillRect(x - o, y - o, size, size)
  else {
    dabSpans(size).forEach(([l, w], j) => ctx.fillRect(x - o + l, y - o + j, w, 1))
  }
}

/** Bresenham line, stamping a dab at every pixel. */
function line(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size: number,
  square = false,
) {
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    dab(ctx, x0, y0, size, square)
    if (x0 === x1 && y0 === y1) return
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x0 += sx
    }
    if (e2 <= dx) {
      err += dx
      y0 += sy
    }
  }
}

function rect(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, size: number) {
  const l = Math.min(x0, x1)
  const t = Math.min(y0, y1)
  const w = Math.abs(x1 - x0) + 1
  const h = Math.abs(y1 - y0) + 1
  const s = Math.min(size, w, h)
  ctx.fillRect(l, t, w, s)
  ctx.fillRect(l, t + h - s, w, s)
  ctx.fillRect(l, t, s, h)
  ctx.fillRect(l + w - s, t, s, h)
}

function ellipse(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, size: number) {
  const inset = (size - 1) / 2
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const rx = Math.max(0, Math.abs(x1 - x0) / 2 - inset)
  const ry = Math.max(0, Math.abs(y1 - y0) / 2 - inset)
  const n = Math.max(16, Math.ceil((rx + ry) * 4))
  let px = Math.round(cx + rx)
  let py = Math.round(cy)
  for (let i = 1; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    const x = Math.round(cx + rx * Math.cos(a))
    const y = Math.round(cy + ry * Math.sin(a))
    line(ctx, px, py, x, y, size)
    px = x
    py = y
  }
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const hexOf = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`

/** Scanline flood fill of the exact color under (x, y). False if nothing changed. */
function floodFill(ctx: Ctx, x: number, y: number, hex: string): boolean {
  const img = ctx.getImageData(0, 0, W, H)
  const d = new Uint32Array(img.data.buffer)
  const [r, g, b] = rgbOf(hex)
  const probe = new Uint8ClampedArray([r, g, b, 255])
  const fill = new Uint32Array(probe.buffer)[0]
  const target = d[y * W + x]
  if (target === fill) return false
  const stack = [x, y]
  while (stack.length) {
    const sy = stack.pop()!
    let sx = stack.pop()!
    while (sx > 0 && d[sy * W + sx - 1] === target) sx--
    let up = false
    let down = false
    for (; sx < W && d[sy * W + sx] === target; sx++) {
      d[sy * W + sx] = fill
      if (sy > 0) {
        const m = d[(sy - 1) * W + sx] === target
        if (m && !up) stack.push(sx, sy - 1)
        up = m
      }
      if (sy < H - 1) {
        const m = d[(sy + 1) * W + sx] === target
        if (m && !down) stack.push(sx, sy + 1)
        down = m
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  return true
}

// ---- the app ----

interface Stroke {
  pointerId: number
  tool: Tool
  color: string
  size: number
  start: { x: number; y: number }
  last: { x: number; y: number }
  /** The picture before this stroke (also the undo entry). */
  before: ImageData
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW_QUERY).matches)
  useEffect(() => {
    const mq = matchMedia(NARROW_QUERY)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return narrow
}

type MenuId = 'file' | 'edit'

function MenuItem({
  label,
  keys,
  disabled,
  run,
  done,
}: {
  label: string
  keys?: string
  disabled?: boolean
  run: () => void
  done: () => void
}) {
  return (
    <li role='none'>
      <button
        type='button'
        role='menuitem'
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (disabled) return
          done()
          run()
        }}
      >
        <span>{label}</span>
        {keys && <span className='paint-keys'>{keys}</span>}
      </button>
    </li>
  )
}

export function Paint({ close }: AppComponentProps<object>) {
  const narrow = useNarrow()
  const [tool, setTool] = useState<Tool>('pencil')
  const [lastTool, setLastTool] = useState<Tool>('pencil')
  const [fg, setFg] = useState('#000000')
  const [bg, setBg] = useState(WHITE)
  const [sizes, setSizes] = useState<Record<SizeKind, number>>({
    brush: SIZES.brush[1],
    eraser: SIZES.eraser[1],
    line: SIZES.line[0],
  })
  const [menu, setMenu] = useState<MenuId | null>(null)
  const [undoCount, setUndoCount] = useState(0)
  const [hover, setHover] = useState<Tool | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ctxRef = useRef<Ctx | null>(null)
  const posRef = useRef<HTMLSpanElement>(null)
  const history = useRef<ImageData[]>([])
  const stroke = useRef<Stroke | null>(null)

  const getCtx = useCallback((): Ctx | null => {
    if (!ctxRef.current) {
      ctxRef.current =
        canvasRef.current?.getContext('2d', { willReadFrequently: true }) ?? null
      if (ctxRef.current) ctxRef.current.imageSmoothingEnabled = false
    }
    return ctxRef.current
  }, [])

  // A fresh white sheet once. The element keeps its pixels across resizes.
  useEffect(() => {
    const ctx = getCtx()
    if (!ctx || history.current.length) return
    ctx.fillStyle = WHITE
    ctx.fillRect(0, 0, W, H)
  }, [getCtx])

  const pushHistory = (img: ImageData) => {
    history.current.push(img)
    if (history.current.length > HISTORY) history.current.shift()
    setUndoCount(history.current.length)
  }
  const popHistory = () => {
    const img = history.current.pop()
    setUndoCount(history.current.length)
    return img
  }

  const cancelStroke = () => {
    const s = stroke.current
    if (!s) return
    stroke.current = null
    getCtx()?.putImageData(s.before, 0, 0)
    popHistory()
  }

  const undo = () => {
    if (stroke.current) return
    const img = popHistory()
    if (img) getCtx()?.putImageData(img, 0, 0)
  }

  const newPicture = () => {
    const ctx = getCtx()
    if (!ctx || stroke.current) return
    pushHistory(ctx.getImageData(0, 0, W, H))
    ctx.fillStyle = WHITE
    ctx.fillRect(0, 0, W, H)
  }

  const save = () => {
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'untitled.png'
      document.body.append(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }, 'image/png')
  }

  const pickTool = (t: Tool) => {
    if (t === 'picker' && tool !== 'picker') setLastTool(tool)
    setTool(t)
  }

  // ---- pointer input: mouse, pen and touch share one path ----

  /** Canvas pixel under a pointer, whatever the CSS scale. */
  const toPixel = (e: { clientX: number; clientY: number }) => {
    const c = canvasRef.current!
    const r = c.getBoundingClientRect()
    return {
      x: Math.floor(((e.clientX - r.left) * W) / r.width),
      y: Math.floor(((e.clientY - r.top) * H) / r.height),
    }
  }

  const showPos = (p: { x: number; y: number } | null) => {
    const el = posRef.current
    if (!el) return
    el.textContent =
      p && p.x >= 0 && p.y >= 0 && p.x < W && p.y < H ? `${p.x},${p.y}` : ''
  }

  const drawShape = (
    ctx: Ctx,
    s: Stroke,
    p: { x: number; y: number },
    shift: boolean,
  ) => {
    ctx.putImageData(s.before, 0, 0)
    ctx.fillStyle = s.color
    let { x, y } = p
    if (shift && s.tool !== 'line') {
      // Square / circle: the shorter side follows the longer one.
      const side = Math.max(Math.abs(x - s.start.x), Math.abs(y - s.start.y))
      x = s.start.x + side * Math.sign(x - s.start.x || 1)
      y = s.start.y + side * Math.sign(y - s.start.y || 1)
    }
    if (s.tool === 'line') line(ctx, s.start.x, s.start.y, x, y, s.size)
    else if (s.tool === 'rect') rect(ctx, s.start.x, s.start.y, x, y, s.size)
    else ellipse(ctx, s.start.x, s.start.y, x, y, s.size)
  }

  const extend = (ctx: Ctx, s: Stroke, p: { x: number; y: number }, shift: boolean) => {
    if (s.tool === 'line' || s.tool === 'rect' || s.tool === 'ellipse') {
      drawShape(ctx, s, p, shift)
    } else {
      ctx.fillStyle = s.color
      line(ctx, s.last.x, s.last.y, p.x, p.y, s.size, s.tool === 'eraser')
    }
    s.last = p
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current || (e.button !== 0 && e.button !== 2)) return
    const ctx = getCtx()
    if (!ctx) return
    e.preventDefault()
    setMenu(null)
    if (!rootRef.current?.contains(document.activeElement)) {
      rootRef.current?.focus({ preventScroll: true })
    }
    const p = toPixel(e)
    const inside = p.x >= 0 && p.y >= 0 && p.x < W && p.y < H
    const secondary = e.button === 2
    const color = secondary ? bg : fg

    if (tool === 'picker') {
      if (!inside) return
      const [r, g, b] = ctx.getImageData(p.x, p.y, 1, 1).data
      if (secondary) setBg(hexOf(r, g, b))
      else setFg(hexOf(r, g, b))
      setTool(lastTool)
      return
    }
    if (tool === 'fill') {
      if (!inside) return
      const before = ctx.getImageData(0, 0, W, H)
      if (floodFill(ctx, p.x, p.y, color)) pushHistory(before)
      return
    }

    const kind = SIZE_OF[tool]
    const s: Stroke = {
      pointerId: e.pointerId,
      tool,
      color: tool === 'eraser' ? bg : color,
      size: kind ? sizes[kind] : 1,
      start: p,
      last: p,
      before: ctx.getImageData(0, 0, W, H),
    }
    pushHistory(s.before)
    stroke.current = s
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic or already-released pointer: drawing still works without capture.
    }
    extend(ctx, s, p, e.shiftKey)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const p = toPixel(e)
    showPos(p)
    const s = stroke.current
    const ctx = getCtx()
    if (!s || !ctx || e.pointerId !== s.pointerId) return
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    if (s.tool === 'pencil' || s.tool === 'brush' || s.tool === 'eraser') {
      for (const ev of events.length ? events : [e]) extend(ctx, s, toPixel(ev), e.shiftKey)
    } else {
      extend(ctx, s, p, e.shiftKey)
    }
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const s = stroke.current
    if (!s || e.pointerId !== s.pointerId) return
    const ctx = getCtx()
    if (ctx) extend(ctx, s, toPixel(e), e.shiftKey)
    stroke.current = null
  }

  const onPointerCancel = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.pointerId === e.pointerId) cancelStroke()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undo()
    } else if (mod && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault()
      save()
    } else if (e.key === 'Escape') {
      // Escape backs out of a menu or a shape in progress; it never closes the
      // window, which would throw the picture away.
      e.preventDefault()
      if (menu) setMenu(null)
      else cancelStroke()
    }
  }

  // Close an open menu on a click anywhere else.
  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => {
      const bar = rootRef.current?.querySelector('.paint-menubar')
      if (!bar?.contains(e.target as Node)) setMenu(null)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [menu])

  const swallow = (e: MouseEvent) => e.preventDefault()
  /** After a menu command, keep keyboard focus in Paint (for Ctrl+Z and friends). */
  const closeMenu = () => {
    setMenu(null)
    rootRef.current?.focus({ preventScroll: true })
  }

  const sizeKind = SIZE_OF[tool]
  const hintTool = TOOLS.find((t) => t.id === (hover ?? tool))!
  const palette = narrow
    ? [TOP.slice(0, 7), BOTTOM.slice(0, 7), TOP.slice(7), BOTTOM.slice(7)]
    : [TOP, BOTTOM]

  const menuButton = (id: MenuId, label: ReactNode, items: ReactNode) => (
    <div className='paint-menu'>
      <button
        type='button'
        className='paint-menu-btn'
        aria-haspopup='menu'
        aria-expanded={menu === id}
        onClick={() => setMenu((m) => (m === id ? null : id))}
        onPointerEnter={(e) => {
          if (menu && menu !== id && e.pointerType === 'mouse') setMenu(id)
        }}
      >
        {label}
      </button>
      {menu === id && (
        <ul className='paint-menu-list' role='menu'>
          {items}
        </ul>
      )}
    </div>
  )

  return (
    <div
      className='paint'
      ref={rootRef}
      data-autofocus
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className='paint-menubar' role='menubar'>
        {menuButton(
          'file',
          <>
            <u>F</u>ile
          </>,
          <>
            <MenuItem label='New' run={newPicture} done={closeMenu} />
            <MenuItem label='Save' keys='Ctrl+S' run={save} done={closeMenu} />
            <li role='separator' className='paint-sep' />
            <MenuItem label='Exit' run={close} done={closeMenu} />
          </>,
        )}
        {menuButton(
          'edit',
          <>
            <u>E</u>dit
          </>,
          <MenuItem
            label='Undo'
            keys='Ctrl+Z'
            disabled={undoCount === 0}
            run={undo}
            done={closeMenu}
          />,
        )}
      </div>

      <div className='paint-main'>
        <div className='paint-toolbox'>
          <div className='paint-tools' role='toolbar' aria-label='Tools'>
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type='button'
                className='paint-tool'
                aria-label={t.label}
                aria-pressed={tool === t.id}
                title={t.label}
                onClick={() => pickTool(t.id)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(t.id)}
                onPointerLeave={() => setHover(null)}
              >
                <svg viewBox='0 0 16 16' width={16} height={16} aria-hidden='true'>
                  {ICONS[t.id]}
                </svg>
              </button>
            ))}
          </div>
          <div className='paint-options' role='group' aria-label='Size'>
            {sizeKind &&
              SIZES[sizeKind].map((n) => (
                <button
                  key={n}
                  type='button'
                  className='paint-size'
                  aria-label={`${n} pixels`}
                  aria-pressed={sizes[sizeKind] === n}
                  onClick={() => setSizes((s) => ({ ...s, [sizeKind]: n }))}
                >
                  <i
                    className={sizeKind === 'line' ? 'paint-size-bar' : 'paint-size-dot'}
                    style={
                      sizeKind === 'line'
                        ? { height: n }
                        : { width: Math.min(n, 12), height: Math.min(n, 12) }
                    }
                  />
                </button>
              ))}
          </div>
        </div>

        <div className='paint-work'>
          <canvas
            ref={canvasRef}
            className='paint-canvas'
            width={W}
            height={H}
            aria-label='Picture'
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerLeave={() => showPos(null)}
            onContextMenu={swallow}
          />
        </div>
      </div>

      <div className='paint-colors'>
        <button
          type='button'
          className='paint-current'
          aria-label={`Foreground ${fg}, background ${bg}. Swap colors`}
          title='Swap colors'
          onClick={() => {
            setFg(bg)
            setBg(fg)
          }}
        >
          <i className='paint-current-bg' style={{ background: bg }} />
          <i className='paint-current-fg' style={{ background: fg }} />
        </button>
        <div className='paint-palette'>
          {palette.map((row, i) => (
            <div className='paint-row' key={i}>
              {row.map((c) => (
                <button
                  key={c}
                  type='button'
                  className='paint-swatch'
                  style={{ background: c }}
                  aria-label={c}
                  title={c}
                  onClick={() => setFg(c)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setBg(c)
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className='statusbar paint-status'>
        <span className='paint-hint'>{hintTool.hint}</span>
        <span className='paint-pos' ref={posRef} />
      </div>
    </div>
  )
}
