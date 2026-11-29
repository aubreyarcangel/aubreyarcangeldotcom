import { Button } from '@react95/core'
import { InfoBubble } from '@react95/icons/InfoBubble'
import { User4 } from '@react95/icons/User4'
import type { AppComponentProps, AppPropsMap } from './types.ts'

export function ErrorDialog({
  props,
  close,
}: AppComponentProps<AppPropsMap['error-dialog']>) {
  return (
    <div className='dialog'>
      <div className='dialog-row'>
        {props.kind === 'info' ? (
          <InfoBubble variant='32x32_4' role='img' aria-label='Information' />
        ) : (
          <User4 variant='32x32_4' role='img' aria-label='Error' />
        )}
        <p className='dialog-message'>{props.message}</p>
      </div>
      <Button className='dialog-ok' data-autofocus onClick={close}>
        OK
      </Button>
    </div>
  )
}
