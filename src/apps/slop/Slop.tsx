import { ModalEvents, useModal } from '@react95/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useWindows } from '../../wm/context.ts'
import { NARROW_QUERY } from '../../wm/placement.ts'
import type { AppComponentProps, AppPropsMap } from '../types.ts'
import { LEVEL1 } from './level1.ts'
import { createRenderer, SCREEN_H, SCREEN_W } from './render.ts'
import type { Overlay } from './render.ts'
import { idleInput, newGame, stepTic, takeTics } from './rules.ts'
import type { Clock, Game } from './rules.ts'
import './Slop.css'

/** Keys the game owns while focused (by `e.code`, so layouts don't matter). */
const GAME_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ShiftLeft',
  'ShiftRight',
  'Space',
  'KeyE',
  'KeyF',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
])
/** Phones turn slower than the keyboard. */
const TOUCH_TURN = 0.6
const PAD_DEAD = 0.15
/** Radians of turn per pixel of locked-mouse movement. */
const MOUSE_TURN = 0.0035

const clamp1 = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v)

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

/** Mutable game session: lives outside React state so input never re-renders. */
interface Session {
  game: Game
  clock: Clock
  keys: Set<string>
  pad: { forward: number; turn: number }
  useQueued: boolean
  mouseFire: boolean
  touchFire: boolean
  mouseTurn: number
  /** Hook for tool select (1-4) in a later slice. */
  tool: number
  /** Wake the loop, or redraw once if paused. */
  kick: () => void
}

/** Start again after the floor is done; otherwise press Use. */
function pressOrRestart(s: Session) {
  if (s.game.phase === 'complete') {
    s.game = newGame(LEVEL1)
    s.clock.acc = 0
  } else {
    s.useQueued = true
  }
  s.kick()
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

  useLayoutEffect(() => {
    touchRef.current = touch
    sessionRef.current?.kick()
  }, [touch])

  // Game loop, pause tracking, mouse look.
  useEffect(() => {
    const root = rootRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const renderer = createRenderer(ctx)
    const input = idleInput()
    const s: Session = {
      game: newGame(LEVEL1),
      clock: { acc: 0 },
      keys: new Set(),
      pad: { forward: 0, turn: 0 },
      useQueued: false,
      mouseFire: false,
      touchFire: false,
      mouseTurn: 0,
      tool: 0,
      kick: () => {},
    }
    sessionRef.current = s

    let focused = root.contains(document.activeElement)
    let modalActive = true
    let minimized = false
    let raf = 0
    let last = 0
    const paused = () => !focused || !modalActive || minimized || document.hidden

    const overlay = (): Overlay =>
      s.game.phase === 'complete'
        ? { kind: 'complete', touch: touchRef.current }
        : paused()
          ? { kind: 'paused', touch: touchRef.current }
          : { kind: 'none' }

    const frame = (now: number) => {
      raf = 0
      const dt = last ? now - last : 0
      last = now
      const g = s.game
      const n = g.phase === 'playing' ? takeTics(s.clock, dt) : 0
      const k = s.keys
      for (let i = 0; i < n; i++) {
        input.forward = clamp1(
          (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + s.pad.forward,
        )
        input.strafe = clamp1((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0))
        input.turn = clamp1((k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0) + s.pad.turn * TOUCH_TURN)
        input.run = k.has('ShiftLeft') || k.has('ShiftRight')
        input.fire = k.has('KeyF') || s.mouseFire || s.touchFire
        input.turnDelta = i === 0 ? s.mouseTurn : 0
        input.use = i === 0 && s.useQueued
        stepTic(g, input)
      }
      if (n > 0) {
        s.mouseTurn = 0
        s.useQueued = false
      }
      // Hook: sounds will consume these in a later slice.
      g.events.length = 0
      renderer.draw(g, overlay())
      if (!paused() && g.phase === 'playing') raf = requestAnimationFrame(frame)
    }

    s.kick = () => {
      if (raf) return
      if (paused()) {
        s.keys.clear()
        s.pad.forward = s.pad.turn = 0
        s.mouseFire = s.touchFire = false
        if (document.pointerLockElement === canvas) document.exitPointerLock()
        renderer.draw(s.game, overlay())
        return
      }
      last = 0
      raf = requestAnimationFrame(frame)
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
      if (document.pointerLockElement === canvas) s.mouseTurn += e.movementX * MOUSE_TURN
    }
    const onLockChange = () => {
      if (!document.pointerLockElement) unlockedAt.current = performance.now()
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
    if (!focused) root.focus({ preventScroll: true })
    s.kick()

    return () => {
      cancelAnimationFrame(raf)
      s.kick = () => {}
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
    }
  }, [subscribe, id])

  // Fit the 320x200 canvas to the stage, keeping its aspect.
  const fill = maximized || narrow || touch
  useEffect(() => {
    const stage = stageRef.current!
    const canvas = canvasRef.current!
    const fit = () => {
      const r = stage.getBoundingClientRect()
      const s = Math.min(r.width / SCREEN_W, r.height / SCREEN_H)
      // Whole-number scales stay crisp; maximised and touch views fill instead.
      const scale = fill || s < 1 ? s : Math.floor(s)
      canvas.style.width = `${Math.max(1, Math.floor(SCREEN_W * scale))}px`
      canvas.style.height = `${Math.max(1, Math.floor(SCREEN_H * scale))}px`
    }
    const ro = new ResizeObserver(fit)
    ro.observe(stage)
    fit()
    return () => ro.disconnect()
  }, [fill])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = sessionRef.current
    if (e.code === 'Escape') {
      // Esc releases mouse look; that same press must not close the window.
      if (document.pointerLockElement || performance.now() - unlockedAt.current < 300) e.preventDefault()
      return
    }
    // Modifier shortcuts (Ctrl+F, Cmd+W, ...) belong to the browser.
    if (!s || !GAME_CODES.has(e.code) || e.ctrlKey || e.altKey || e.metaKey) return
    e.preventDefault()
    if (e.code === 'Space' || e.code === 'KeyE') {
      if (!e.repeat) pressOrRestart(s)
      return
    }
    if (e.code.startsWith('Digit')) s.tool = Number(e.code.slice(5)) - 1
    s.keys.add(e.code)
  }
  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    sessionRef.current?.keys.delete(e.code)
  }

  const focusRoot = () => rootRef.current?.focus({ preventScroll: true })

  const onViewPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = sessionRef.current
    if (!s) return
    if (e.pointerType !== 'mouse') {
      if (s.game.phase === 'complete') pressOrRestart(s)
      return
    }
    if (e.button !== 0) return
    const canvas = e.currentTarget
    // A click always fires; when not yet locked it also asks for mouse look.
    s.mouseFire = true
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // Capture is optional; the release still clears fire when over the view.
    }
    if (document.pointerLockElement !== canvas && s.game.phase === 'playing') {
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

  const controls: ControlHandlers = {
    pad: (forward, turn) => {
      const s = sessionRef.current
      if (!s) return
      s.pad.forward = forward
      s.pad.turn = turn
      s.kick()
    },
    fire: (down) => {
      const s = sessionRef.current
      if (s) s.touchFire = down
    },
    use: () => {
      const s = sessionRef.current
      if (s) pressOrRestart(s)
    },
    focus: focusRoot,
  }

  return (
    <div
      ref={rootRef}
      className={`slop${overlayControls ? ' slop--overlay' : ''}${narrow ? ' slop--narrow' : ''}`}
      tabIndex={0}
      data-autofocus
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => sessionRef.current?.keys.clear()}
      onPointerDown={focusRoot}
      role='application'
      aria-label='Slop 3D. Arrow keys or W A S D move, Shift runs, F or click fires, Space or E opens doors and flips switches.'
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
      </div>
      {touch && <TouchControls on={controls} />}
    </div>
  )
}

interface ControlHandlers {
  /** Analogue pad: forward and turn, each -1..1. */
  pad: (forward: number, turn: number) => void
  fire: (down: boolean) => void
  use: () => void
  focus: () => void
}

/** Thumb pad (move / turn) on the left, FIRE and USE on the right. Multi-touch. */
function TouchControls({ on }: { on: ControlHandlers }) {
  const padRef = useRef<HTMLDivElement>(null)
  const nubRef = useRef<HTMLDivElement>(null)
  const padPointer = useRef<number | null>(null)

  const setPad = (forward: number, turn: number, nx: number, ny: number) => {
    on.pad(forward, turn)
    if (nubRef.current) nubRef.current.style.transform = `translate(${nx}px, ${ny}px)`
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
    setPad(-axis(dy), axis(dx), dx * radius * 0.55, dy * radius * 0.55)
  }
  const releasePad = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== padPointer.current) return
    padPointer.current = null
    setPad(0, 0, 0, 0)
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
          'FIRE',
          'slop-btn--fire',
          () => on.fire(true),
          () => on.fire(false),
        )}
        {button('USE', 'slop-btn--use', on.use, () => {})}
      </div>
    </div>
  )
}
