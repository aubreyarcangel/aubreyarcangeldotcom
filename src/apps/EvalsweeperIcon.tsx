import type { IconComponent } from './types.ts'

/** Original icon: a bevelled tile with a bug on it. */
export const EvalsweeperIcon: IconComponent = () => (
  <svg viewBox='0 0 32 32' width={32} height={32} aria-hidden='true'>
    <rect x='1' y='1' width='30' height='30' fill='#c0c0c0' />
    <path d='M1 1h30v2H3v28H1z' fill='#fff' />
    <path d='M31 31H1v-2h28V1h2z' fill='#808080' />
    <rect x='5' y='5' width='22' height='22' fill='#b8e0b8' stroke='#808080' />
    <text x='16' y='23' fontSize='17' textAnchor='middle'>
      🐛
    </text>
  </svg>
)
