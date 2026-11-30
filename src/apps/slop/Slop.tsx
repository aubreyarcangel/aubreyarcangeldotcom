import { ModalEvents, useModal } from '@react95/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useWindows } from '../../wm/context.ts'
import { NARROW_QUERY } from '../../wm/placement.ts'
import type { AppComponentProps, AppPropsMap } from '../types.ts'
import { crossedLowContext } from './actors.ts'
import { trackFloorComplete } from './analytics.ts'
import { MSG, say } from './common.ts'
import { HelpPanel } from './HelpPanel.tsx'
import { NO_CANVAS_MESSAGE } from './helpText.ts'
import { routeKey } from './keys.ts'
import type { Screen } from './keys.ts'
import { LEVEL1 } from './level1.ts'
import { createPartner } from './partner.ts'
import type { Partner, PartnerCue } from './partner.ts'
import { createRenderer, SCREEN_H, SCREEN_W, VIEW_H } from './render.ts'
import type { Overlay } from './render.ts'
import { idleInput, newGame, restartFloor, stepTic, takeTics } from './rules.ts'
import type { Clock, Game, TicInput } from './rules.ts'
import { drawExceeded, drawPaused, drawTitle } from './screens.ts'
import { createSfx } from './sfx.ts'
import { createSound } from './sound.ts'
import { saveRecords } from './storage.ts'
import { TallyDialog } from './TallyDialog.tsx'
import type { TallyView } from './TallyDialog.tsx'
import { buildExtras, createViewUi, decayFlash, nextToolSlot, noteEvents, resetViewUi } from './view.ts'
import type { ViewUi } from './view.ts'
import './Slop.css'

const FLOOR = 1
/** The help and tally dialogs (the game window's own frame is a dialog too, so not by role). */
const DIALOGS = '.help, .tally'
/** The pad turns at keyboard speed (full deflection = a held arrow key). */
const TOUCH_TURN = 1.0
const PAD_DEAD = 0.15
/** Holding the pad this far out (0..1 of its radius) runs. */
const PAD_RUN = 0.92
/** Radians of turn per pixel of locked-mouse movement. */
const MOUSE_TURN = 0.0035
/** Extra aiming half-angle on coarse pointers (about 6 degrees). */
const TOUCH_AIM_ASSIST = (6 * Math.PI) / 180
/** The partner speaks up after this long without input. */
const IDLE_MS = 20000
/** A retry after the context window is exceeded is ignored for this long (a held key or tap in flight). */
const RETRY_GUARD_MS = 600
/** An Esc this soon after mouse look was released is the same press. */
const UNLOCK_GUARD_MS = 300
const BLINK_MS = 530

const clamp1 = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v)
/** The partner's clock: real time in 70 Hz tics, so it keeps going across restarts. */
const partnerNow = () => Math.floor((performance.now() * 70) / 1000)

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

type Mode = 'title' | 'game'

/** Mutable game session: lives outside React state so input never re-renders. */
interface Session {
  mode: Mode
  game: Game
  clock: Clock
  ui: ViewUi
  partner: Partner
  keys: Set<string>
  pad: { forward: number; turn: number; run: boolean }
  useQueued: boolean
  /** Tool slot (1-4) to pick on the next tic, 0 for none. */
  toolQueued: TicInput['selectTool']
  mouseFire: boolean
  touchFire: boolean
  mouseTurn: number
  /** The completion of the current game has been recorded. */
  completed: boolean
  /** performance.now() when the context window was exceeded, and of the last input. */
  exceededAt: number
  lastInputAt: number
  /** The floor-complete dialog is up: game input is ignored. */
  tallyOpen: boolean
  /** The help panel is up: the game is paused and game input is ignored. */
  helpOpen: boolean
  /** Paused by Esc (or by leaving mouse look) during play, until a game key, click or tap. */
  userPaused: boolean
  /** Wake the loop, or redraw once if paused. */
  kick: () => void
  /** Leave the title, or retry after the context window was exceeded. */
  advance: () => void
  /** Start the floor over from a fresh game (the tally's Retry Floor). */
  retry: () => void
  /** Pause play (Esc), and resume it. */
  pause: () => void
  resume: () => void
}

/** The screen a key press lands on, for `routeKey`. */
const screenOf = (s: Session): Screen =>
  s.mode === 'title'
    ? 'title'
    : s.game.phase === 'exceeded'
      ? 'exceeded'
      : s.game.phase === 'complete'
        ? 'complete'
        : s.userPaused
          ? 'paused'
          : 'playing'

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
    const root = rootRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      setNoCanvas(true)
      return
    }
    const renderer = createRenderer(ctx)
    const input = idleInput()
    const fresh = () => {
      const g = newGame(LEVEL1, { seed: (Math.random() * 0x7fffffff) | 1 })
      g.aimAssist = touchRef.current ? TOUCH_AIM_ASSIST : 0
      return g
    }
    const s: Session = {
      mode: 'title',
      game: fresh(),
      clock: { acc: 0 },
      ui: createViewUi(FLOOR),
      partner: createPartner((Math.random() * 0xffffffff) >>> 0),
      keys: new Set(),
      pad: { forward: 0, turn: 0, run: false },
      useQueued: false,
      toolQueued: 0,
      mouseFire: false,
      touchFire: false,
      mouseTurn: 0,
      completed: false,
      exceededAt: 0,
      lastInputAt: performance.now(),
      tallyOpen: false,
      helpOpen: false,
      userPaused: false,
      kick: () => {},
      advance: () => {},
      retry: () => {},
      pause: () => {},
      resume: () => {},
    }
    sessionRef.current = s

    let focused = root.contains(document.activeElement)
    // The window frame says whether it is the front window: the game may load
    // after the user has moved on to another one.
    const winFrame = root.parentElement?.closest('[role="dialog"]')
    let modalActive = winFrame ? winFrame.hasAttribute('aria-current') : true
    let minimized = winFrame?.getAttribute('aria-hidden') === 'true'
    let raf = 0
    let last = 0
    const paused = () => !focused || !modalActive || minimized || document.hidden || s.helpOpen || s.userPaused
    const none: Overlay = { kind: 'none' }

    const cue = (c: PartnerCue) => s.partner.cue(c, partnerNow())
    const clearInput = () => {
      s.keys.clear()
      s.pad.forward = s.pad.turn = 0
      s.pad.run = false
      s.mouseFire = s.touchFire = false
      s.useQueued = false
      s.toolQueued = 0
      s.mouseTurn = 0
    }

    const complete = () => {
      const g = s.game
      if (s.completed || !g.tally) return
      s.completed = true
      clearInput()
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      cue('floorComplete')
      const t = g.tally
      const rec = saveRecords(t.score, FLOOR)
      trackFloorComplete(FLOOR, { timeSeconds: t.seconds, score: t.score })
      s.tallyOpen = true
      setTally({
        floor: FLOOR,
        floorName: g.level.name,
        timeSeconds: t.seconds,
        parSeconds: t.parSeconds,
        resolved: t.resolved,
        resolvedTotal: t.problems,
        resolvedPct: t.resolvedPct,
        gpus: t.gpus,
        gpusTotal: t.gpusTotal,
        gpuPct: t.gpuPct,
        secrets: t.secrets,
        secretsTotal: t.secretsTotal,
        secretPct: t.secretPct,
        timeBonus: t.timeBonus,
        resolvedBonus: t.resolvedBonus,
        gpuBonus: t.gpuBonus,
        secretBonus: t.secretBonus,
        score: t.score,
        best: rec.best,
        isNewBest: rec.isNewBest,
      })
    }

    /** React to this frame's events, then drop them. */
    const handleEvents = (contextBefore: number) => {
      const g = s.game
      noteEvents(s.ui, g)
      for (const e of g.events) {
        if (e.type === 'resolved') cue('resolved')
        else if (e.type === 'hurt') cue('hurt')
        else if (e.type === 'secret') cue('secret')
        else if (e.type === 'exceeded') {
          s.exceededAt = performance.now()
          clearInput()
          if (document.pointerLockElement === canvas) document.exitPointerLock()
        }
      }
      if (crossedLowContext(contextBefore, g.player.context)) cue('lowContext')
      sound.frame(g.events, g, contextBefore, performance.now())
      g.events.length = 0
      if (g.phase === 'complete') complete()
    }

    const drawGame = () => {
      s.ui.partnerLine = s.partner.current(partnerNow())
      renderer.draw(s.game, none, buildExtras(s.game, s.ui))
    }
    const blink = (now: number) => Math.floor(now / BLINK_MS) % 2 === 0
    /** Paint the current screen once. */
    const paint = (now: number) => {
      const isPaused = paused()
      if (s.mode === 'title') {
        renderer.present((f) => drawTitle(f, { touch: touchRef.current, blink: isPaused || blink(now), soundOn: sound.enabled() }))
      } else if (s.game.phase === 'exceeded') {
        renderer.present((f) => drawExceeded(f, { touch: touchRef.current, blink: isPaused || blink(now) }))
      } else {
        drawGame()
        if (isPaused && s.game.phase === 'playing') renderer.present(drawPaused)
      }
    }
    /** Keep the loop running: the title and the retry screen blink, play runs. */
    const animating = () => s.mode === 'title' || s.game.phase !== 'complete'

    const frame = (now: number) => {
      raf = 0
      const dt = last ? now - last : 0
      last = now
      const g = s.game
      if (s.mode === 'game' && g.phase === 'playing') {
        const n = takeTics(s.clock, dt)
        const k = s.keys
        const contextBefore = g.player.context
        for (let i = 0; i < n; i++) {
          input.forward = clamp1(
            (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + s.pad.forward,
          )
          input.strafe = clamp1((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0))
          input.turn = clamp1((k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0) + s.pad.turn * TOUCH_TURN)
          input.run = k.has('ShiftLeft') || k.has('ShiftRight') || s.pad.run
          input.fire = k.has('KeyF') || s.mouseFire || s.touchFire
          input.turnDelta = i === 0 ? s.mouseTurn : 0
          input.use = i === 0 && s.useQueued
          input.selectTool = i === 0 ? s.toolQueued : 0
          stepTic(g, input)
          if (g.phase !== 'playing') break
        }
        if (n > 0) {
          s.mouseTurn = 0
          s.useQueued = false
          s.toolQueued = 0
        }
        handleEvents(contextBefore)
        decayFlash(s.ui, dt)
        if (g.phase === 'playing' && now - s.lastInputAt > IDLE_MS) {
          s.lastInputAt = now
          cue('idle')
        }
      }
      paint(now)
      if (!paused() && animating()) raf = requestAnimationFrame(frame)
    }

    s.kick = () => {
      if (paused()) {
        // Stop at once: a frame already queued would otherwise run one more step and leave sound playing.
        cancelAnimationFrame(raf)
        raf = 0
        sound.stopAll()
        clearInput()
        if (document.pointerLockElement === canvas) document.exitPointerLock()
        paint(performance.now())
        return
      }
      if (raf) return
      // Starting (or resuming): no game time and no idle time pass while stopped.
      last = 0
      s.lastInputAt = performance.now()
      if (animating()) raf = requestAnimationFrame(frame)
      else paint(performance.now())
    }

    const begin = () => {
      s.mode = 'game'
      s.clock.acc = 0
      s.completed = false
      s.userPaused = false
      s.lastInputAt = performance.now()
      clearInput()
      resetViewUi(s.ui)
      // The first tap or key may be the one that starts audio.
      sound.playWhenReady('menuStart')
    }
    s.advance = () => {
      if (s.tallyOpen) return
      if (s.mode === 'title') {
        begin()
        cue('floorStart')
      } else if (s.game.phase === 'exceeded') {
        if (performance.now() - s.exceededAt < RETRY_GUARD_MS) return
        restartFloor(s.game)
        begin()
        cue('restart')
      } else return
      s.kick()
    }
    s.retry = () => {
      s.game = fresh()
      s.tallyOpen = false
      begin()
      cue('floorStart')
      s.kick()
    }
    const playing = () => s.mode === 'game' && s.game.phase === 'playing'
    s.pause = () => {
      if (!playing() || s.userPaused) return
      s.userPaused = true
      s.kick()
    }
    s.resume = () => {
      if (!s.userPaused) return
      s.userPaused = false
      s.kick()
    }

    const onFocusIn = () => {
      focused = true
      s.kick()
    }
    // A newly opened window owns the keyboard, but the MS-DOS Prompt hands
    // focus back to its input a frame after launching us. Until the user
    // clicks or types somewhere, take it back.
    let userActed = false
    const onUserInput = () => {
      userActed = true
    }
    const onFocusOut = (e: FocusEvent) => {
      if (root.contains(e.relatedTarget as Node | null)) return
      if (!userActed && modalActive && !minimized) {
        setTimeout(() => {
          if (!userActed && modalActive && !minimized) root.focus({ preventScroll: true })
        }, 0)
      }
      focused = false
      s.kick()
    }
    const onVisibility = () => s.kick()
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === canvas) {
        s.mouseTurn += e.movementX * MOUSE_TURN
        if (e.movementX) s.lastInputAt = performance.now()
      }
    }
    const onLockChange = () => {
      if (document.pointerLockElement) return
      unlockedAt.current = performance.now()
      // Esc while mouse look is on: the browser takes the key and releases the lock. Pause, as for Esc.
      if (playing() && !paused()) s.pause()
    }
    root.addEventListener('focusin', onFocusIn)
    root.addEventListener('focusout', onFocusOut)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('pointerlockchange', onLockChange)
    document.addEventListener('pointerdown', onUserInput, true)
    document.addEventListener('keydown', onUserInput, true)
    const unsubs = [
      subscribe(ModalEvents.ModalVisibilityChanged, ({ id: active }) => {
        modalActive = active === id
        s.kick()
      }),
      subscribe(ModalEvents.MinimizeModal, ({ id: target }) => {
        if (target === id) minimized = true
        s.kick()
      }),
      subscribe(ModalEvents.RestoreModal, ({ id: target }) => {
        if (target === id) minimized = false
        s.kick()
      }),
    ]
    if (!focused && modalActive && !minimized) root.focus({ preventScroll: true })
    s.kick()

    return () => {
      cancelAnimationFrame(raf)
      s.kick = () => {}
      s.advance = () => {}
      s.retry = () => {}
      s.pause = () => {}
      s.resume = () => {}
      sessionRef.current = null
      root.removeEventListener('focusin', onFocusIn)
      root.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('pointerlockchange', onLockChange)
      document.removeEventListener('pointerdown', onUserInput, true)
      document.removeEventListener('keydown', onUserInput, true)
      unsubs.forEach((u) => u())
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      sound.stopAll()
    }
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
    if (s?.helpOpen || s?.tallyOpen) return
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
    if (!s || s.tallyOpen || s.helpOpen) return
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
    if (!s.helpOpen && !s.tallyOpen) {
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
    if (!s || s.tallyOpen || s.helpOpen) return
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
    if (!s || s.tallyOpen || s.helpOpen) return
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
            <TallyDialog tally={tally} hasNextFloor={false} onNext={() => {}} onRetry={onRetry} />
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

interface ControlHandlers {
  /** Analog pad: forward and turn, each -1..1, and whether it is pushed far enough to run. */
  pad: (forward: number, turn: number, run: boolean) => void
  fire: (down: boolean) => void
  use: () => void
  /** Pick the next owned tool. */
  tool: () => void
  focus: () => void
  /** Flip sound on or off (same as M). */
  sound: () => void
}

/** Thumb pad (move / turn, run at the edge) on the left; CHECK, USE and TOOL on the right. Multi-touch. */
function TouchControls({ on, soundOn }: { on: ControlHandlers; soundOn: boolean }) {
  const padRef = useRef<HTMLDivElement>(null)
  const nubRef = useRef<HTMLDivElement>(null)
  const padPointer = useRef<number | null>(null)

  const setPad = (forward: number, turn: number, run: boolean, nx: number, ny: number) => {
    on.pad(forward, turn, run)
    if (nubRef.current) nubRef.current.style.transform = `translate(${nx}px, ${ny}px)`
    if (padRef.current) {
      if (run) padRef.current.dataset.run = ''
      else delete padRef.current.dataset.run
    }
  }
  const track = (e: PointerEvent<HTMLDivElement>) => {
    const r = padRef.current!.getBoundingClientRect()
    const radius = r.width / 2
    let dx = (e.clientX - (r.left + radius)) / radius
    let dy = (e.clientY - (r.top + r.height / 2)) / radius
    const m = Math.hypot(dx, dy)
    if (m > 1) {
      dx /= m
      dy /= m
    }
    const axis = (v: number) => (Math.abs(v) < PAD_DEAD ? 0 : (v - Math.sign(v) * PAD_DEAD) / (1 - PAD_DEAD))
    setPad(-axis(dy), axis(dx), m >= PAD_RUN, dx * radius * 0.55, dy * radius * 0.55)
  }
  const releasePad = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== padPointer.current) return
    padPointer.current = null
    setPad(0, 0, false, 0, 0)
  }
  /** Keep the touch on this control and the keyboard focus on the game. */
  const capture = (e: PointerEvent<HTMLElement>) => {
    e.preventDefault()
    on.focus()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic pointer: capture is optional.
    }
  }

  const button = (label: string, cls: string, down: () => void, up: () => void) => {
    const release = (e: PointerEvent<HTMLButtonElement>) => {
      delete e.currentTarget.dataset.down
      up()
    }
    return (
      <button
        type='button'
        tabIndex={-1}
        className={`slop-btn ${cls}`}
        onPointerDown={(e) => {
          capture(e)
          e.currentTarget.dataset.down = ''
          down()
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()}
      >
        {label}
      </button>
    )
  }

  return (
    <div className='slop-controls'>
      <div
        ref={padRef}
        className='slop-pad'
        aria-hidden
        onPointerDown={(e) => {
          if (padPointer.current !== null) return
          capture(e)
          padPointer.current = e.pointerId
          track(e)
        }}
        onPointerMove={(e) => {
          if (e.pointerId === padPointer.current) track(e)
        }}
        onPointerUp={releasePad}
        onPointerCancel={releasePad}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className='slop-arrow slop-arrow--up' />
        <span className='slop-arrow slop-arrow--down' />
        <span className='slop-arrow slop-arrow--left' />
        <span className='slop-arrow slop-arrow--right' />
        <div ref={nubRef} className='slop-nub' />
      </div>
      <div className='slop-buttons'>
        {button(
          'CHECK',
          'slop-btn--fire',
          () => on.fire(true),
          () => on.fire(false),
        )}
        <div className='slop-row'>
          {button('USE', 'slop-btn--use', on.use, () => {})}
          {button('TOOL', 'slop-btn--tool', on.tool, () => {})}
        </div>
        <button
          type='button'
          tabIndex={-1}
          className='slop-btn slop-btn--sound'
          onPointerDown={(e) => {
            e.preventDefault()
            on.focus()
          }}
          // A click, not pointerdown: phones only allow audio to start once the tap lifts.
          // The label is the state (SOUND ON / SOUND OFF), so no aria-pressed as well.
          onClick={on.sound}
          onContextMenu={(e) => e.preventDefault()}
        >
          {soundOn ? MSG.soundOn : MSG.soundOff}
        </button>
      </div>
    </div>
  )
}
