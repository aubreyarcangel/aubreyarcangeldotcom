import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { SCREEN_H, SCREEN_W } from './art.ts'
import { HelpPanel } from './HelpPanel.tsx'
import { NO_CANVAS_MESSAGE } from './helpText.ts'
import { routeKey } from './keys.ts'
import { VIEW_H } from './render.ts'
import { NO_DIALOGS, startSession } from './session.ts'
import type { Session } from './session.ts'
import { createSfx } from './sfx.ts'
import { createSound } from './sound.ts'
import { TallyDialog } from './TallyDialog.tsx'
import { TouchControls } from './TouchControls.tsx'
import type { ControlHandlers } from './TouchControls.tsx'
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

const subscribe = () => () => {}
const ModalEvents = {}
const NARROW_QUERY = '(max-width: 600px)'
export function Slop() {
  const id = 'modern'
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sessionRef = useRef<Session | null>(null)
  const touchRef = useRef(false)
  const unlockedAt = useRef(0)
  const maximized = true
  const touch = useMedia('(pointer: coarse)')
  const narrow = useMedia(NARROW_QUERY)
  const portrait = useMedia('(orientation: portrait)')
  const overlayControls = touch && !portrait
  // The session holds which dialogs are up and reports each change here.
  const [{ tally, help }, setDialogs] = useState(NO_DIALOGS)
  // Start audio on the first gesture and honor the saved preference.
  const [sound] = useState(() => createSound(createSfx(),undefined,true))
  const [soundOn, setSoundOn] = useState(() => sound.enabled())
  useEffect(() => () => sound.dispose(), [sound])
  const [noCanvas, setNoCanvas] = useState(false)

  useLayoutEffect(() => {
    touchRef.current = touch
    sessionRef.current?.touchChanged()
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
      onDialogs: setDialogs,
    })
    if (!stop) setNoCanvas(true)
    return stop ?? undefined
  }, [id, sound])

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
      const viewHeight=touch&&portrait?SCREEN_W:SCREEN_H
      const s = Math.min(r.width / SCREEN_W, r.height / viewHeight)
      // Whole-number scales stay crisp; maximized and touch views fill instead.
      const scale = fill || s < 1 ? s : Math.floor(s)
      const w = Math.max(1, Math.floor(SCREEN_W * scale))
      const h = Math.max(1, Math.floor(viewHeight * scale))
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
  }, [fill,portrait,touch])

  /** Hand an input to the session, if there is one. */
  const send = (act: (s: Session) => void) => {
    const s = sessionRef.current
    if (s) act(s)
  }

  /** M or the phone's sound button. Runs inside the key press or tap, so audio may start. */
  const toggleSound = () => {
    send((s) => s.toggleSound())
    setSoundOn(sound.enabled())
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

  const openHelp = () => send((s) => s.openHelp())
  const closeHelp = () => {
    send((s) => s.closeHelp())
    focusRoot()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = sessionRef.current
    if (!s) return
    const lockGuard = !!document.pointerLockElement || performance.now() - unlockedAt.current < UNLOCK_GUARD_MS
    const act = routeKey({ screen: s.screen, helpOpen: s.helpOpen, tallyOpen: s.tallyOpen, lockGuard }, e.code, {
      ctrl: e.ctrlKey,
      alt: e.altKey,
      meta: e.metaKey,
      repeat: e.repeat,
    })
    if (act.kind === 'pass') return
    // Handled here: the browser and the window frame (Esc closes it) leave it alone.
    e.preventDefault()
    if (act.kind === 'swallow') return
    switch (act.kind) {
      case 'closeHelp':
        closeHelp()
        return
      case 'focusDialog':
        openDialog()?.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
        return
    }
    // A game key (no dialog is up): it may be the press that starts audio.
    sound.unlock()
    switch (act.kind) {
      case 'pause':
        s.pause()
        return
      case 'sound':
        toggleSound()
        return
      case 'help':
        s.openHelp()
        return
      case 'press':
        s.press()
        return
      case 'use':
        s.use()
        return
      case 'tool':
        s.pickTool(act.slot)
        return
      case 'hold':
        s.hold(act.code, true)
    }
  }
  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => send((s) => s.hold(e.code, false))

  const drag = useRef<{id:number;x:number}|null>(null)
  const onViewPointerMove = (e:PointerEvent<HTMLCanvasElement>)=>{
    const finger=drag.current
    if(!finger||e.pointerId!==finger.id)return
    sessionRef.current?.swipe((e.clientX-finger.x)*Math.PI/e.currentTarget.clientWidth)
    finger.x=e.clientX
  }
  const onViewPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = sessionRef.current
    if (!s) return
    // A tap starts the game or resumes it, and so does a left click, which in
    // play also fires. Other mouse buttons only resume.
    if (e.pointerType !== 'mouse') {
      s.press()
      drag.current={id:e.pointerId,x:e.clientX}
      return
    }
    if (e.button !== 0) return s.press(false)
    if (!s.fire('mouse', true)) return
    const canvas = e.currentTarget
    // A click always fires; when not yet locked it also asks for mouse look.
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
  const onViewPointerUp = (e:PointerEvent<HTMLCanvasElement>)=>{
    if(drag.current?.id===e.pointerId)drag.current=null
    if(e.pointerType==='mouse')send((s) => s.fire('mouse', false))
  }

  /** Touch controls: the session decides what each may do (on the title or retry screen any of them starts). */
  const controls: ControlHandlers = {
    pad: (forward, turn, run, fresh) => send((s) => s.move(forward, turn, run, fresh)),
    fire: (down) => send((s) => s.fire('touch', down)),
    use: () => send((s) => s.use()),
    tool: () => send((s) => s.nextTool()),
    focus: focusGame,
    sound: toggleSound,
  }

  const onRetry = () => {
    // Keep the keyboard on the game as the dialog's button goes away.
    focusRoot()
    send((s) => s.retry())
  }
  const onNext = () => {
    focusRoot()
    send((s) => s.next())
  }

  return (
    <div
      ref={rootRef}
      className={`slop${overlayControls ? ' slop--overlay' : ''}${narrow ? ' slop--narrow' : ''}${noCanvas ? ' slop--nocanvas' : ''}`}
      tabIndex={0}
      data-autofocus
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => send((s) => s.releaseKeys())}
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
          onPointerMove={onViewPointerMove}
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
