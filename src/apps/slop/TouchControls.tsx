import { useRef } from 'react'
import type { PointerEvent } from 'react'
import { MSG } from './common.ts'

/** Pad travel (0..1 of its radius) ignored around the middle. */
const PAD_DEAD = 0.15
/** Holding the pad this far out (0..1 of its radius) runs. */
const PAD_RUN = 0.92

export interface ControlHandlers {
  /** Analog pad: forward and turn, each -1..1, whether it is pushed far enough to run, and whether this is a new touch. */
  pad: (forward: number, turn: number, run: boolean, fresh: boolean) => void
  fire: (down: boolean) => void
  use: () => void
  /** Pick the next owned tool. */
  tool: () => void
  focus: () => void
  /** Flip sound on or off (same as M). */
  sound: () => void
}

/** Thumb pad (move / turn, run at the edge) on the left; CHECK, USE and TOOL on the right. Multi-touch. */
export function TouchControls({ on, soundOn }: { on: ControlHandlers; soundOn: boolean }) {
  const padRef = useRef<HTMLDivElement>(null)
  const nubRef = useRef<HTMLDivElement>(null)
  /** The touch steering the pad. */
  const padPointer = useRef<number | null>(null)
  /** Every touch that went down on the pad and has not been seen to lift; a dropped lift leaves its id here, harmlessly. */
  const padDown = useRef(new Set<number>())
  /** The touch holding each button, by label. */
  const buttonPointer = useRef(new Map<string, number>())
  /** CHECK's touches not seen to lift, as padDown is for the pad. */
  const fireDown = useRef(new Set<number>())

  const setPad = (forward: number, turn: number, run: boolean, nx: number, ny: number, fresh = false) => {
    on.pad(forward, turn, run, fresh)
    if (nubRef.current) nubRef.current.style.transform = `translate(${nx}px, ${ny}px)`
    if (padRef.current) {
      if (run) padRef.current.dataset.run = ''
      else delete padRef.current.dataset.run
    }
  }
  const track = (e: PointerEvent<HTMLDivElement>, fresh = false) => {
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
    setPad(-axis(dy), axis(dx), m >= PAD_RUN, dx * radius * 0.55, dy * radius * 0.55, fresh)
  }
  const releasePad = (e: PointerEvent<HTMLDivElement>) => {
    padDown.current.delete(e.pointerId)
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

  /** A button. With `hold` (CHECK), touches are kept as on the pad, and one still down takes the button back when it moves. */
  const button = (label: string, cls: string, down: () => void, up: () => void, hold = false) => {
    const release = (e: PointerEvent<HTMLButtonElement>) => {
      if (hold) fireDown.current.delete(e.pointerId)
      // Only the touch holding the button lets it go, not another finger lifting off it.
      if (buttonPointer.current.get(label) !== e.pointerId) return
      buttonPointer.current.delete(label)
      delete e.currentTarget.dataset.down
      up()
    }
    return (
      <button
        type='button'
        tabIndex={-1}
        className={`slop-btn ${cls}`}
        onPointerDown={(e) => {
          // A new touch takes the button, as on the pad: a dropped lift must not hold it for good.
          capture(e)
          if (hold) fireDown.current.add(e.pointerId)
          buttonPointer.current.set(label, e.pointerId)
          e.currentTarget.dataset.down = ''
          down()
        }}
        onPointerMove={(e) => {
          if (!hold || !fireDown.current.has(e.pointerId) || buttonPointer.current.has(label)) return
          buttonPointer.current.set(label, e.pointerId)
          e.currentTarget.dataset.down = ''
          down()
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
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
          // A new touch always takes the pad. Phones can drop the lift of an earlier touch
          // (a second finger, a system gesture), and waiting for it would lock the pad for good.
          capture(e)
          padDown.current.add(e.pointerId)
          padPointer.current = e.pointerId
          track(e, true)
        }}
        onPointerMove={(e) => {
          // A touch still down takes the pad back when it moves, once the touch that took it over lifts.
          if (padPointer.current === null && padDown.current.has(e.pointerId)) padPointer.current = e.pointerId
          if (e.pointerId === padPointer.current) track(e)
        }}
        onPointerUp={releasePad}
        onPointerCancel={releasePad}
        onLostPointerCapture={releasePad}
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
          true,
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
