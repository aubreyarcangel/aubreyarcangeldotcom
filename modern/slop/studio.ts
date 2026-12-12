import { aimTargets } from './tools.ts'
import { readLog, nearby, hint, broadcast } from './log.ts'
import { failure, floors } from './universe.ts'
import { units, collectible, gear, names, accents, toolColors } from './atlas.ts'
import { isShown, isDisguised } from './presence.ts'
import type { Game, Actor, Entity } from './rules.ts'
import type { ViewExtras } from './render.ts'
type C = CanvasRenderingContext2D
const mint = '#64ffe4',
  ice = '#eafaff',
  orange = '#ff8d3e'
export function label(
  c: C,
  s: string,
  x: number,
  y: number,
  size: number,
  color = ice,
  align: CanvasTextAlign = 'center',
  width = 950,
) {
  c.fillStyle = color
  c.textAlign = align
  c.font = 'bold ' + size + 'px monospace'
  c.fillText(s, x, y, width)
}
export function glow(c: C, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function ring(c: C, r: number, color: string, weight: number, aspect = 1) {
  c.strokeStyle = color
  c.lineWidth = weight
  c.beginPath()
  c.ellipse(0, 0, r, r * aspect, 0, 0, Math.PI * 2)
  c.stroke()
}
function sparks(c: C, t: number, n: number, color: string) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let j = 0; j < n; j++) {
    const p = (t + j * 0.618) % 1
    c.fillStyle = j % 3 ? color : '#ffffff'
    c.globalAlpha = 1 - p
    c.rotate(2.4)
    c.fillRect(0.1 + p * 0.64, 0, 0.08 * p, 0.012)
  }
  c.restore()
}
const loot: Record<string, string> = {
  tokens: 'TOKEN',
  tokens_drop: 'TOKEN',
  context: 'CTX +',
  compaction: 'ZIP',
  skill: 'SKILL',
  sandbox: 'SAFE',
  gpu: 'GPU',
  floppy: 'SAVE',
  tool_evals: 'EVALS',
  tool_verifier: 'VERIFY',
  approval: 'APPROVE',
  api: 'API',
}
function pickup(c: C, e: Entity, t: number) {
  const id = e.kind === 'key' ? e.key : e.item
  const color = e.kind === 'key' ? orange : id === 'gpu' ? '#fecd48' : id === 'context' ? '#70ff89' : mint
  ring(c, 0.17, color, 0.006, 0.26)
  c.translate(0, -0.19 + 0.025 * Math.sin(t * 3))
  glow(c, 0, 0, 0.29, color + '66')
  c.scale(0.001, 0.001)
  const art = id.startsWith('tool') ? gear[id === 'tool_evals' ? 2 : 3] : collectible(id)
  c.rotate(0.07 * Math.sin(t * 2))
  c.drawImage(art, -157, -177, 314, 314)
  if (e.kind === 'key' || id === 'gpu') label(c, loot[id], 0, -186, 49, ice)
}
function creature(c: C, a: Actor, t: number) {
  if (a.state === 'resolved' || isDisguised(a)) {
    c.scale(0.001, 0.001)
    c.fillStyle = '#0e382c'
    c.fillRect(-150, -60, 300, 70)
    label(c, '✓ MERGED', 0, -9, 50, mint)
    return
  }
  const i = names.indexOf(a.kind),
    color = accents[i]
  const attack = a.state === 'attack',
    pain = a.state === 'pain',
    dying = a.state === 'resolving'
  const float = i === 1 || i === 2 || i === 5
  const s = [0.77, 0.71, 0.69, 0.76, 0.9, 0.6, 1, 0.72][i]
  c.translate(0, -s * 0.5 - (float ? 0.14 + 0.039 * Math.sin(t * 4) : 0.02 * Math.abs(Math.sin(t * 7))))
  // A different warning pattern for each problem, at its position in the room.
  if (attack || a.alerted) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    const count = [3, 5, 2, 4, 7, 3, 8, 6][i]
    c.rotate(t * (i % 2 ? 1.4 : -1))
    c.strokeStyle = color
    c.lineWidth = attack ? 0.014 : 0.005
    c.globalAlpha = attack ? 0.94 : 0.58
    for (let n = 0; n < count; n++) {
      c.rotate((2 * Math.PI) / count)
      c.beginPath()
      c.arc(0, 0, s * (0.54 + 0.025 * Math.sin(t * 7)), 0, 3 / count)
      c.stroke()
    }
    c.restore()
  }
  if (attack || pain) glow(c, 0, 0, 0.76, pain ? '#ffffffbc' : '#ff3500d0')
  if (a.alerted && !dying) {
    c.save()
    c.scale(0.001, 0.001)
    const [name, bug, warning] = failure[i]
    const status =
      i === 7
        ? Math.sin(9 * t) > 0
          ? 'PASS'
          : 'FAIL'
        : i === 4
          ? 'THINKING  ' + Math.floor(t * 420) + ' TOK'
          : attack
            ? warning
            : bug
    const y = -s * 505 - 57
    c.fillStyle = '#030b18df'
    c.fillRect(-326, y - 100, 652, 132)
    label(c, name, 0, y - 46, 57, color, 'center', 614)
    label(c, status, 0, y + 11, 44, ice, 'center', 614)
    c.restore()
  }
  c.rotate(pain ? -0.16 : i === 2 ? t * 1.5 : Math.sin(t * (a.state === 'walk' ? 12 : 3)) * 0.052)
  if (dying) {
    const p = (a.frame + 1) / 4
    sparks(c, t * 2, 44, mint)
    for (let j = 0; j < 16; j++) {
      c.globalAlpha = 1 - p
      const h = units[i].height / 16
      c.drawImage(units[i], 0, h * j, h * 16, h, -s / 2 + Math.sin(j * 21) * p * 0.45, (j / 16 - 0.5) * s, s, s / 16)
    }
  } else {
    const size = s * (attack ? 1.12 : 1)
    c.drawImage(units[i], -size / 2, -size / 2, size, size)
    if (i === 1 || i === 7) {
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha = 0.48
      for (let j = 0; j < 6; j++) {
        const y = (j * 0.17 + t * 1.2) % 1
        c.drawImage(
          units[i],
          0,
          y * 376,
          384,
          7,
          -size * 0.5 + 0.045 * Math.sin(j + t * 16),
          (y - 0.5) * size,
          size,
          size * 0.02,
        )
      }
      c.globalAlpha = 1
    }
    if (i === 0 || i === 5 || i === 6) {
      c.save()
      c.scale(0.001, 0.001)
      const lines =
        i === 0 ? ['TODO', 'nil', 'FIXME'] : i === 5 ? ['fork()', 'await', 'fork()'] : ['v1.old', 'v2.old', 'v3.old']
      for (let j = 0; j < 3; j++) {
        const phase = (t * 0.68 + j / 3) % 1
        c.globalAlpha = 1 - phase
        label(c, lines[j], (j % 2 ? -1 : 1) * (180 + phase * 145), 164 - phase * 396, 40, color)
      }
      c.restore()
    }
    if (i === 7) {
      glow(c, Math.sin(t * 9) > 0 ? -0.15 : 0.15, 0, 0.41, Math.sin(t * 9) > 0 ? '#39ff7b7a' : '#ff343482')
    }
    if (pain || attack) sparks(c, t * 3, 17, color)
    if (attack || a.alerted) {
      c.globalCompositeOperation = 'lighter'
      glow(c, 0, 0, 0.22, color + (attack ? 'ef' : '57'))
    }
  }
}
function environment(c: C, g: Game, z: Float64Array, t: number) {
  const p = g.player,
    dx = Math.cos(p.angle),
    dy = Math.sin(p.angle)
  const list: (Actor | Entity)[] = [...g.actors.filter(isShown), ...g.entities.filter((e) => e.active)]
  const order = list.map((a) => ({
    a,
    depth: (a.x - p.x) * dx + (a.y - p.y) * dy,
    side: (a.y - p.y) * dx - (a.x - p.x) * dy,
  }))
  order.sort((a, b) => b.depth - a.depth)
  for (const { a, depth, side } of order) {
    if (depth < 0.12 || Math.abs(side) > depth * 0.66 + 0.7) continue
    const u = 480 / 0.66 / depth,
      x = 480 + side * u,
      y = 300 + u * 0.5
    const ratio = z.length / 960
    const lo = Math.max(0, Math.floor((x - u * 0.72) * ratio)),
      hi = Math.min(z.length, Math.ceil((x + u * 0.72) * ratio))
    c.save()
    c.beginPath()
    let visible = false
    for (let j = lo; j < hi;) {
      if (z[j] < depth) {
        j++
        continue
      }
      const start = j++
      while (j < hi && z[j] >= depth) j++
      c.rect(start / ratio, -180, (j - start) / ratio, 960)
      visible = true
    }
    if (!visible) {
      c.restore()
      continue
    }
    c.clip()
    c.translate(x, y)
    c.scale(u, u)
    c.fillStyle = '#000b'
    c.beginPath()
    c.ellipse(0, 0, 0.34, 0.065, 0, 0, 7)
    c.fill()
    if ('state' in a) creature(c, a, t + a.x * 0.1)
    else pickup(c, a, t)
    c.restore()
  }
}
function tool(c: C, g: Game, v: ViewExtras, t: number, pad: number, solid = false) {
  const i = v.hud.activeTool,
    color = toolColors[i],
    frame = g.player.toolFrame
  const firing = frame === 1
  const x = 558 + (v.toolBob?.x || 0) * 3,
    y = 348 + (v.toolBob?.y || 0) * 3 + Math.sin(t * 2) * 3
  c.save()
  c.translate(x, y)
  if (frame >= 0) {
    c.translate(16, 14)
    c.rotate(-0.08)
  }
  glow(c, 70, 70, 145, color + '41')
  if (!solid) c.drawImage(gear[i], 0, pad * 0.65, 385 + pad * 0.52, 385 + pad * 0.52)
  if (firing) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    c.strokeStyle = color
    c.lineWidth = 5
    c.shadowBlur = 22
    c.shadowColor = color
    c.beginPath()
    const tx = 480 - x,
      ty = 300 - y
    c.moveTo(65, 42 + pad * 0.65)
    c.lineTo(tx, ty)
    if (i === 0) {
      c.lineTo(tx - 133, ty)
      c.lineTo(tx + 133, ty)
      c.lineTo(108, 50 + pad * 0.65)
    } else if (i === 1) {
      for (const [dx, dy] of [
        [-79, 0],
        [-22, 0],
        [-9, 18],
        [4, -45],
        [14, 10],
        [22, 0],
        [77, 0],
      ])
        c.lineTo(tx + dx, ty + dy)
    } else if (i === 2) {
      for (let n = -2; n <= 2; n++) {
        c.moveTo(tx - 72, ty + n * 32)
        c.lineTo(tx + 72, ty + n * 32)
        c.moveTo(tx + n * 32, ty - 72)
        c.lineTo(tx + n * 32, ty + 72)
      }
    } else {
      for (let n = 0; n < 11; n++) {
        const a = t * 3 + n * 2.51
        c.lineTo(tx + Math.cos(a) * 98, ty + Math.sin(a) * 98)
      }
    }
    c.stroke()
    c.lineWidth = 3
    c.strokeStyle = ice
    c.stroke()
    glow(c, 44, 42 + pad * 0.65, 108, color)
    c.translate(480 - x, 300 - y)
    c.scale(140, 140)
    sparks(c, t * 8, 26, color)
    c.restore()
  }
  c.restore()
  c.save()
  c.translate(480, 300)
  if (frame >= 0) {
    c.fillStyle = '#02101cee'
    c.fillRect(-113, 80, 226, 30)
    label(
      c,
      ['LINT  /  SCANNING', 'ASSERT  /  RUNNING', 'EVAL  /  SAMPLING', 'PROOF  /  CHECKING'][i],
      0,
      101,
      17,
      color,
    )
  }
  ring(c, 12, color + '99', 1.6)
  c.fillStyle = ice
  for (let j = 0; j < 4; j++) {
    c.rotate(Math.PI / 2)
    c.fillRect(9, -1, 8, 2)
  }
  c.fillRect(-1.5, -1.5, 3, 3)
  c.restore()
}
function hud(c: C, v: ViewExtras, pad: number) {
  const h = v.hud
  c.save()
  c.translate(0, -pad)
  const fade = c.createLinearGradient(0, 0, 0, 600 + pad * 2)
  fade.addColorStop(0, '#010919eb')
  fade.addColorStop(0.18, '#01142600')
  fade.addColorStop(0.74, '#04091800')
  fade.addColorStop(1, '#030914fe')
  c.fillStyle = fade
  c.fillRect(0, 0, 960, 600 + pad * 2)
  label(
    c,
    '0' + h.floor + '   /   ' + ['THE HARNESS', 'SOFTWARE FACTORY', 'PRODUCTION'][h.floor - 1],
    25,
    36,
    19,
    mint,
    'left',
  )
  label(
    c,
    'GPU ' + h.gpus + '/' + h.gpusTotal + '   $' + (h.costCents / 100).toFixed(2) + '   ' + h.score + ' PTS',
    892,
    36,
    18,
    ice,
    'right',
  )
  label(
    c,
    [
      h.keys.api ? 'API' : '',
      h.keys.approval ? 'APPROVED' : '',
      h.powerups.skill ? 'SKILL' : '',
      h.powerups.sandbox ? 'SANDBOX' : '',
    ]
      .filter(Boolean)
      .join('  '),
    25,
    64,
    16,
    orange,
    'left',
  )
  if (h.message) label(c, h.message, 480, 91, 22, '#ffe7a9')
  c.translate(0, pad * 2)
  const color = h.context < 25 ? '#ff5050' : mint
  c.drawImage(units[8], 16, 516, 75, 75)
  label(c, 'CONTEXT   ' + h.context + '%', 100, 548, 19, ice, 'left')
  for (let j = 0; j < 20; j++) {
    c.fillStyle = j * 5 < h.context ? color : '#324452'
    c.fillRect(100 + j * 10, 561, 8, 10)
  }
  label(c, h.toolName, 844, 550, 22, ice, 'right')
  label(c, 'TOKENS', 844, 573, 15, toolColors[h.activeTool], 'right')
  label(c, String(h.tokens), 899, 571, 45, ice, 'center', 75)
  for (let j = 0; j < 4; j++) {
    c.fillStyle = j === h.activeTool ? mint : h.ownedTools[j] ? '#eee' : '#495463'
    c.fillRect(718 + j * 17, 566, 13, 5)
  }
  if (h.partnerLine) {
    c.fillStyle = '#071527da'
    c.fillRect(310, 532, 380, 44)
    label(c, h.partnerLine, 500, 560, 18, mint, 'center', 360)
  }
  c.restore()
}
export function compose(c: C, g: Game, v: ViewExtras, z: Float64Array, paused: boolean, solid = false) {
  const t = g.tic / 70
  const pad = ((960 * c.canvas.height) / c.canvas.width - 600) / 2
  c.save()
  c.scale(c.canvas.width / 960, c.canvas.width / 960)
  c.translate(0, pad)
  const floor = floors[v.hud.floor - 1]
  // A flickering warning wash and drifting dust build toward Production.
  if (v.hud.floor > 1) glow(c, 480, 45, 470, floor.color + (v.hud.floor === 3 && Math.sin(t * 4) > 0 ? '66' : '25'))
  for (let j = 0; j < 43; j++) {
    const x = (j * 647 + Math.sin(t + j) * 18) % 960
    const y = ((j * 479 - t * 19 + 96000) % 960) - 180
    c.fillStyle = floor.color + '80'
    c.fillRect(x, y, 1 + (j % 2), 1 + (j % 2))
  }
  if (!solid) environment(c, g, z, t)
  const edge = c.createRadialGradient(480, 300, 152, 480, 300, 560)
  edge.addColorStop(0, '#020a1400')
  edge.addColorStop(1, v.hurtFlash ? '#ef2600af' : v.pickupFlash ? '#ffd14080' : '#02071cb0')
  c.fillStyle = edge
  c.fillRect(0, -pad, 960, 600 + 2 * pad)
  tool(c, g, v, t, pad, solid)
  hud(c, v, pad)
  if (solid) {
    const target = aimTargets(g)[0]
    if (target && target.ahead < 9) {
      const id = names.indexOf(target.actor.kind)
      c.fillStyle = '#041123dd'
      c.fillRect(313, 112 - pad, 334, 47)
      label(c, failure[id][0], 480, 133 - pad, 19, accents[id])
      label(c, failure[id][1], 480, 151 - pad, 14, ice)
    }
  }
  const file = readLog(g)
  if (file) {
    c.fillStyle = '#05111af5'
    c.fillRect(158, 136, 644, 135)
    c.fillStyle = floor.color
    c.fillRect(158, 136, 5, 135)
    label(c, file[0], 480, 171, 20, floor.color)
    label(c, file[1], 480, 212, 23, ice, 'center', 605)
    label(c, file[2], 480, 244, 23, ice, 'center', 605)
  } else if (nearby(g)) {
    c.fillStyle = '#031220ea'
    c.fillRect(315, 340, 330, 40)
    label(
      c,
      matchMedia('(pointer:coarse)').matches ? 'USE  /  READ INCIDENT' : '[E]  READ INCIDENT',
      480,
      367,
      20,
      mint,
    )
  }
  const direction = hint(g)
  if (direction) {
    c.fillStyle = '#07131cee'
    c.fillRect(181, 459, 598, 39)
    label(c, direction, 480, 486, 18, '#ffca52', 'center', 555)
  }
  const line = broadcast(g)
  if ((line || t < 6) && !v.hud.message && !file) {
    const words = floor.notice.split('. ')
    const subtitle = t < 2.7 ? words[0] + '.' : words.slice(1).join('. ')
    c.fillStyle = '#051120ee'
    c.fillRect(144, 69 - pad, 672, 42)
    label(c, 'PA  /  ' + (line || subtitle), 480, 96 - pad, 19, floor.color, 'center', 644)
  }
  if (paused) {
    c.fillStyle = '#040b1cc7'
    c.fillRect(0, -pad, 960, 600 + 2 * pad)
    label(c, 'PAUSED', 480, 298, 58)
    label(c, 'TAP OR PRESS A KEY TO RESUME', 480, 350, 19, mint)
  }
  c.restore()
}
