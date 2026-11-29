import { useEffect, useRef } from 'react'
import type { AppComponentProps, AppPropsMap } from './types.ts'

interface Star {
  x: number
  y: number
  z: number
}

const STARS = 420
const DEPTH = 1000
/** Input within this long after the screensaver starts is ignored, so the
 *  click or key that started it doesn't also dismiss it. */
const GRACE_MS = 600

const DISMISS_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const
const SWALLOW_AFTER = ['pointerup', 'mouseup', 'click', 'dblclick', 'touchend', 'keyup'] as const

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Screensaver({ close }: AppComponentProps<AppPropsMap['screensaver']>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Dismissal: any input closes it, and the input is eaten so it can't click
  // what's underneath.
  useEffect(() => {
    const startedAt = performance.now()
    let moved = 0
    let last: { x: number; y: number } | undefined
    let dismissed = false

    const swallow = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const dismiss = () => {
      if (dismissed) return
      dismissed = true
      // The matching mouseup/click/keyup arrives after we're unmounted;
      // keep eating those briefly.
      SWALLOW_AFTER.forEach((t) => window.addEventListener(t, swallow, true))
      window.setTimeout(
        () =>
          SWALLOW_AFTER.forEach((t) =>
            window.removeEventListener(t, swallow, true),
          ),
        400,
      )
      close()
    }
    const onInput = (e: Event) => {
      swallow(e)
      if (performance.now() - startedAt > GRACE_MS) dismiss()
    }
    const onMove = (e: PointerEvent) => {
      if (last) moved += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y)
      last = { x: e.clientX, y: e.clientY }
      if (moved > 24 && performance.now() - startedAt > GRACE_MS) dismiss()
    }
    DISMISS_EVENTS.forEach((t) =>
      window.addEventListener(t, onInput, { capture: true, passive: false }),
    )
    window.addEventListener('pointermove', onMove, true)
    return () => {
      DISMISS_EVENTS.forEach((t) =>
        window.removeEventListener(t, onInput, true),
      )
      window.removeEventListener('pointermove', onMove, true)
    }
  }, [close])

  // Starfield. The loop only runs while this component is mounted.
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = prefersReducedMotion()
    const stars: Star[] = Array.from({ length: STARS }, () => ({
      x: Math.random() * 2 - 1,
      y: Math.random() * 2 - 1,
      z: Math.random() * DEPTH,
    }))
    let w = 0
    let h = 0
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    let raf = 0
    const frame = (t: number) => {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, w, h)
      const cx = w / 2
      const cy = h / 2
      const scale = Math.max(w, h) / 2
      ctx.fillStyle = '#fff'
      for (const s of stars) {
        if (!still) {
          s.z -= 6
          if (s.z <= 1) {
            s.x = Math.random() * 2 - 1
            s.y = Math.random() * 2 - 1
            s.z = DEPTH
          }
        }
        const k = DEPTH / (s.z + 1) / 4
        const px = cx + s.x * scale * k
        const py = cy + s.y * scale * k
        const size = Math.min(3, 0.4 + (1 - s.z / DEPTH) * 2.6)
        ctx.globalAlpha = Math.min(1, 1.2 - s.z / DEPTH)
        ctx.fillRect(px, py, size, size)
      }
      ctx.globalAlpha = 1
      // "Latent Space" drifting across the field.
      ctx.fillStyle = '#9ad'
      ctx.font = '14px "Courier New", monospace'
      const tx = still ? w * 0.4 : ((t / 40) % (w + 200)) - 120
      const ty = still ? h * 0.5 : h / 2 + Math.sin(t / 1500) * (h / 4)
      ctx.fillText('Latent Space', tx, ty)
      if (!still) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <div className='screensaver' aria-hidden>
      <canvas ref={canvasRef} />
    </div>
  )
}
