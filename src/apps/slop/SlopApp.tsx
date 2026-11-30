import { lazy, Suspense } from 'react'
import type { AppComponentProps, AppPropsMap } from '../types.ts'
import './SlopApp.css'

// The game (renderer, art, level) is its own chunk, fetched on first open.
const Slop = lazy(() => import('./Slop.tsx').then((m) => ({ default: m.Slop })))

export function SlopApp(props: AppComponentProps<AppPropsMap['slop']>) {
  return (
    <Suspense fallback={<div className='slop-loading'>Loading Slop 3D...</div>}>
      <Slop {...props} />
    </Suspense>
  )
}
