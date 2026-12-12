import { Parts, pearl, ink, amber, steel, cyan, canvas, plaque } from './geometry.ts'
import type { Game } from './rules.ts'
import type { ViewExtras } from './render.ts'
import { toolColors } from './atlas.ts'
import { aimTargets } from './tools.ts'

export function instruments(b: Parts) {
  const display = canvas(512, 256)
  const strips = ['LINT  /  01', 'UNIT  /  02', 'EVAL  /  03', 'PROOF  /  04'].map((s, i) =>
    plaque(s, 'SLOP   •   ENG', toolColors[i]),
  )
  let last = -1,
    changed = -99,
    tick = -1
  return (g: Game, v: ViewExtras, t: number, portrait: boolean) => {
    const i = v.hud.activeTool,
      fire = g.player.toolFrame === 1
    if (i !== last || t < changed) {
      changed = last === -1 ? -1 : t
      last = i
      tick = -1
    }
    const lower = Math.max(0, 1 - (t - changed) * 3.5)
    const color = [amber, cyan, 0xc48aff, 0xffd04a][i]
    const body = [amber, pearl, 0x654a83, 0x353841][i]
    if (Math.floor(t * 14) !== tick) {
      tick = Math.floor(t * 14)
      const c = display
      c.fillStyle = '#01131d'
      c.fillRect(0, 0, 512, 256)
      c.fillStyle = '#1a3744'
      for (let k = 0; k < 512; k += 24) {
        c.fillRect(k, 0, 1, 256)
        c.fillRect(0, k, 512, 1)
      }
      const target = aimTargets(g)[0]
      c.fillStyle = toolColors[i]
      c.font = 'bold 48px monospace'
      c.fillText(['LINTER', 'UNIT TEST', 'EVALS', 'VERIFIER'][i], 20, 53)
      c.font = 'bold 34px monospace'
      c.fillText('TKN ' + v.hud.tokens, 352, 49)
      c.strokeStyle = c.fillStyle
      c.lineWidth = 6
      c.beginPath()
      for (let k = 0; k <= 480; k += 3) {
        const f = (k + 490 - ((tick * 11) % 490)) % 245
        const value =
          i === 0
            ? (Math.floor(k / 20) % 2) * 15
            : i === 1
              ? Math.exp(-(((f - 123) / 25) ** 2)) * Math.sin(f * 0.116) * 66
              : i === 2
                ? Math.sin(k * 0.036 + t * 4) * 36
                : Math.abs(f - 120) * 0.6 - 36
        c.lineTo(16 + k, 133 + value)
      }
      c.stroke()
      c.font = 'bold 38px monospace'
      c.fillText(fire ? '>> RUNNING' : target ? 'ISSUE DETECTED' : 'AWAITING INPUT', 18, 235)
      b.refresh(c.canvas)
    }
    const dx = (v.toolBob?.x ?? 0) * 0.002
    const dy = (v.toolBob?.y ?? 0) * -0.002
    b.group(
      0.218 + dx,
      -0.178 + dy + 0.005 * Math.sin(t * 2) - (portrait ? 0.11 : 0) - lower * 0.35,
      -0.665 + (fire ? 0.032 : 0),
      -0.45 + (fire ? 0.09 : 0) + lower * 0.48,
      0.56,
      -0.14 + lower * 0.27,
      0.74,
    )
    // Insulated wrist, articulated glove, grip and four curled fingers.
    b.rod(ink, 0.104, -0.14, 0.072, 0.159, -0.35, 0.28, 0.155)
    b.rod(amber, 0.112, -0.174, 0.11, 0.12, -0.209, 0.139, 0.166)
    b.put(b.soft, ink, 0.115, -0.089, 0.032, 0.091, 0.204, 0.143)
    b.put(b.soft, 0x253448, 0.167, -0.072, 0.024, 0.106, 0.175, 0.154)
    for (let j = 0; j < 4; j++) {
      b.put(b.soft, steel, 0.172, -0.018 - j * 0.032, -0.028, 0.096, 0.029, 0.094, 0.1, 0.2)
      b.put(b.soft, ink, 0.139, -0.018 - j * 0.032, -0.062, 0.071, 0.029, 0.057)
    }
    b.put(b.soft, 0x394d5e, 0.12, -0.051 + (fire ? -0.012 : 0), 0.105, 0.059, 0.113, 0.052, 0.25, -0.14, 0.56)
    b.put(b.soft, ink, 0, 0, -0.056, 0.312, 0.201, 0.272)
    b.put(b.soft, body, 0, 0, 0.024, 0.308, 0.197, 0.141)
    b.put(b.soft, body, 0, 0.045, -0.113, 0.308, 0.116, 0.156)
    b.put(b.box, amber, -0.156, 0.048, -0.087, 0.008, 0.083, 0.068)
    for (let j = 0; j < 6; j++) b.put(b.box, ink, -0.159, 0.046, -0.12 - j * 0.009, 0.01, 0.068, 0.005)
    b.put(b.box, steel, 0, 0.11, -0.029, 0.124, 0.012, 0.05)
    for (let j = 0; j < 6; j++) b.put(b.box, j < 4 ? ink : amber, -0.049 + 0.019 * j, 0.12, -0.031, 0.013, 0.012, 0.035)
    for (let j = 0; j < 3; j++)
      b.put(b.neon, j === 0 ? color : steel, -0.16, 0.063 - j * 0.022, 0.014, 0.01, 0.008, 0.05)
    b.put(b.soft, ink, -0.015, 0.017, 0.098, 0.24, 0.135, 0.028)
    b.card(display.canvas, -0.015, 0.017, 0.113, 0.211, 0.109)
    b.card(strips[i], -0.069, -0.069, 0.096, 0.112, 0.029)
    for (let j = 0; j < 4; j++) {
      b.put(b.box, ink, 0.012 + j * 0.026, -0.066, 0.097, 0.022, 0.018, 0.009)
      b.put(b.neon, j === i ? color : steel, 0.012 + j * 0.026, -0.067, 0.104, 0.014, 0.008, 0.004)
    }
    for (const side of [-1, 1]) {
      b.put(b.soft, ink, 0.145 * side, 0, 0.032, 0.027, 0.212, 0.142)
      for (let k = 0; k < 5; k++) b.put(b.box, steel, side * 0.159, 0.025 - k * 0.015, 0.03, 0.006, 0.006, 0.077)
      b.put(b.pipe, ink, 0.122 * side, 0.098, -0.044, 0.025, 0.035, 0.025)
      b.put(b.neon, color, 0.122 * side, 0.119, -0.044, 0.023, 0.006, 0.023)
    }
    if (i === 0) {
      b.put(b.soft, amber, 0, 0.098, -0.167, 0.427, 0.081, 0.13)
      b.put(b.box, ink, 0, 0.118, -0.096, 0.39, 0.034, 0.012)
      b.put(b.neon, color, 0.161 * Math.sin(t * 6), 0.118, -0.086, 0.053, 0.011, 0.009)
    } else if (i === 1) {
      for (const s of [-1, 1]) {
        b.put(b.pipe, ink, 0.079 * s, 0.108, -0.158, 0.048, 0.11, 0.048, 0.87)
        b.put(b.pipe, amber, 0.079 * s, 0.143, -0.198, 0.041, 0.02, 0.041, 0.87)
        b.put(b.pipe, steel, 0.079 * s, 0.18, -0.24, 0.017, 0.1, 0.017, 0.87)
      }
      for (let n = 0; n < 6; n++) b.put(b.box, steel, 0.121, 0.061 - 0.016 * n, 0.099, 0.015, 0.008, 0.007)
    } else if (i === 2) {
      for (let j = 0; j < 3; j++) {
        b.put(b.soft, ink, (j - 1) * 0.1, 0.129, -0.091, 0.096, 0.077, 0.088)
        for (let k = 0; k < 6; k++)
          b.put(
            b.neon,
            color,
            (j - 1) * 0.1 - 0.034 + k * 0.013,
            0.12,
            -0.044,
            0.008,
            0.01 + 0.043 * Math.abs(Math.sin(t * 4 + k + j)),
            0.004,
          )
      }
    } else {
      b.put(b.pipe, amber, 0, 0.095, -0.082, 0.157, 0.026, 0.157)
      b.put(b.hoop, 0xffad29, 0, 0.196, -0.082, 0.172, 0.172, 0.086, 0, t * 2)
      b.put(b.hoop, 0xffd151, 0, 0.196, -0.082, 0.203, 0.203, 0.086, t, 0, 0.6)
      b.put(b.neon, color, 0, 0.196, -0.082, 0.064, 0.064, 0.064, t, t, 0.66)
    }
    b.pop()
  }
}
