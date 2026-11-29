import type { IconComponent } from './types.ts'

/** Original icon: an artist's palette with a brush across it. */
export const PaintIcon: IconComponent = () => (
  <svg viewBox='0 0 32 32' width={32} height={32} aria-hidden='true'>
    {/* Palette: a rounded board with a thumb hole. */}
    <path
      d='M15 4C7 4 2 9 2 16c0 6 5 11 12 11 3 0 4-1 4-3s-2-3-2-5 2-3 5-3h4c3 0 5-2 5-5 0-4-6-7-15-7z'
      fill='#e8c890'
      stroke='#000'
      strokeWidth='1.2'
    />
    <ellipse cx='11' cy='21' rx='2.2' ry='1.8' fill='#fff' stroke='#000' />
    <circle cx='8' cy='13' r='2.2' fill='#e00000' stroke='#600' strokeWidth='.6' />
    <circle cx='13' cy='9' r='2.2' fill='#f0e000' stroke='#660' strokeWidth='.6' />
    <circle cx='19' cy='8.5' r='2.2' fill='#00a000' stroke='#030' strokeWidth='.6' />
    <circle cx='24' cy='11' r='2.2' fill='#0030e0' stroke='#002' strokeWidth='.6' />
    {/* Brush: handle, ferrule and a loaded tip. */}
    <path d='M30 2 31 3 21 17 19 15z' fill='#8a4a1a' stroke='#000' strokeWidth='.8' />
    <path d='M19 15 21 17 19.5 19 17 16.5z' fill='#c0c0c0' stroke='#000' strokeWidth='.8' />
    <path d='M17 16.5 19.5 19C18 22 15 23 13 24c1-2 2-6 4-7.5z' fill='#e00000' stroke='#000' strokeWidth='.8' />
  </svg>
)
