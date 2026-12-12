import type { Game } from './rules.ts'

// Conservative visibility for the 3D passes. Mark neighbors too so corners,
// arms and props that extend outside their owning cell never pop at an edge.
export function sight(g: Game, mask: Uint8Array) {
  const { player: p, level: l } = g,
    n = l.size
  mask.fill(0)
  if (g.pushwall) {
    mask.fill(1)
    return
  }
  const c = Math.cos(p.angle),
    s = Math.sin(p.angle)
  for (let k = -96; k <= 96; k++) {
    const dx = c - s * k * 0.0085,
      dz = s + c * k * 0.0085
    let last = -1
    for (let j = 0; j <= 180; j++) {
      const i = Math.floor(p.x + dx * 0.1 * j) + n * Math.floor(p.y + dz * 0.1 * j)
      if (i === last) continue
      last = i
      if (mask[i] !== 2) {
        for (let z = -n; z <= n; z += n) for (let x = -1; x <= 1; x++) if (!mask[i + z + x]) mask[i + z + x] = 1
        mask[i] = 2
      }
      if (l.walls[i] || g.doors[l.doorAt[i]]?.steps === 0) break
    }
  }
}
