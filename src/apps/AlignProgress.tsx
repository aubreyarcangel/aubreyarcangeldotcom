import { ProgressBar } from '@react95/core'
import { useEffect, useState } from 'react'
import '../power/power.css'
import { useWindows } from '../wm/context.ts'
import type { AppComponentProps, AppPropsMap } from './types.ts'

const DURATION_MS = 2000
const STEP_MS = 100

export function AlignProgress({ close }: AppComponentProps<AppPropsMap['align']>) {
  const { open } = useWindows()
  const [percent, setPercent] = useState(0)

  useEffect(() => {
    let elapsed = 0
    const id = window.setInterval(() => {
      elapsed += STEP_MS
      setPercent(Math.min(100, Math.round((elapsed / DURATION_MS) * 100)))
      if (elapsed >= DURATION_MS) {
        window.clearInterval(id)
        close()
        open('error-dialog', {
          message:
            'Alignment could not be verified. The computer says it is aligned. That is what a misaligned computer would say.',
        })
      }
    }, STEP_MS)
    return () => window.clearInterval(id)
  }, [close, open])

  return (
    <div className='align' data-autofocus tabIndex={-1}>
      <span>Aligning…</span>
      <ProgressBar width='100%' percent={percent} />
    </div>
  )
}
