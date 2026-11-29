import { lazy, Suspense } from 'react'
import type { AppComponentProps, AppPropsMap } from '../types.ts'

// The game (renderer, art, level) is its own chunk, fetched on first open.
const Slop = lazy(() => import('./Slop.tsx').then((m) => ({ default: m.Slop })))

export function SlopApp(props: AppComponentProps<AppPropsMap['slop']>) {
  return (
    <Suspense
      fallback={
        <div
          style={{
            display: 'flex',
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 200,
            color: '#c0c0c0',
            background: '#000',
            fontFamily: 'monospace',
          }}
        >
          Loading Slop 3D...
        </div>
      }
    >
      <Slop {...props} />
    </Suspense>
  )
}
