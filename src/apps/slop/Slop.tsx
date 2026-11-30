import { ModalEvents, useModal } from '@react95/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useWindows } from '../../wm/context.ts'
import { NARROW_QUERY } from '../../wm/placement.ts'
import type { AppComponentProps, AppPropsMap } from '../types.ts'
import { SCREEN_H, SCREEN_W } from './art.ts'
import { MSG, say } from './common.ts'
import { HelpPanel } from './HelpPanel.tsx'
import { NO_CANVAS_MESSAGE } from './helpText.ts'
import { routeKey } from './keys.ts'
import { VIEW_H } from './render.ts'
import { dialogUp, screenOf, startSession, TOUCH_AIM_ASSIST } from './session.ts'
import type { TallyView } from './session.ts'
import type { Session } from './session.ts'
import { createSfx } from './sfx.ts'
import { createSound } from './sound.ts'
import { TallyDialog } from './TallyDialog.tsx'
import { TouchControls } from './TouchControls.tsx'
import type { ControlHandlers } from './TouchControls.tsx'
import { nextToolSlot } from './view.ts'
// The shared Win95 rules first: Slop.css builds on them.
import './win95.css'
import './Slop.css'

/** The help and tally dialogs (the game window's own frame is a dialog too, so not by role). */
const DIALOGS = '.help, .tally'
/** An Esc this soon after mouse look was released is the same press. */
const UNLOCK_GUARD_MS = 300

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const sync = () => setOn(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [query])
  return on
}

export function Slop({ id }: AppComponentProps<AppPropsMap['slop']>) {
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sessionRef = useRef<Session | null>(null)
  const touchRef = useRef(false)
  const unlockedAt = useRef(0)
  const { subscribe } = useModal()
  const { windows } = useWindows()
  const maximized = windows.find((w) => w.id === id)?.maximized ?? false
  const touch = useMedia('(pointer: coarse)')
  const narrow = useMedia(NARROW_QUERY)
  const portrait = useMedia('(orientation: portrait)')
  const overlayControls = touch && !portrait
  const [tally, setTally] = useState<TallyView | null>(null)
  // Off unless turned on before; no audio is created until a key press or tap.
  const [sound] = useState(() => createSound(createSfx()))
  const [soundOn, setSoundOn] = useState(() => sound.enabled())
  useEffect(() => () => sound.dispose(), [sound])
  const [help, setHelp] = useState(false)
  const [noCanvas, setNoCanvas] = useState(false)

  useLayoutEffect(() => {
    touchRef.current = touch
    const s = sessionRef.current
    if (s) {
      s.game.aimAssist = touch ? TOUCH_AIM_ASSIST : 0
      s.kick()
    }
  }, [touch])

  // Game loop, pause tracking, mouse look.
  useEffect(() => {
    const stop = startSession({
      id,
      root: rootRef.current!,
      canvas: canvasRef.current!,
      sound,
      subscribe,
      modalEvents: ModalEvents,
      sessionRef,
      touchRef,
      unlockedAt,
      setTally,
    })
    if (!stop) setNoCanvas(true)
    return stop ?? undefined
  }, [subscribe, id, sound])

  // Fit the 320x200 canvas to the stage, keeping its aspect. In landscape on
  // a touch screen the controls float over the view; `--slop-hud` lifts them
  // clear of the status bar.
  const fill = maximized || narrow || touch
  useEffect(() => {
    const root = rootRef.current!
    const stage = stageRef.current!
    const canvas = canvasRef.current!
    const fit = () => {
      const r = stage.getBoundingClientRect()
      const s = Math.min(r.width / SCREEN_W, r.height / SCREEN_H)
      // Whole-number scales stay crisp; maximized and touch views fill instead.
      const scale = fill || s < 1 ? s : Math.floor(s)
      const w = Math.max(1, Math.floor(SCREEN_W * scale))
      const h = Math.max(1, Math.floor(SCREEN_H * scale))
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      const above = (r.height - h) / 2
      const below = above + (h * (SCREEN_H - VIEW_H)) / SCREEN_H
      // The 3D view's top and bottom edges within the stage (black bars, then the status bar below).
      root.style.setProperty('--slop-top', `${Math.floor(above)}px`)
      root.style.setProperty('--slop-hud', `${Math.ceil(below)}px`)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(stage)
    fit()
    return () => ro.disconnect()
  }, [fill])

  /** True if the session is on a screen where any key or tap moves on. */
  const waiting = (s: Session) => s.mode === 'title' || s.game.phase === 'exceeded'

  /** M or the phone's sound button. Runs inside the key press or tap, so audio may start. */
  const toggleSound = () => {
    const s = sessionRef.current
    // The help panel and the tally dialog own input while they are up.
    if (s && dialogUp(s)) return
    const on = sound.toggle()
    setSoundOn(on)
    if (!s) return
    if (s.mode === 'game' && s.game.phase === 'playing') say(s.game, on ? MSG.soundOn : MSG.soundOff)
    s.kick()
  }

  const focusRoot = () => rootRef.current?.focus({ preventScroll: true })
  /** The help or tally dialog, while one is up. */
  const openDialog = () => rootRef.current?.querySelector<HTMLElement>(DIALOGS) ?? null
  /**
   * Put the keyboard on the game. While a dialog is up it stays in the
   * dialog instead: on the game root, Escape would close the whole window.
   */
  const focusGame = () => {
    const dialog = openDialog()
    if (!dialog) focusRoot()
    else if (!dialog.contains(document.activeElement))
      (dialog.querySelector<HTMLElement>('[data-initial-focus]') ?? dialog).focus({ preventScroll: true })
  }

  const openHelp = () => {
    const s = sessionRef.current
    if (!s || dialogUp(s)) return
    s.helpOpen = true
    setHelp(true)
    s.kick()
  }
  const closeHelp = () => {
    const s = sessionRef.current
    if (s) s.helpOpen = false
    setHelp(false)
    focusRoot()
    s?.kick()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = sessionRef.current
    if (!s) return
    const lockGuard = !!document.pointerLockElement || performance.now() - unlockedAt.current < UNLOCK_GUARD_MS
    const act = routeKey({ screen: screenOf(s), helpOpen: s.helpOpen, tallyOpen: s.tallyOpen, lockGuard }, e.code, {
      ctrl: e.ctrlKey,
      alt: e.altKey,
      meta: e.metaKey,
      repeat: e.repeat,
    })
    if (act.kind === 'pass') return
    // Handled here: the browser and the window frame (Esc closes it) leave it alone.
    e.preventDefault()
    if (act.kind === 'swallow') return
    if (!dialogUp(s)) {
      sound.unlock()
      s.lastInputAt = performance.now()
    }
    switch (act.kind) {
      case 'closeHelp':
        closeHelp()
        return
      case 'focusDialog':
        openDialog()?.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
        return
      case 'pause':
        s.pause()
        return
      case 'resume':
        s.resume()
        return
      case 'sound':
        toggleSound()
        return
      case 'help':
        openHelp()
        return
      case 'advance':
        s.advance()
        return
      case 'use':
        s.useQueued = true
        s.kick()
        return
      case 'tool':
        s.toolQueued = act.slot
        return
      case 'hold':
        s.keys.add(act.code)
    }
  }
  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    sessionRef.current?.keys.delete(e.code)
  }

  const onViewPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = sessionRef.current
    if (!s || dialogUp(s)) return
    s.lastInputAt = performance.now()
    if (waiting(s)) {
      if (e.pointerType !== 'mouse' || e.button === 0) s.advance()
      return
    }
    // A click or tap after Esc resumes play; the next one uses the tool.
    if (s.userPaused) {
      s.resume()
      return
    }
    if (e.pointerType !== 'mouse' || e.button !== 0 || s.game.phase !== 'playing') return
    const canvas = e.currentTarget
    // A click always fires; when not yet locked it also asks for mouse look.
    s.mouseFire = true
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // Capture is optional; the release still clears fire when over the view.
    }
    if (document.pointerLockElement !== canvas) {
      try {
        // Newer browsers return a promise that rejects if the lock is refused.
        void Promise.resolve(canvas.requestPointerLock()).catch(() => {})
      } catch {
        // No pointer lock: keyboard turning still works.
      }
    }
  }
  const onViewPointerUp = () => {
    const s = sessionRef.current
    if (s) s.mouseFire = false
  }

  /** Touch buttons: on the title or retry screen any of them moves on. */
  const withSession = (act: (s: Session) => void) => () => {
    const s = sessionRef.current
    if (!s || dialogUp(s)) return
    s.lastInputAt = performance.now()
    if (waiting(s)) s.advance()
    else if (s.userPaused) s.resume()
    else act(s)
  }
  const controls: ControlHandlers = {
    pad: (forward, turn, run) => {
      const s = sessionRef.current
      if (!s) return
      s.pad.forward = forward
      s.pad.turn = turn
      s.pad.run = run
      if (forward || turn) {
        s.lastInputAt = performance.now()
        s.resume()
      }
      s.kick()
    },
    fire: (down) => {
      const s = sessionRef.current
      if (!s) return
      if (!down) s.touchFire = false
      else
        withSession((x) => {
          x.touchFire = true
        })()
    },
    use: withSession((s) => {
      s.useQueued = true
      s.kick()
    }),
    tool: withSession((s) => {
      s.toolQueued = nextToolSlot(s.game)
    }),
    focus: focusGame,
    sound: toggleSound,
  }

  const onRetry = () => {
    // Keep the keyboard on the game as the dialog's button goes away.
    focusRoot()
    setTally(null)
    sessionRef.current?.retry()
  }
  const onNext = () => {
    focusRoot()
    setTally(null)
    sessionRef.current?.next()
  }

  return (
    <div
      ref={rootRef}
      className={`slop${overlayControls ? ' slop--overlay' : ''}${narrow ? ' slop--narrow' : ''}${noCanvas ? ' slop--nocanvas' : ''}`}
      tabIndex={0}
      data-autofocus
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => sessionRef.current?.keys.clear()}
      onPointerDown={(e) => {
        // Clicks inside a dialog keep their own focus.
        if (!(e.target instanceof Element && e.target.closest(DIALOGS))) focusGame()
        sound.unlock()
      }}
      onMouseDown={(e) => {
        // A click beside an open dialog (its dim backdrop, the view behind the
        // tally) must not move focus to the game root.
        if (openDialog() && !(e.target instanceof Element && e.target.closest(DIALOGS))) e.preventDefault()
      }}
      // A tap only counts as a gesture for audio when it lifts. iOS Safari
      // counts touchend and click, and may not count pointerup, so all three
      // ask (unlock() is cheap once audio runs).
      onPointerUp={() => sound.unlock()}
      onTouchEnd={() => sound.unlock()}
      onClick={() => sound.unlock()}
      role='application'
      aria-label='Slop 3D. Arrow keys or W A S D move, Shift runs, F or click uses the tool in hand, 1 to 4 pick a tool, Space or E opens doors and flips switches, M turns sound on or off, H or F1 opens help, Esc pauses.'
    >
      <div ref={stageRef} className='slop-stage'>
        <canvas
          ref={canvasRef}
          width={SCREEN_W}
          height={SCREEN_H}
          onPointerDown={onViewPointerDown}
          onPointerUp={onViewPointerUp}
          onPointerCancel={onViewPointerUp}
        />
        {noCanvas && <p className='slop-nocanvas'>{NO_CANVAS_MESSAGE}</p>}
        {!tally && !help && !noCanvas && (
          <button
            type='button'
            tabIndex={-1}
            className='slop-helpbtn'
            aria-label='Help'
            onMouseDown={(e) => e.preventDefault()}
            onClick={openHelp}
          >
            ?
          </button>
        )}
        {tally && (
          <div className='slop-tally'>
            <TallyDialog tally={tally} onNext={onNext} onRetry={onRetry} />
          </div>
        )}
      </div>
      {touch && !noCanvas && <TouchControls on={controls} soundOn={soundOn} />}
      {help && (
        <div className='slop-help'>
          <HelpPanel onClose={closeHelp} touch={touch} />
        </div>
      )}
    </div>
  )
}
