/** Phones and small windows: windows are full-screen, dialogs centered. */
export const NARROW_QUERY = '(max-width: 599px)'

/** Height of the taskbar; windows keep clear of it. */
export const TASKBAR_H = 28
/** Modal is `position: fixed; top: 50px`; offsets below are relative to that. */
export const TOP_OFFSET = 50

export interface Point {
  x: number
  y: number
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), Math.max(lo, hi))

/** Actual rendered width: CSS caps windows to the viewport minus a margin. */
export function renderedWidth(width: number, dialog: boolean | undefined) {
  return Math.min(width, window.innerWidth - (dialog ? 16 : 8))
}

/**
 * Where a window opens, as a translate offset from its CSS origin
 * (left: auto, top: 50px). Always keeps the whole title bar on screen.
 */
export function openingPosition(
  size: { width: number; height?: number },
  slot: number,
  dialog: boolean | undefined,
  narrow: boolean,
): Point {
  if (narrow && !dialog) return { x: 0, y: 0 }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const w = renderedWidth(size.width, dialog)
  const h = Math.min(size.height ?? 160, vh - TASKBAR_H - 8)
  let left: number
  let top: number
  if (dialog) {
    left = (vw - w) / 2
    top = (vh - TASKBAR_H - h) / 2
  } else {
    left = 100 + slot * 26
    top = TOP_OFFSET + slot * 26
  }
  left = clamp(left, 0, vw - w)
  top = clamp(top, 0, vh - TASKBAR_H - h)
  // Windows are flush-left by default, so `left` is the translate x; the top
  // offset is relative to top: 50px.
  return { x: left, y: top - TOP_OFFSET }
}

/**
 * Shift needed so a window's rectangle sits inside the viewport above the
 * taskbar (title bar included). Zero if it already does.
 */
export function clampShift(rect: DOMRect): Point {
  const vw = window.innerWidth
  const vh = window.innerHeight - TASKBAR_H
  let dx = 0
  let dy = 0
  if (rect.right > vw) dx = vw - rect.right
  if (rect.left + dx < 0) dx = -rect.left
  if (rect.bottom > vh) dy = vh - rect.bottom
  if (rect.top + dy < 0) dy = -rect.top
  return { x: dx, y: dy }
}
