import { Button, RadioButton } from '@react95/core'
import { Computer2 } from '@react95/icons/Computer2'
import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { usePower } from '../power/context.ts'
import type { PowerRequest } from '../power/context.ts'
import '../power/power.css'
import { useWindows } from '../wm/context.ts'
import type { AppComponentProps, AppPropsMap } from './types.ts'

const CHOICES: { value: PowerRequest; label: string }[] = [
  { value: 'shutdown', label: 'Shut down the computer?' },
  { value: 'restart', label: 'Restart the computer?' },
  { value: 'dos', label: 'Restart the computer in MS-DOS mode?' },
  { value: 'align', label: 'Align the computer?' },
]

export function ShutDown({ close }: AppComponentProps<AppPropsMap['shutdown']>) {
  const { setRequest } = usePower()
  const { open } = useWindows()
  const [choice, setChoice] = useState<PowerRequest>('shutdown')

  const yes = () => {
    close()
    setRequest(choice)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    // Enter is "Yes" (the default button), except on the buttons themselves.
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      yes()
    }
  }

  return (
    <div className='shutdown' onKeyDown={onKeyDown}>
      <div className='shutdown-row'>
        <Computer2 variant='32x32_4' aria-hidden />
        <div className='shutdown-choices' role='radiogroup' aria-label='Shut Down'>
          <p>Are you sure you want to:</p>
          {CHOICES.map((c) => (
            <RadioButton
              key={c.value}
              name='power'
              value={c.value}
              checked={choice === c.value}
              onChange={() => setChoice(c.value)}
              data-autofocus={choice === c.value ? true : undefined}
            >
              {c.label}
            </RadioButton>
          ))}
        </div>
      </div>
      <div className='shutdown-buttons'>
        <Button onClick={yes}>Yes</Button>
        <Button onClick={close}>No</Button>
        <Button
          onClick={() =>
            open('error-dialog', {
              title: 'Help',
              kind: 'info',
              message: 'Help is not available. Have you tried restarting the computer?',
            })
          }
        >
          Help
        </Button>
      </div>
    </div>
  )
}
