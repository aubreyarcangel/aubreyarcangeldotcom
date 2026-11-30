/**
 * Slop 3D full-screen text screens: title, context-exceeded dialog and the
 * pause panel. Pure functions that paint into a 320x200 `Surface`.
 */
import { F5, SCREEN_H, SCREEN_W, blit, fillRect, measure, pack, raised, sunken, surface, text, textCentered } from './art.ts'
import type { Surface } from './art.ts'
import { MSG } from './common.ts'
import { getSprites } from './sprites.ts'

export const TITLE = 'SLOP 3D'
export const SUBTITLE = 'TIDY THE DATA CENTER. SHIP.'
export const START_KEY = 'PRESS ANY KEY TO START'
export const START_TOUCH = 'TAP TO START'
export const FOOTER = `${MSG.soundOff} - PRESS M`
export const FOOTER_ON = `${MSG.soundOn} - PRESS M`
/** Phones have a SOUND button instead of an M key. */
export const FOOTER_TOUCH = MSG.soundOff
export const FOOTER_TOUCH_ON = MSG.soundOn

/** [key, action]; shown in two columns, and as one line they fit in 28 characters. */
export const CONTROLS_DESKTOP: readonly (readonly [string, string])[] = [
  ['ARROWS / WASD', 'MOVE'],
  ['SHIFT', 'RUN'],
  ['SPACE OR E', 'USE / OPEN'],
  ['F OR CLICK', 'USE TOOL'],
  ['1 2 3 4', 'PICK TOOL'],
  ['M', 'SOUND ON/OFF'],
]
export const CONTROLS_TOUCH: readonly (readonly [string, string])[] = [
  ['LEFT PAD', 'MOVE + LOOK'],
  ['CHECK', 'USE TOOL'],
  ['USE', 'OPEN / DEPLOY'],
]

export const EXCEEDED_TITLE_BAR = 'SLOP 3D'
export const EXCEEDED_HEADLINE = 'CONTEXT WINDOW EXCEEDED.'
export const EXCEEDED_BODY = ['THE FLOOR HAS BEEN RESET.', 'YOUR PARTNER REMEMBERS', 'NONE OF IT.']
export const EXCEEDED_RETRY_KEY = 'PRESS ANY KEY TO RETRY'
export const EXCEEDED_RETRY_TOUCH = 'TAP TO RETRY'
export const PAUSED = 'PAUSED'

/** Every string these screens can draw, for tests. */
export const ALL_SCREEN_STRINGS: readonly string[] = [
  TITLE,
  SUBTITLE,
  START_KEY,
  START_TOUCH,
  FOOTER,
  FOOTER_ON,
  FOOTER_TOUCH,
  FOOTER_TOUCH_ON,
  ...CONTROLS_DESKTOP.map(([k, a]) => `${k} ${a}`),
  ...CONTROLS_TOUCH.map(([k, a]) => `${k} ${a}`),
  EXCEEDED_TITLE_BAR,
  EXCEEDED_HEADLINE,
  ...EXCEEDED_BODY,
  EXCEEDED_RETRY_KEY,
  EXCEEDED_RETRY_TOUCH,
  PAUSED,
]

const TEAL_DK = '#005c5c'
const TEAL_DKR = '#003c44'
const WHITE = '#ffffff'
const INK = '#101018'
const NAVY = '#000080'
const NAVY_LT = '#1084d0'
const YELLOW = '#ffe060'

export interface ScreenOpts {
  touch: boolean
  blink: boolean
  /** Title only: sound is on (the footer says so). Default false. */
  soundOn?: boolean
}

/** Teal desktop with a faint perspective grid, as if seen down a corridor. */
function backdrop(dst: Surface): void {
  fillRect(dst, 0, 0, SCREEN_W, SCREEN_H, pack(TEAL_DKR))
  // soft vertical bands, darker toward the edges
  for (let y = 0; y < SCREEN_H; y += 2) {
    const t = Math.abs(y - SCREEN_H / 2) / (SCREEN_H / 2)
    fillRect(dst, 0, y, SCREEN_W, 1, pack(t > 0.66 ? TEAL_DKR : t > 0.33 ? TEAL_DK : '#006868'))
  }
  // grid
  const grid = pack('#0a7878')
  for (let y = 12; y < SCREEN_H; y += 24) fillRect(dst, 0, y, SCREEN_W, 1, grid)
  for (let x = 0; x < SCREEN_W; x += 32) fillRect(dst, x, 0, 1, SCREEN_H, grid)
}

/** Large pixel logo: a stacked, extruded SLOP 3D with a bevel highlight. */
function logo(dst: Surface, cy: number): void {
  const sc = 4
  const w = measure(TITLE, F5, sc)
  const x = Math.round((SCREEN_W - w) / 2)
  const y = cy
  // extrusion
  for (let d = 6; d >= 1; d--) text(dst, TITLE, x + d, y + d, d > 3 ? '#001a22' : '#003c4c', { scale: sc })
  text(dst, TITLE, x, y + 2, INK, { scale: sc })
  text(dst, TITLE, x + 1, y + 1, INK, { scale: sc })
  text(dst, TITLE, x - 1, y - 1, INK, { scale: sc })
  text(dst, TITLE, x + 1, y - 1, INK, { scale: sc })
  text(dst, TITLE, x - 1, y + 1, INK, { scale: sc })
  text(dst, TITLE, x, y, '#e8f8f0', { scale: sc })
  // two-tone: the lower half of the letters tinted toward the Win95 teal
  const f = F5
  const bandTop = y + 3 * sc + 2
  const base = pack('#e8f8f0')
  const tint = pack('#58d8c8')
  for (let j = bandTop; j < y + f.h * sc; j++)
    for (let i = x; i < x + w; i++) if (dst.px[j * dst.w + i] === base) dst.px[j * dst.w + i] = tint
  // highlight line on the top of each glyph row
  const top = pack(WHITE)
  for (let j = y; j < y + 2; j++) for (let i = x; i < x + w; i++) if (dst.px[j * dst.w + i] === base) dst.px[j * dst.w + i] = top
  // accent rules either side
  const ry = y + 14
  fillRect(dst, 14, ry, x - 28, 2, pack('#58d8c8'))
  fillRect(dst, 14, ry + 3, x - 28, 1, pack('#003c4c'))
  fillRect(dst, x + w + 14, ry, SCREEN_W - 14 - (x + w + 14), 2, pack('#58d8c8'))
  fillRect(dst, x + w + 14, ry + 3, SCREEN_W - 14 - (x + w + 14), 1, pack('#003c4c'))
}

/** The title picture, drawn from scratch. `drawTitle` is the cached form. */
export function paintTitle(dst: Surface, o: ScreenOpts): void {
  backdrop(dst)
  logo(dst, 12)
  textCentered(dst, SUBTITLE, 161, 53, '#00262c')
  textCentered(dst, SUBTITLE, 160, 52, YELLOW)

  const rows = o.touch ? CONTROLS_TOUCH : CONTROLS_DESKTOP
  const lineH = 10
  const panelH = rows.length * lineH + 14
  const panelW = 212
  const px = Math.round((SCREEN_W - panelW) / 2)
  const py = 70
  raised(dst, px, py, panelW, panelH)
  sunken(dst, px + 5, py + 5, panelW - 10, panelH - 10, '#0c2630')
  const colX = px + 12
  const actX = px + 112
  rows.forEach(([k, a], i) => {
    const y = py + 9 + i * lineH
    text(dst, k, colX, y, '#58d8c8')
    text(dst, a, actX, y, WHITE)
  })

  const startY = py + panelH + 28
  if (o.blink) textCentered(dst, o.touch ? START_TOUCH : START_KEY, 160, startY, WHITE)
  const footer = o.touch ? (o.soundOn ? FOOTER_TOUCH_ON : FOOTER_TOUCH) : o.soundOn ? FOOTER_ON : FOOTER
  textCentered(dst, footer, 160, 188, '#7ab8b8', { font: F5 })
}

const DIALOG = { x: 40, y: 36, w: 240, h: 128 }

/** The context-exceeded picture, drawn from scratch. `drawExceeded` is the cached form. */
export function paintExceeded(dst: Surface, o: ScreenOpts): void {
  backdrop(dst)
  const { x, y, w, h } = DIALOG
  // drop shadow
  fillRect(dst, x + 4, y + 4, w, h, pack('#00262c'))
  raised(dst, x, y, w, h)
  // title bar with a left-to-right gradient
  const tx = x + 3
  const ty = y + 3
  const tw = w - 6
  for (let i = 0; i < tw; i += 2) {
    const t = i / tw
    const c = t < 0.5 ? NAVY : '#0a4cb0'
    fillRect(dst, tx + i, ty, 2, 13, pack(t > 0.8 ? NAVY_LT : c))
  }
  text(dst, EXCEEDED_TITLE_BAR, tx + 5, ty + 3, WHITE)
  // close button
  raised(dst, tx + tw - 14, ty + 1, 12, 11)
  text(dst, 'X', tx + tw - 11, ty + 2, INK)

  // icon: the blank partner face in a sunken well
  const face = getSprites().faces.blank
  sunken(dst, x + 12, y + 28, 36, 36, '#0c2630')
  blit(dst, face, x + 14, y + 30)

  const textX = x + 58
  text(dst, EXCEEDED_HEADLINE, textX, y + 28, '#a00000')
  EXCEEDED_BODY.forEach((line, i) => text(dst, line, textX, y + 44 + i * 10, INK))

  // divider
  fillRect(dst, x + 8, y + 82, w - 16, 1, pack('#808080'))
  fillRect(dst, x + 8, y + 83, w - 16, 1, pack(WHITE))

  // retry button with a dotted focus box
  const label = o.touch ? EXCEEDED_RETRY_TOUCH : EXCEEDED_RETRY_KEY
  const bw = measure(label) + 24
  const bx = Math.round(x + (w - bw) / 2)
  const by = y + 92
  raised(dst, bx, by, bw, 22)
  fillRect(dst, bx - 1, by - 1, bw + 2, 1, pack(INK))
  fillRect(dst, bx - 1, by + 22, bw + 2, 1, pack(INK))
  fillRect(dst, bx - 1, by - 1, 1, 24, pack(INK))
  fillRect(dst, bx + bw, by - 1, 1, 24, pack(INK))
  textCentered(dst, label, bx + bw / 2, by + 8, INK)
  if (o.blink) {
    const dot = pack(INK)
    for (let i = bx + 3; i < bx + bw - 3; i += 2) {
      dst.px[(by + 3) * dst.w + i] = dot
      dst.px[(by + 18) * dst.w + i] = dot
    }
    for (let j = by + 3; j <= by + 18; j += 2) {
      dst.px[j * dst.w + bx + 3] = dot
      dst.px[j * dst.w + bx + bw - 4] = dot
    }
  }
}

/** The two full-screen pictures. */
export type FullScreen = 'title' | 'exceeded'

/**
 * Every input of a full screen as one number: the title's touch, blink and
 * soundOn, the exceeded screen's touch and blink. Equal keys mean the same
 * picture. A new option must join it.
 */
export function screenKey(which: FullScreen, o: ScreenOpts): number {
  return (which === 'title' ? 8 + 4 * +!!o.soundOn : 16) + +o.touch + 2 * +o.blink
}

/**
 * Both full screens cover every pixel and depend only on their options, so a
 * finished picture is kept and copied in. Only the two blink states of the
 * current options are kept (they alternate every half second); other options
 * repaint them.
 */
const cachedScreen = (which: FullScreen, paint: (dst: Surface, o: ScreenOpts) => void) => {
  const pics: (Surface | null)[] = [null, null]
  /** The key each picture was painted for, -1 for none yet. */
  const keys = [-1, -1]
  return (dst: Surface, o: ScreenOpts): void => {
    if (dst.w !== SCREEN_W || dst.h !== SCREEN_H) return paint(dst, o)
    const k = screenKey(which, o)
    const i = +o.blink
    const pic = (pics[i] ??= surface(SCREEN_W, SCREEN_H))
    if (keys[i] !== k) {
      paint(pic, o)
      keys[i] = k
    }
    dst.px.set(pic.px)
  }
}
export const drawTitle = cachedScreen('title', paintTitle)
export const drawExceeded = cachedScreen('exceeded', paintExceeded)

/** A small centered panel over whatever is already in `dst`. */
export function drawPaused(dst: Surface): void {
  const w = 96
  const h = 30
  const x = Math.round((dst.w - w) / 2)
  const y = Math.round((dst.h - h) / 2)
  fillRect(dst, x + 3, y + 3, w, h, pack('#000000'))
  raised(dst, x, y, w, h)
  sunken(dst, x + 4, y + 4, w - 8, h - 8, '#0c2630')
  textCentered(dst, PAUSED, dst.w / 2, y + 8, WHITE, { scale: 2 })
}
