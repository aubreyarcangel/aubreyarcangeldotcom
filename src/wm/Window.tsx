import { Modal, ModalEvents, TitleBar, useModal } from '@react95/core'
import {
  createElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { getApp } from '../apps/registry.tsx'
import type { WindowState } from '../apps/types.ts'
import { ControlMenu } from './ControlMenu.tsx'
import { useWindows } from './context.ts'
import {
  DEFAULT_MIN,
  NARROW_QUERY,
  PHONE_MIN_H,
  TASKBAR_H,
  TOUCH_SLOP,
  clampPhoneTop,
  fitRect,
  moveClamped,
  resizeClamped,
} from './placement.ts'
import type { Rect } from './placement.ts'

const EDGES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
const CURSORS: Record<string, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
}
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** 'es' and 'se' name the same corner: put the n/s part first. */
const cursorKey = (edge: string) =>
  (edge.match(/[ns]/)?.[0] ?? '') + (edge.match(/[ew]/)?.[0] ?? '')

type Mode = { kind: 'move' } | { kind: 'size'; edge: string }

const focusWindow = (el: HTMLElement | null) => {
  if (!el || el.contains(document.activeElement)) return
  const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? el
  target.focus({ preventScroll: true })
}

/**
 * Chrome around an app: title bar, Control menu, and our own position / size
 * handling (move, resize, maximize). neodrag is disabled: it keeps a private
 * offset and ignores `position` mid-drag, which can't coexist with
 * maximize/restore without remounting (and losing app state).
 *
 * Geometry is committed to the window store; while dragging or resizing the
 * element's inline style is written directly and committed on release.
 */
export function Window({ win }: { win: WindowState }) {
  const { close, update, setGeom, setMaximized } = useWindows()
  const { subscribe, minimize, focus } = useModal()
  const def = getApp(win.appId)
  const ref = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW_QUERY).matches)
  const [mode, setMode] = useState<Mode | null>(null)
  const [viewportH, setViewportH] = useState(() => window.innerHeight)

  const closeSelf = useCallback(() => close(win.id), [close, win.id])
  const updateSelf = useCallback(
    (patch: Parameters<typeof update>[1]) => update(win.id, patch),
    [update, win.id],
  )

  const pinned = narrow && !def.dialog // phones: CSS pins non-dialogs
  const maximized = win.maximized && !def.dialog && !narrow && !def.fixedSize
  const canMove = !def.ghost && !maximized
  const canSize =
    !def.dialog && !def.ghost && !maximized && !pinned && !def.fixedSize
  const min = def.minSize ?? DEFAULT_MIN

  // Latest values for event handlers that outlive a render.
  const latest = useRef({ win, mode, min, maximized, pinned })
  useLayoutEffect(() => {
    latest.current = { win, mode, min, maximized, pinned }
  })
  const live = useRef<Rect | null>(null)
  const drag = useRef<{
    kind: 'move' | 'size'
    edge: string
    px: number
    py: number
    start: Rect
    started: boolean
  } | null>(null)
  const anchor = useRef<{ px: number; py: number; start: Rect } | null>(null)

  const currentRect = (): Rect => {
    const r = ref.current!.getBoundingClientRect()
    return { x: r.left, y: r.top, w: r.width, h: r.height }
  }
  /** Write geometry straight to the element (no re-render while dragging). */
  const apply = (r: Rect) => {
    const el = ref.current
    if (!el) return
    if (latest.current.pinned) {
      // Phones: only the vertical position moves; height re-caps with it.
      const s = phoneStyle(r.y)
      el.style.top = `${s.top}px`
      el.style.height = typeof s.height === 'number' ? `${s.height}px` : s.height
      el.style.minHeight = s.minHeight === undefined ? '' : `${s.minHeight}px`
      el.style.maxHeight = s.maxHeight === undefined ? '' : `${s.maxHeight}px`
      live.current = { ...r, x: 0, y: s.top }
      return
    }
    el.style.left = `${r.x}px`
    el.style.top = `${r.y}px`
    el.style.width = `${r.w}px`
    if (latest.current.win.geom.h !== undefined) el.style.height = `${r.h}px`
    live.current = r
  }
  /** Phone placement for a given top: full width, content/default height, capped above the taskbar. */
  const phoneStyle = (top: number, vh = window.innerHeight) => {
    const t = clampPhoneTop(top, vh)
    const cap = Math.max(0, vh - TASKBAR_H - 2 - t)
    return def.phoneAutoHeight
      ? {
          left: 0,
          top: t,
          width: '100%',
          height: 'auto' as string | number,
          minHeight: Math.min(PHONE_MIN_H, cap) as number | undefined,
          maxHeight: cap as number | undefined,
        }
      : {
          left: 0,
          top: t,
          width: '100%',
          height: Math.min(def.size.height ?? cap, cap) as string | number,
          minHeight: undefined as number | undefined,
          maxHeight: undefined as number | undefined,
        }
  }
  /** Keep a moved window on screen; phone windows only move vertically. */
  const clampMove = (r: Rect, x: number, y: number): Rect =>
    latest.current.pinned
      ? { ...r, x: 0, y: clampPhoneTop(y) }
      : moveClamped(r, x, y)
  const commit = (r: Rect) =>
    setGeom(win.id, {
      x: r.x,
      y: r.y,
      w: r.w,
      h: win.geom.h === undefined ? undefined : r.h,
    })

  // Move keyboard focus into the window when it opens or is brought to front
  // (e.g. from its taskbar button), so Esc and friends reach it.
  useEffect(() => {
    focusWindow(ref.current)
    let activeId: string | undefined
    return subscribe(ModalEvents.ModalVisibilityChanged, ({ id }) => {
      activeId = id
      // Defer: a minimized window is still display:none until React commits.
      // Re-check afterwards in case another window took focus meanwhile.
      if (id === win.id) {
        setTimeout(() => {
          if (activeId === win.id) focusWindow(ref.current)
        }, 0)
      }
    })
  }, [subscribe, win.id])

  // Track the breakpoint and keep normal windows inside the viewport.
  useEffect(() => {
    if (def.ghost || def.bare) return
    const mq = matchMedia(NARROW_QUERY)
    const onResize = () => {
      setNarrow(mq.matches)
      setViewportH(window.innerHeight)
      const { win: w, maximized: max } = latest.current
      if (mq.matches && !def.dialog) {
        // Phone window: re-clamp the dragged position to the new viewport.
        const y = clampPhoneTop(w.geom.y)
        if (Math.abs(y - w.geom.y) > 0.5) setGeom(win.id, { ...w.geom, y })
        return
      }
      if (max || !ref.current) return
      const cur = currentRect()
      const fit = fitRect(cur)
      if (
        Math.abs(fit.x - cur.x) > 0.5 ||
        Math.abs(fit.y - cur.y) > 0.5 ||
        Math.abs(fit.w - cur.w) > 0.5 ||
        Math.abs(fit.h - cur.h) > 0.5
      ) {
        apply(fit)
        setGeom(win.id, {
          x: fit.x,
          y: fit.y,
          w: fit.w,
          h: w.geom.h === undefined ? undefined : fit.h,
        })
      }
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
    // apply/currentRect only touch refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [def.ghost, def.bare, def.dialog, setGeom, win.id])

  // --- Pointer: title-bar drag and edge resize ---
  const startDrag = (
    kind: 'move' | 'size',
    edge: string,
    e: PointerEvent<HTMLDivElement>,
  ) => {
    drag.current = {
      kind,
      edge,
      px: e.clientX,
      py: e.clientY,
      start: currentRect(),
      // Touch must travel a few px first, so taps on the title bar stay taps.
      started: e.pointerType !== 'touch',
    }
    live.current = drag.current.start
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Not an active pointer (e.g. synthetic events); dragging still works.
    }
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || def.ghost || latest.current.mode) return
    const t = e.target as HTMLElement
    const zone = t.closest<HTMLElement>('[data-rz]')
    if (zone && canSize) {
      e.preventDefault()
      startDrag('size', zone.dataset.rz!, e)
    } else if (canMove && t.closest('.draggable') && !t.closest('button')) {
      startDrag('move', '', e)
    }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.px
    const dy = e.clientY - d.py
    if (!d.started) {
      if (Math.hypot(dx, dy) < TOUCH_SLOP) return
      d.started = true
    }
    apply(
      d.kind === 'move'
        ? clampMove(d.start, d.start.x + dx, d.start.y + dy)
        : resizeClamped(d.start, d.edge, dx, dy, min),
    )
  }
  const endDrag = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (d.started && live.current) commit(live.current)
  }
  const onDoubleClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement
    if (
      def.dialog ||
      def.ghost ||
      def.fixedSize ||
      narrow ||
      !t.closest('.draggable') ||
      t.closest('button')
    )
      return
    setMaximized(win.id, !win.maximized)
  }

  // --- Control-menu Move / Size modes ---
  const enterMode = (m: Mode) => {
    live.current = currentRect()
    anchor.current = null
    setMode(m)
  }
  const cancelMode = useCallback(() => {
    const g = latest.current.win.geom
    const el = ref.current
    if (el) {
      el.style.left = `${g.x}px`
      el.style.top = `${g.y}px`
      el.style.width = `${g.w}px`
      if (g.h !== undefined) el.style.height = `${g.h}px`
    }
    live.current = null
    setMode(null)
  }, [])
  const finishMode = () => {
    if (live.current) commit(live.current)
    live.current = null
    setMode(null)
  }
  const modeKind = mode?.kind
  useEffect(() => {
    if (!modeKind) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return cancelMode()
      if (e.key === 'Enter') {
        const r = live.current
        if (r) {
          const { win: w } = latest.current
          setGeom(w.id, {
            x: r.x,
            y: r.y,
            w: r.w,
            h: w.geom.h === undefined ? undefined : r.h,
          })
        }
        live.current = null
        setMode(null)
        return
      }
      const dir = ARROWS[e.key]
      if (!dir || !live.current) return
      const step = e.ctrlKey ? 1 : 10
      const cur = live.current
      anchor.current = null
      const m = latest.current.mode
      if (m?.kind === 'move') {
        apply(clampMove(cur, cur.x + dir[0] * step, cur.y + dir[1] * step))
      } else if (m?.kind === 'size') {
        const key =
          dir[0] !== 0 ? (dir[0] > 0 ? 'e' : 'w') : dir[1] > 0 ? 's' : 'n'
        const horizontal = dir[0] !== 0
        let edge = m.edge
        // First arrow picks the edge; the other axis extends it to a corner.
        if (!edge || !(horizontal ? /[ew]/ : /[ns]/).test(edge)) edge += key
        setMode({ kind: 'size', edge })
        apply(
          resizeClamped(
            cur,
            edge,
            dir[0] * step,
            dir[1] * step,
            latest.current.min,
          ),
        )
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
    // apply only touches refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKind, cancelMode, setGeom])

  const onOverlayMove = (e: PointerEvent) => {
    const m = latest.current.mode
    if (!m) return
    if (!anchor.current) {
      anchor.current = {
        px: e.clientX,
        py: e.clientY,
        start: live.current ?? currentRect(),
      }
      return
    }
    const a = anchor.current
    const dx = e.clientX - a.px
    const dy = e.clientY - a.py
    if (m.kind === 'move') apply(clampMove(a.start, a.start.x + dx, a.start.y + dy))
    else if (m.edge) apply(resizeClamped(a.start, m.edge, dx, dy, latest.current.min))
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      closeSelf()
    } else if (
      e.key === 'Enter' &&
      def.dialog &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      closeSelf()
    }
  }

  const Icon = def.icon
  const App = def.component
  const app = (
    <App
      id={win.id}
      props={win.props}
      close={closeSelf}
      update={updateSelf}
    />
  )
  if (def.bare) return app

  const toggleMax = () => setMaximized(win.id, !win.maximized)
  const doMinimize = () => {
    minimize(win.id)
    focus('no-id')
  }
  const g = win.geom
  // Phones: full width from x = 0, as tall as the app needs (capped above the
  // taskbar), vertically wherever the user left it (store geometry). Plain
  // inline geometry, so nothing depends on !important surviving minification.
  const style = pinned
    ? phoneStyle(g.y, viewportH)
    : { left: g.x, top: g.y, width: g.w, height: g.h }

  return (
    <Modal
      id={win.id}
      ref={ref}
      className={`win${def.dialog ? ' win--dialog' : ''}${def.ghost ? ' win--ghost' : ''}${maximized ? ' win--max' : ''}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onDoubleClick}
      // A module-level icon component chosen per window (e.g. per file).
      icon={createElement(def.windowIcon?.(win.props) ?? Icon, {
        variant: '32x32_4',
      })}
      title={def.title(win.props)}
      hasWindowButton={def.taskbar !== false}
      dragOptions={{ disabled: true, defaultPosition: { x: 0, y: 0 } }}
      menu={def.menu?.({ close: closeSelf })}
      style={style}
      titleBarOptions={
        def.dialog
          ? [<TitleBar.Close key='close' onClick={closeSelf} />]
          : pinned || def.fixedSize
            ? [
                <Modal.Minimize key='min' />,
                <TitleBar.Close key='close' onClick={closeSelf} />,
              ]
            : [
                <Modal.Minimize key='min' />,
                maximized ? (
                  <TitleBar.Restore key='max' onClick={toggleMax} />
                ) : (
                  <TitleBar.Maximize key='max' onClick={toggleMax} />
                ),
                <TitleBar.Close key='close' onClick={closeSelf} />,
              ]
      }
    >
      {!def.ghost && (
        <ControlMenu
          dialog={!!def.dialog}
          enabled={{
            restore: maximized,
            move: canMove,
            size: canSize,
            minimize: !def.dialog,
            maximize: !def.dialog && !maximized && !narrow && !def.fixedSize,
          }}
          onRestore={toggleMax}
          onMove={() => enterMode({ kind: 'move' })}
          onSize={() => enterMode({ kind: 'size', edge: '' })}
          onMinimize={doMinimize}
          onMaximize={toggleMax}
          onClose={closeSelf}
        />
      )}
      {canSize &&
        EDGES.map((edge) => (
          <div key={edge} data-rz={edge} className={`rz rz-${edge}`} />
        ))}
      <div className='win-body'>{app}</div>
      {mode &&
        createPortal(
          <div
            className='win-mode'
            style={{
              cursor:
                mode.kind === 'size' && mode.edge
                  ? (CURSORS[cursorKey(mode.edge)] ?? 'move')
                  : 'move',
            }}
            onPointerMove={onOverlayMove}
            onPointerDown={(e) => {
              e.preventDefault()
              finishMode()
            }}
          />,
          document.body,
        )}
    </Modal>
  )
}
