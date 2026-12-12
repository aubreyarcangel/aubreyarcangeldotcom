import { Parts, plaque, canvas, ink, steel, pearl, cyan, amber } from './geometry.ts'
import { isShown } from './presence.ts'
import type { Game } from './rules.ts'
const tau = Math.PI * 2
export function problems(b: Parts) {
  const error = plaque('>_<', 'UNCAUGHT SLOP', '#ff963c')
  const panic = plaque('!!!', 'AUTO MERGING', '#ff3030')
  const report = plaque('404', 'SOURCE NOT FOUND', '#dfa1ff')
  const loop = plaque('∞', 'RETRY()', '#65fff0')
  const receipt = canvas(128, 256)
  receipt.fillStyle = '#fbebcc'
  receipt.fillRect(0, 0, 128, 256)
  receipt.fillStyle = '#251d23'
  receipt.font = 'bold 22px monospace'
  receipt.fillText('TODO', 12, 30)
  for (let j = 0; j < 20; j++) receipt.fillRect(12, 44 + 9 * j, 42 + ((j * 23) % 60), 4)
  const signs = [
    'TOKEN',
    'CTX +',
    'COMPACT',
    'SKILL',
    'SAFE',
    'GPU',
    'SAVE',
    'EVALS',
    'VERIFY',
    'APPROVE',
    'API',
    'MERGED',
  ]
  const tags = signs.map((s, i) => plaque(s, i === 11 ? '✓ FILED' : 'SLOP SYSTEMS', i > 8 ? '#ffca52' : '#76ffea'))
  function bug(t: number, attack: boolean) {
    // Three offset pairs of feet. Alternate the diagonal support groups.
    const h = 0.34 + 0.025 * Math.sin(2 * t)
    for (const side of [-1, 1])
      for (let j = -1; j <= 1; j++) {
        const phase = t + ((side + j * 2) * Math.PI) / 2
        const x = side * (0.36 - 0.06 * Math.abs(j)),
          z = 0.26 * j + 0.061 * Math.cos(phase)
        const knee = h + 0.026 * Math.sin(phase),
          step = 0.04 + Math.max(0, Math.sin(phase)) * 0.1
        b.rod(steel, side * 0.12, h - 0.11, j * 0.1, x, knee, z, 0.085)
        b.put(b.ball, amber, x, knee, z, 0.109, 0.109, 0.109)
        b.rod(ink, x, knee, z, x * 1.29, step, z * 1.21, 0.062)
        b.rod(pearl, x, knee, z, x * 1.15, knee * 0.6, z * 1.1, 0.079)
        b.put(b.ball, ink, x * 1.29, step, z * 1.21, 0.092, 0.085, 0.106)
      }
    b.group(0, h + 0.139, attack ? 0.075 : 0, -0.08, Math.sin(t * 0.33) * 0.11, Math.sin(t) * 0.06)
    b.put(b.soft, pearl, 0, 0, 0, 0.54, 0.454, 0.409)
    b.put(b.soft, ink, 0, 0.014, 0.197, 0.48, 0.335, 0.099)
    b.card(attack ? panic : error, 0, 0.018, 0.25, 0.41, 0.256)
    b.put(b.mist, attack ? 0xff3020 : amber, 0, 0.012, 0.255, 0.64, 0.38, 1)
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        b.put(b.pipe, steel, side * 0.237, 0.194 - j * 0.18, 0.198, 0.016, 0.028, 0.016, Math.PI / 2)
        b.put(b.neon, amber, 0.133 + j * 0.024, -0.176, 0.208, 0.015, 0.009, 0.014)
      }
    b.put(b.box, steel, 0, -0.21, 0.198, 0.29, 0.044, 0.053)
    for (let j = 0; j < 5; j++) b.put(b.box, ink, 0.149, 0.227, 0.04 - j * 0.035, 0.14, 0.005, 0.012)
    for (const s of [-1, 1]) {
      b.put(b.pipe, steel, s * 0.28, 0, 0, 0.185, 0.062, 0.185, 0, 0, Math.PI / 2)
      b.put(b.pipe, amber, s * 0.316, 0, 0, 0.119, 0.024, 0.119, 0, 0, Math.PI / 2)
      b.rod(ink, s * 0.205, 0.15, 0, s * 0.33, 0.27, 0.025, 0.02)
      b.put(b.soft, ink, s * 0.346, 0.285, 0.025, 0.19, 0.132, 0.065, 0, -s * 0.35, -s * 0.21)
      b.card(s < 0 ? error : panic, s * 0.346, 0.287, 0.07, 0.172, 0.096, 0, -s * 0.35, -s * 0.21)
      for (let k = 0; k < 3; k++)
        b.put(
          b.hoop,
          [ink, amber, steel][k],
          s * (0.189 + 0.047 * k),
          -0.119,
          -0.024,
          0.4,
          0.49,
          0.225,
          0.09,
          k * 0.3,
          s * 0.33,
        )
    }
    b.group(0, -0.212, 0.237, 0.125 * Math.sin(t * 0.5))
    b.card(receipt.canvas, 0, -0.122, 0, 0.165, 0.25)
    b.card(receipt.canvas, 0, -0.27, 0.048, 0.165, 0.114, -1.07)
    b.pop()
    b.pop()
  }
  function ghost(t: number, attack: boolean) {
    const violet = attack ? 0xff3366 : 0xc477ff
    b.put(b.pipe, steel, 0, 0.093, 0, 0.38, 0.15, 0.38)
    for (let j = 0; j < 15; j++) {
      b.group(0, 0, 0, 0, (j * tau) / 15)
      b.put(b.box, ink, 0, 0.09, 0.183, 0.045, 0.126, 0.029)
      b.put(b.neon, 0xdd7aff, 0, 0.12, 0.201, 0.026, 0.019, 0.009)
      b.pop()
    }
    b.put(b.pipe, ink, 0, 0.176, 0, 0.288, 0.048, 0.288)
    b.put(b.neon, violet, 0, 0.206, 0, 0.15, 0.022, 0.15)
    b.group(0, 0.706 + 0.038 * Math.sin(t * 3), 0, 0, 0.36 * Math.sin(t * 1.4))
    for (let j = 0; j < 20; j++) {
      const y = (j - 10) * 0.025
      const w = 0.48 * Math.sqrt(Math.max(0.12, 1 - 15 * y * y))
      b.put(b.pipe, 0x662ea6, 0.016 * Math.sin(t * 8 + j), y, 0, w, 0.021, w * 0.86)
      if (j % 3 === 0) b.put(b.hoop, violet, 0, y, 0, w * 1.07, w * 0.92, 0.07, Math.PI / 2)
    }
    for (const side of [-1, 1])
      b.put(b.neon, 0xffefff, 0.086 * side, 0.029, 0.209, 0.061, 0.086, 0.021, 0, 0, side * 0.18)
    for (let j = -4; j <= 4; j++) b.put(b.neon, violet, 0.026 * j, -0.119 + j * j * 0.004, 0.193, 0.024, 0.018, 0.024)
    b.pop()
    b.put(b.mist, 0xcd69ff, 0, 0.64, 0.183, 0.86, 0.89, 1)
    b.put(b.mist, 0xa988ff, 0, 0.365, 0.085, 0.31, 0.62, 1)
    for (let j = 0; j < 3; j++) {
      const a = t * 1.2 + (j * tau) / 3
      b.group(
        0.365 * Math.cos(a),
        0.51 + 0.135 * Math.cos(a * 2),
        0.29 * Math.sin(a),
        0,
        -0.32 * Math.cos(a),
        0.23 * Math.sin(a),
      )
      b.put(b.box, 0x964aff, 0, 0, 0, 0.22, 0.24, 0.012)
      b.card(report, 0, 0.06, 0.011, 0.21, 0.096)
      for (let k = 0; k < 4; k++) b.put(b.neon, 0xf1ceff, 0, -0.019 - 0.024 * k, 0.012, 0.16 - k * 0.017, 0.009, 0.004)
      b.pop()
    }
  }
  function ouroboros(t: number, attack: boolean) {
    b.group(0, 0.59 + 0.04 * Math.sin(3 * t), 0, 0.22 * Math.sin(t), 0.38 * Math.cos(t), t * 1.6)
    for (let j = 0; j < 21; j++) {
      const a = (j * tau) / 21
      b.group(0.34 * Math.cos(a), 0.34 * Math.sin(a), 0.029 * Math.cos(3 * a + t), 0, 0, a)
      b.put(b.pipe, j % 2 ? ink : steel, 0, 0, 0, 0.152, 0.106, 0.152)
      b.put(b.pipe, pearl, 0, 0.018, 0, 0.163, 0.028, 0.163)
      b.put(b.neon, attack ? amber : cyan, 0, -0.02, 0.074, 0.068, 0.023, 0.017)
      if (!j) {
        b.put(b.soft, amber, 0, 0, 0.044, 0.228, 0.22, 0.195)
        b.card(loop, 0, 0, 0.145, 0.181, 0.151)
      }
      b.pop()
    }
    b.pop()
  }
  function shadow(x: number, z: number, size: number) {
    b.put(b.shade, 0x000000, x, 0.007, z, size * 1.54, size * 1.37, 1, -Math.PI / 2)
  }
  return (g: Game, t: number, mask: Uint8Array) => {
    const p = g.player
    function visible(x: number, z: number) {
      const dx = x - p.x,
        dz = z - p.y
      return (
        mask[Math.floor(x) + Math.floor(z) * g.level.size] &&
        dx * dx + dz * dz < 324 &&
        dx * Math.cos(p.angle) + dz * Math.sin(p.angle) > -0.35
      )
    }
    for (const a of g.actors) {
      if (!visible(a.x, a.y) || !isShown(a)) continue
      const down = a.state === 'resolved',
        crash = a.state === 'resolving',
        hit = a.state === 'pain'
      const attack = a.state === 'attack'
      shadow(a.x, a.y, down ? 0.36 : 0.69)
      b.group(a.x, 0, a.y, 0, Math.atan2(p.x - a.x, p.y - a.y), hit ? 0.13 : 0, crash ? 0.75 - a.frame * 0.22 : 1)
      if (down) b.card(tags[11], 0, 0.022, 0, 0.32, 0.156, -Math.PI / 2)
      else if (a.kind === 'slop') bug(t * (a.state === 'walk' ? 10 : 3), attack)
      else if (a.kind === 'loop') ouroboros(t, attack)
      else ghost(t, attack)
      if (attack || hit || crash) {
        for (let j = 0; j < 18; j++) {
          const angle = j * 2.4 + t,
            rad = 0.28 + ((j * 0.37 + t) % 1) * 0.38
          b.put(
            b.neon,
            crash ? cyan : amber,
            Math.cos(angle) * rad,
            0.51 + 0.44 * Math.sin(angle),
            Math.sin(angle) * rad,
            0.032,
            0.032,
            0.036,
            angle,
          )
        }
      }
      b.pop()
    }
    for (const e of g.entities) {
      if (!e.active || !visible(e.x, e.y)) continue
      const kind = e.kind === 'key' ? e.key : e.item
      const id = Math.max(
        0,
        [
          'tokens',
          'context',
          'compaction',
          'skill',
          'sandbox',
          'gpu',
          'floppy',
          'tool_evals',
          'tool_verifier',
          'approval',
          'api',
        ].indexOf(kind),
      )
      const accent = id === 0 || id > 8 ? 0xffb028 : cyan
      shadow(e.x, e.y, 0.38)
      b.group(e.x, 0.206 + 0.035 * Math.sin(t * 3 + e.x), e.y, 0, Math.atan2(p.x - e.x, p.y - e.y) + 0.28 * Math.sin(t))
      b.put(b.hoop, accent, 0, -0.12, 0, 0.37, 0.37, 0.14, Math.PI / 2)
      if (!id) {
        for (let j = 0; j < 4; j++) {
          b.put(b.pipe, 0xffa21e, 0, j * 0.052 - 0.09, 0, 0.23, 0.05, 0.23)
          b.put(b.pipe, 0xffd672, 0, j * 0.052 - 0.069, 0, 0.237, 0.012, 0.237)
        }
      } else {
        b.put(b.soft, ink, 0, 0, 0, 0.33, 0.21, 0.147)
        b.put(b.neon, accent, 0, 0, 0.073, 0.308, 0.176, 0.011)
        b.card(tags[id], 0, 0, 0.082, 0.284, 0.154)
        if (id === 5) for (const s of [-1, 1]) b.put(b.hoop, steel, s * 0.08, 0.116, 0, 0.128, 0.128, 0.1)
      }
      b.pop()
    }
  }
}
