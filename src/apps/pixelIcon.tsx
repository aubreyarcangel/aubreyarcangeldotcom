import type { IconComponent } from './types.ts'

/**
 * Turns a 32x32 character grid into an icon: one filled path per colour,
 * one rect-run per row. '.' is transparent; every other character must be a
 * key of `palette`. Built once per icon, at module load.
 */
export function pixelIcon(
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
): IconComponent {
  const paths = new Map<string, string>()
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const c = row[x]
      let end = x + 1
      while (row[end] === c) end++
      if (c !== '.') {
        const run = end - x
        paths.set(c, `${paths.get(c) ?? ''}M${x} ${y}h${run}v1h-${run}z`)
      }
      x = end
    }
  })
  const layers = [...paths].map(([c, d]) => ({ d, fill: palette[c] }))
  const Icon: IconComponent = () => (
    <svg
      viewBox='0 0 32 32'
      width={32}
      height={32}
      shapeRendering='crispEdges'
      aria-hidden='true'
    >
      {layers.map(({ d, fill }) => (
        <path key={fill} d={d} fill={fill} />
      ))}
    </svg>
  )
  return Icon
}

/** Colours from the Windows 95 16-colour palette, plus brown and a skin tone. */
export const WIN95_PALETTE = {
  K: '#000000',
  W: '#ffffff',
  G: '#808080',
  S: '#c0c0c0',
  R: '#ff0000',
  M: '#800000',
  Y: '#ffff00',
  O: '#808000',
  B: '#0000ff',
  N: '#000080',
  C: '#00ffff',
  H: '#804000',
  F: '#ffcc99',
} as const
