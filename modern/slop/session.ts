import {openLog,clearLog,report} from './log.ts'
import {title} from './title.ts'
/**
 * The Slop 3D session: the mutable game state and the frame loop around it
 * (pause tracking, focus policy, mouse look, partner and sound hooks), and the
 * one gate that decides what each input may do. It lives outside React state
 * so input never re-renders; `Slop.tsx` owns the React shell, turns browser
 * events into `Session` calls, and draws the dialogs `onDialogs` reports.
 */
// Types only: @react95/core imports CSS, and the session tests load this file under Node.
import type { ModalEvents } from '@react95/core'
import { crossedLowContext } from './actors.ts'
import { trackFloorComplete } from './analytics.ts'
import type { Surface } from './art.ts'
import { MSG, say, TIC_RATE } from './common.ts'
import type { Screen } from './keys.ts'
import { FLOORS } from './floors.ts'
import { createPartner } from './partner.ts'
import type { Partner, PartnerCue } from './partner.ts'
import { createRenderer } from './render.ts'
import type { Overlay } from './render.ts'
import { carryOver, idleInput, newGame, restartFloor, stepTic, takeTics } from './rules.ts'
import type { Clock, Game, Loadout, TicInput } from './rules.ts'
import { drawExceeded, drawPaused, drawTitle, screenKey } from './screens.ts'
import type { FullScreen, ScreenOpts } from './screens.ts'
import type { Sound } from './sound.ts'
import { createStill } from './still.ts'
import { saveRecords } from './storage.ts'
import { buildExtras, createViewUi, decayFlash, nextToolSlot, noteEvents, resetViewUi } from './view.ts'
import type { ViewUi } from './view.ts'

/** The pad turns at keyboard speed (full deflection = a held arrow key). */
const TOUCH_TURN = 1.0
/** Radians of turn per pixel of locked-mouse movement. */
const MOUSE_TURN = 0.0035
/** Extra aiming half-angle on coarse pointers (about 6 degrees). */
const TOUCH_AIM_ASSIST = (6 * Math.PI) / 180
/** The partner speaks up after this long without input. */
const IDLE_MS = 20000
/** A retry after the context window is exceeded is ignored for this long (a held key or tap in flight). */
const RETRY_GUARD_MS = 600
const BLINK_MS = 530

const clamp1 = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v)
/** The partner's clock: real time in 70 Hz tics, so it keeps going across restarts. */
const partnerNow = () => Math.floor((performance.now() * TIC_RATE) / 1000)

export type Mode = 'title' | 'game'

/** Where the tool is held from: a mouse click on the view, or the phone's CHECK. */
export type FireSource = 'mouse' | 'touch'

/**
 * The game session, as the React shell sees it. The shell turns browser
 * events into these calls and nothing more; the session decides what each
 * one may do. Every input goes through one gate: while a dialog (help or the
 * floor tally) is up it is ignored; on the title or retry screen it starts
 * the game and does nothing else; while paused it resumes and does nothing
 * else; otherwise it acts. Sound, help and Esc work on every screen, so they
 * only meet the dialog rule. Letting go of a control always counts.
 */
export interface Session {
  /** The screen showing, for `routeKey`. */
  readonly screen: Screen
  /** The floor being played, from 1 (an index into FLOORS plus one). */
  readonly floor: number
  readonly game: Game
  /** The floor-complete dialog is up. */
  readonly tallyOpen: boolean
  /** The help panel is up: the game is paused. */
  readonly helpOpen: boolean
  /**
   * An input with no other meaning: a start key, or a tap or click on the
   * view. With `starts` false (a mouse button other than the left) it resumes
   * from a pause but does not leave the title or retry screen.
   */
  press(starts?: boolean): void
  /** A movement, run or tool key (by `e.code`) goes down or up. */
  hold(code: string, down: boolean): void
  swipe(radians:number):void
  /**
   * The touch pad: forward and turn, each -1..1, and whether it is pushed far enough to run. All zero is a release.
   * `fresh` marks a new touch; a touch already down moves in play but never starts or resumes.
   */
  move(forward: number, turn: number, run: boolean, fresh?: boolean): void
  /** The tool in hand, held or let go. A click fires only in play; returns true if this press is firing. */
  fire(source: FireSource, down: boolean): boolean
  /** Open a door or flip a switch (Space, E, USE). */
  use(): void
  /** Pick a tool by slot (the digit keys). */
  pickTool(slot: 1 | 2 | 3 | 4): void
  /** Pick the next tool owned (TOOL). */
  nextTool(): void
  /** M or the SOUND button. Call it inside the key press or tap, so audio may start. */
  toggleSound(): void
  /** H, F1 or the ? button. */
  openHelp(): void
  /** The help panel's Close, or Esc in it. */
  closeHelp(): void
  /** Esc during play. */
  pause(): void
  /** The keyboard went elsewhere: let go of every held key. */
  releaseKeys(): void
  /** Start the floor over with the loadout it began with (the tally's Retry Floor). */
  retry(): void
  /** Go on to the next floor, if there is one (the tally's Next Floor). */
  next(): void
  /** `touchRef` changed: aim assist follows it. */
  touchChanged(): void
}

/** Which dialogs are up, for the shell to draw. A new object on every change. */
export interface Dialogs {
  /** The floor-complete dialog, or null. */
  tally: TallyView | null
  help: boolean
}
export const NO_DIALOGS: Dialogs = { tally: null, help: false }

/**
 * A read-only view of the session for test bots (`scripts/slop/browser.ts`),
 * kept on the game's root element under `DEBUG_KEY`. The app does not use it.
 */
export interface SessionDebug {
  readonly mode: Mode
  readonly floor: number
  readonly game: Game
  readonly ui: ViewUi
  readonly tallyOpen: boolean
  readonly helpOpen: boolean
  /** Paused by Esc (or by leaving mouse look). */
  readonly userPaused: boolean
  /** The touch pad's reading (a copy). */
  readonly pad: { forward: number; turn: number; run: boolean }
  /** CHECK is held. */
  readonly touchFire: boolean
}
/** The game root's property that holds its `SessionDebug`. */
export const DEBUG_KEY = 'slopDebug'

/** What the floor-complete dialog shows. */
export interface TallyView {
  floor: number
  floorName: string
  /** The line under the heading (FLOORS). */
  model: string
  hasNextFloor: boolean
  timeSeconds: number
  parSeconds: number
  resolved: number
  resolvedTotal: number
  resolvedPct: number
  gpus: number
  gpusTotal: number
  gpuPct: number
  secrets: number
  secretsTotal: number
  secretPct: number
  /** The under-budget (time) bonus alone. */
  timeBonus: number
  /** The bonus for each ratio at 100%, 0 otherwise. */
  resolvedBonus: number
  gpuBonus: number
  secretBonus: number
  score: number
  best: number
  isNewBest: boolean
}

/** What a session needs from the React shell. */
export interface SessionEnv {
  id: string
  root: HTMLDivElement
  canvas: HTMLCanvasElement
  sound: Sound
  /** `useModal().subscribe` and `ModalEvents` from @react95/core, passed in so this file loads without it. */
  subscribe: (event: ModalEvents, callback: (data: { id?: string }) => void) => () => void
  modalEvents: typeof ModalEvents
  sessionRef: { current: Session | null }
  touchRef: { current: boolean }
  /** performance.now() when mouse look was last released, for the Esc guard. */
  unlockedAt: { current: number }
  /** Called with the dialogs to show whenever one opens or closes. */
  onDialogs: (d: Dialogs) => void
}

/**
 * How far past the screens before play an input reaches:
 * 'starts' (game inputs) starts the game, resumes, or acts;
 * 'resumes' resumes or acts, and on the title or retry screen does nothing;
 * 'held' (a thumb already on the pad) acts in play and nothing else;
 * 'anywhere' (sound, help, Esc) acts on every screen.
 * A dialog stops all three.
 */
type Reach = 'starts' | 'resumes' | 'held' | 'anywhere'

/** The session's own state, behind `Session`. */
interface State {
  mode: Mode
  floor: number
  game: Game
  clock: Clock
  ui: ViewUi
  partner: Partner
  /** Held keys, by `e.code`. */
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
  dialogs: Dialogs
  /** Paused by Esc (or by leaving mouse look) during play, until a game key, click or tap. */
  userPaused: boolean
}

/**
 * Start the game session on `env.canvas`: the frame loop, pause tracking and
 * mouse look. Returns the stop function, or null if the canvas has no 2D context.
 */
export function startSession(env: SessionEnv): (() => void) | null {
  const { id, root, canvas, sound, subscribe, modalEvents, sessionRef, touchRef, unlockedAt, onDialogs } = env
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  /** Give the mouse back to the page. */
  const releaseLock = () => {
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }
  const renderer = createRenderer(ctx)
  const input = idleInput()
  const fresh = (floor: number, loadout?: Loadout) => {
    const g = newGame(FLOORS[floor - 1].level, { seed: (Math.random() * 0x7fffffff) | 1, loadout })
    g.aimAssist = touchRef.current ? TOUCH_AIM_ASSIST : 0
    return g
  }
  const s: State = {
    mode: 'title',
    floor: 1,
    game: fresh(1),
    clock: { acc: 0 },
    ui: createViewUi(1),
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
    dialogs: NO_DIALOGS,
    userPaused: false,
  }
  let stopped = false

  const setDialogs = (d: Partial<Dialogs>) => {
    s.dialogs = { ...s.dialogs, ...d }
    onDialogs(s.dialogs)
  }
  const dialogUp = () => s.dialogs.tally !== null || s.dialogs.help
  const playing = () => s.mode === 'game' && s.game.phase === 'playing'
  /** The title or the retry screen: the next input starts the game. */
  const waiting = () => s.mode === 'title' || s.game.phase === 'exceeded'
  const screen = (): Screen =>
    s.mode === 'title'
      ? 'title'
      : s.game.phase === 'exceeded'
        ? 'exceeded'
        : s.game.phase === 'complete'
          ? 'complete'
          : s.userPaused
            ? 'paused'
            : 'playing'

  let focused = root.contains(document.activeElement)
  // The window frame says whether it is the front window: the game may load
  // after the user has moved on to another one.
  const winFrame = root.parentElement?.closest('[role="dialog"]')
  let modalActive = winFrame ? winFrame.hasAttribute('aria-current') : true
  let minimized = winFrame?.getAttribute('aria-hidden') === 'true'
  let raf = 0
  let last = 0
  const paused = () => !focused || !modalActive || minimized || document.hidden || s.dialogs.help || s.userPaused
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
    releaseLock()
    cue('floorComplete')
    const t = g.tally
    const rec = saveRecords(t.score, s.floor)
    trackFloorComplete(s.floor, { timeSeconds: t.seconds, score: t.score })
    setDialogs({
      tally: {
        floor: s.floor,
        floorName: g.level.name,
        model: FLOORS[s.floor - 1].model,
        hasNextFloor: s.floor < FLOORS.length,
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
      },
    })
  }

  /** React to this frame's events, then drop them. */
  const handleEvents = (contextBefore: number) => {
    const g = s.game
    noteEvents(s.ui, g)
    report(g)
    for (const e of g.events) {
      if (e.type === 'resolved') cue('resolved')
      else if (e.type === 'alerted' && e.kind === 'trashmountain') cue('bossSighted')
      else if (e.type === 'bossHalf') cue('bossHalf')
      else if (e.type === 'hurt') cue('hurt')
      else if (e.type === 'secret') cue('secret')
      else if (e.type === 'exceeded') {
        s.exceededAt = performance.now()
        clearInput()
        releaseLock()
      }
    }
    if (crossedLowContext(contextBefore, g.player.context)) cue('lowContext')
    sound.frame(g.events, g, contextBefore, performance.now())
    g.events.length = 0
    if (g.phase === 'complete') complete()
  }

  /** What the paused picture on screen was drawn from. */
  const still = createStill()
  const drawGame = (over?: (frame: Surface) => void) => {
    renderer.draw(s.game, none, buildExtras(s.game, s.ui), over)
  }
  const blink = (now: number) => Math.floor(now / BLINK_MS) % 2 === 0
  /** The full screen on the canvas, as its screenKey; -1 while it shows anything else. */
  let shownScreen = -1
  /** Present a full screen, unless the canvas already shows that very picture. */
  const showScreen = (which: FullScreen, o: ScreenOpts, draw: (dst: Surface, o: ScreenOpts) => void) => {
    const k = screenKey(which, which==="title" ? {...o,blink:true} : o)
    if (k === shownScreen && !(typeof window!=="undefined" && window.matchMedia?.("(pointer:coarse)").matches && (canvas.height===canvas.width)!==window.matchMedia("(orientation:portrait)").matches)) return
    if(which==="title" && typeof HTMLCanvasElement!=="undefined" && canvas instanceof HTMLCanvasElement){
      const extras=buildExtras(s.game,s.ui)
      renderer.draw(s.game,none,{...extras,toolView:null})
      title(ctx,o.touch,!!o.soundOn)
    }else renderer.present((f) => draw(f, o))
    shownScreen = k
  }
  /** Paint the current screen once. */
  const paint = (now: number) => {
    const isPaused = paused()
    if (s.mode === 'game' && s.game.phase !== 'exceeded') s.ui.partnerLine = s.partner.current(partnerNow())
    if (s.mode === 'game' && s.game.phase === 'playing' && isPaused) {
      // A still picture: draw it once, and again only if what it shows changed.
      if (still.fresh(s.game, s.ui.partnerLine, s.ui.pickupFlash)) return
      shownScreen = -1
      drawGame(drawPaused)
      still.drawn(s.game, s.ui.partnerLine, s.ui.pickupFlash)
      return
    }
    still.reset()
    if (s.mode === 'title') {
      showScreen('title', { touch: touchRef.current, blink: isPaused || blink(now), soundOn: sound.enabled() }, drawTitle)
    } else if (s.game.phase === 'exceeded') {
      showScreen('exceeded', { touch: touchRef.current, blink: isPaused || blink(now) }, drawExceeded)
    } else {
      shownScreen = -1
      drawGame()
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

  /** Wake the loop, or redraw once if paused. */
  const kick = () => {
    if (stopped) return
    if (paused()) {
      // Stop at once: a frame already queued would otherwise run one more step and leave sound playing.
      cancelAnimationFrame(raf)
      raf = 0
      sound.stopAll()
      clearInput()
      releaseLock()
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
    clearLog(s.game)
    s.mode = 'game'
    still.reset()
    s.clock.acc = 0
    s.completed = false
    s.userPaused = false
    s.lastInputAt = performance.now()
    clearInput()
    resetViewUi(s.ui)
    // The first tap or key may be the one that starts audio.
    sound.playWhenReady('menuStart')
  }
  /** Leave the title, or retry after the context window was exceeded. */
  const advance = () => {
    if (s.mode === 'title') {
      begin()
      cue('floorStart')
    } else if (s.game.phase === 'exceeded') {
      if (performance.now() - s.exceededAt < RETRY_GUARD_MS) return
      restartFloor(s.game)
      begin()
      cue('restart')
    } else return
    kick()
  }
  const resume = () => {
    if (!s.userPaused) return
    s.userPaused = false
    kick()
  }
  const pauseNow = () => {
    if (!playing() || s.userPaused) return
    s.userPaused = true
    kick()
  }

  /**
   * The gate every input passes: true if it may act now. Under a dialog it is
   * ignored; otherwise it counts as input (the partner's idle clock starts
   * over), and before play it starts the game or resumes instead of acting.
   */
  const gate = (reach: Reach = 'starts'): boolean => {
    if (stopped || dialogUp()) return false
    s.lastInputAt = performance.now()
    if (reach === 'anywhere') return true
    if (waiting()) {
      if (reach === 'starts') advance()
      return false
    }
    if (s.userPaused) {
      if (reach !== 'held') resume()
      return false
    }
    return true
  }

  const press = (starts = true) => {
    gate(starts ? 'starts' : 'resumes')
  }
  const hold = (code: string, down: boolean) => {
    if (!down) s.keys.delete(code)
    else if (gate()) s.keys.add(code)
  }
  const move = (forward: number, turn: number, run: boolean, fresh = false) => {
    if (fresh || forward || turn) {
      // Only a new touch starts or resumes: a thumb still down when the context runs out must not retry by itself.
      if (!gate(fresh ? 'starts' : 'held')) return
      s.pad.forward = forward
      s.pad.turn = turn
      s.pad.run = run
      kick()
    } else {
      s.pad.forward = s.pad.turn = 0
      s.pad.run = false
    }
  }
  const fire = (source: FireSource, down: boolean): boolean => {
    if (!down) {
      if (source === 'mouse') s.mouseFire = false
      else s.touchFire = false
      return false
    }
    if (!gate()) return false
    if (source === 'touch') s.touchFire = true
    else if (s.game.phase === 'playing') s.mouseFire = true
    else return false
    return true
  }
  const use = () => {
    if (!gate()) return
    if(openLog(s.game)){sound.play('toolSwitch');return}
    s.useQueued = true
    kick()
  }
  const pickTool = (slot: 1 | 2 | 3 | 4) => {
    if (gate()) s.toolQueued = slot
  }
  const nextTool = () => {
    if (gate()) s.toolQueued = nextToolSlot(s.game)
  }
  const toggleSound = () => {
    if (!gate('anywhere')) return
    const on = sound.toggle()
    if (playing()) say(s.game, on ? MSG.soundOn : MSG.soundOff)
    kick()
  }
  const openHelp = () => {
    if (!gate('anywhere')) return
    setDialogs({ help: true })
    kick()
  }
  const closeHelp = () => {
    if (stopped || !s.dialogs.help) return
    setDialogs({ help: false })
    kick()
  }
  const pause = () => {
    if (gate('anywhere')) pauseNow()
  }
  const retry = () => {
    if (stopped) return
    restartFloor(s.game)
    setDialogs({ tally: null })
    begin()
    cue('floorStart')
    kick()
  }
  const next = () => {
    if (stopped || s.floor >= FLOORS.length || s.game.phase !== 'complete') return
    const carried = carryOver(s.game)
    s.floor++
    s.ui.floor = s.floor
    s.game = fresh(s.floor, carried)
    setDialogs({ tally: null })
    begin()
    cue('floorStart')
    kick()
  }
  const touchChanged = () => {
    s.game.aimAssist = touchRef.current ? TOUCH_AIM_ASSIST : 0
    kick()
  }

  const session: Session = {
    get screen() {
      return screen()
    },
    get floor() {
      return s.floor
    },
    get game() {
      return s.game
    },
    get tallyOpen() {
      return s.dialogs.tally !== null
    },
    get helpOpen() {
      return s.dialogs.help
    },
    press,
    hold,
    swipe(radians){
      if(playing()&&!paused()){s.mouseTurn+=radians;s.lastInputAt=performance.now()}
    },
    move,
    fire,
    use,
    pickTool,
    nextTool,
    toggleSound,
    openHelp,
    closeHelp,
    pause,
    releaseKeys: () => s.keys.clear(),
    retry,
    next,
    touchChanged,
  }
  const debug: SessionDebug = {
    get mode() {
      return s.mode
    },
    get floor() {
      return s.floor
    },
    get game() {
      return s.game
    },
    get ui() {
      return s.ui
    },
    get tallyOpen() {
      return s.dialogs.tally !== null
    },
    get helpOpen() {
      return s.dialogs.help
    },
    get userPaused() {
      return s.userPaused
    },
    get pad() {
      return { ...s.pad }
    },
    get touchFire() {
      return s.touchFire
    },
  }
  sessionRef.current = session
  Object.defineProperty(root, DEBUG_KEY, { value: debug, configurable: true })
  onDialogs(s.dialogs)

  const onFocusIn = () => {
    focused = true
    kick()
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
    kick()
  }
  /**
   * Forget what the canvas shows, so the next paint draws in full: a browser
   * may drop a hidden tab's canvas, and a still picture is otherwise kept.
   */
  const repaint = () => {
    still.reset()
    shownScreen = -1
    kick()
  }
  const onVisibility = () => repaint()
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
    if (playing() && !paused()) pauseNow()
  }
  root.addEventListener('focusin', onFocusIn)
  root.addEventListener('focusout', onFocusOut)
  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('contextrestored', repaint)
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('pointerlockchange', onLockChange)
  document.addEventListener('pointerdown', onUserInput, true)
  document.addEventListener('keydown', onUserInput, true)
  const unsubs = [
    subscribe(modalEvents.ModalVisibilityChanged, ({ id: active }) => {
      modalActive = active === id
      kick()
    }),
    subscribe(modalEvents.MinimizeModal, ({ id: target }) => {
      if (target === id) minimized = true
      kick()
    }),
    subscribe(modalEvents.RestoreModal, ({ id: target }) => {
      if (target === id) minimized = false
      kick()
    }),
  ]
  if (!focused && modalActive && !minimized) root.focus({ preventScroll: true })
  kick()

  return () => {
    cancelAnimationFrame(raf)
    stopped = true
    sessionRef.current = null
    delete (root as unknown as Record<string, unknown>)[DEBUG_KEY]
    root.removeEventListener('focusin', onFocusIn)
    root.removeEventListener('focusout', onFocusOut)
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('contextrestored', repaint)
    document.removeEventListener('mousemove', onMouseMove)
    document.removeEventListener('pointerlockchange', onLockChange)
    document.removeEventListener('pointerdown', onUserInput, true)
    document.removeEventListener('keydown', onUserInput, true)
    unsubs.forEach((u) => u())
    releaseLock()
    sound.stopAll()
  }
}
