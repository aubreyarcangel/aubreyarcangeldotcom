import type { Geom } from '../apps/types.ts'

/** Phones and small windows: windows are full-screen, dialogs centered. */
export const NARROW_QUERY = '(max-width: 599px)'

/** Height of the taskbar; windows keep clear of it. */
export const TASKBAR_H = 28

/** Vertical cascade step for phone windows. */
export const PHONE_STEP = 28
/** Smallest content-sized phone window, so it doesn't look like a strip. */
export const PHONE_MIN_H = 200

/** Pointer travel before a touch on the title bar becomes a drag. */
export const TOUCH_SLOP = 6
/** Least height a phone window keeps above the taskbar when dragged low. */
export const PHONE_KEEP_H = 120

export const DEFAULT_MIN = { width: 240, height: 150 }

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), Math.max(lo, hi))

/** Actual rendered width: windows never exceed the viewport. */
export function fitWidth(width: number, dialog: boolean | undefined) {
  return Math.min(width, window.innerWidth - (dialog ? 16 : 8))
}

/** Where a window opens: absolute rect, whole title bar on screen. */
export function openingRect(
  size: { width: number; height?: number },
  slot: number,
  dialog: boolean | undefined,
  narrow: boolean,
): Geom {
  const vw = window.innerWidth
  const vh = window.innerHeight - TASKBAR_H
  const w = fitWidth(size.width, dialog)
  const h = size.height === undefined ? undefined : Math.min(size.height, vh - 8)
  if (narrow && !dialog) {
    // Phones: full width, cascaded from the top (see Window's phone style).
    return {
      x: 0,
      y: clamp(slot * PHONE_STEP, 0, vh - 2 - PHONE_KEEP_H),
      w: w,
      h: size.height,
    }
  }
  const hEst = h ?? 160
  let x: number
  let y: number
  if (dialog) {
    x = (vw - w) / 2
    y = (vh - hEst) / 2
  } else {
    x = 100 + slot * 26
    y = 50 + slot * 26
  }
  return {
    x: clamp(x, 0, vw - w),
    y: clamp(y, 0, vh - hEst),
    w,
    h,
  }
}

/** Lowest `top` a phone window may have (its title bar stays above the taskbar). */
export const phoneMaxTop = (vh = window.innerHeight) =>
  Math.max(0, vh - TASKBAR_H - 2 - PHONE_KEEP_H)

export const clampPhoneTop = (y: number, vh = window.innerHeight) =>
  Math.min(Math.max(y, 0), phoneMaxTop(vh))

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The area windows may occupy: the viewport above the taskbar. */
export const bounds = () => ({
  w: window.innerWidth,
  h: window.innerHeight - TASKBAR_H,
})

export function moveClamped(r: Rect, x: number, y: number): Rect {
  const b = bounds()
  return { ...r, x: clamp(x, 0, b.w - r.w), y: clamp(y, 0, b.h - r.h) }
}

/**
 * Resize by dragging `edge` (any of n/e/s/w, up to two) by (dx, dy) from the
 * rect `r`, honoring a minimum size and the viewport.
 */
export function resizeClamped(
  r: Rect,
  edge: string,
  dx: number,
  dy: number,
  min: { width: number; height: number },
): Rect {
  const b = bounds()
  let { x, y, w, h } = r
  if (edge.includes('e')) w = clamp(r.w + dx, min.width, b.w - r.x)
  if (edge.includes('w')) {
    const right = r.x + r.w
    x = clamp(r.x + dx, 0, right - min.width)
    w = right - x
  }
  if (edge.includes('s')) h = clamp(r.h + dy, min.height, b.h - r.y)
  if (edge.includes('n')) {
    const bottom = r.y + r.h
    y = clamp(r.y + dy, 0, bottom - min.height)
    h = bottom - y
  }
  return { x, y, w, h }
}

/** Pull a rect back inside the viewport (shrinking if it no longer fits). */
export function fitRect(r: Rect): Rect {
  const b = bounds()
  const w = Math.min(r.w, b.w)
  const h = Math.min(r.h, b.h)
  return {
    w,
    h,
    x: clamp(r.x, 0, b.w - w),
    y: clamp(r.y, 0, b.h - h),
  }
}
