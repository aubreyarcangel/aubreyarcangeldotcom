import { Button } from '@react95/core'
import { Computer2 } from '@react95/icons/Computer2'
import type { AppComponentProps, AppPropsMap } from './types.ts'

export function SystemProperties({
  close,
}: AppComponentProps<AppPropsMap['system-properties']>) {
  return (
    <div className='dialog'>
      <div className='sysprops-tab'>General</div>
      <div className='sysprops'>
        <Computer2 variant='32x32_4' aria-hidden />
        <dl>
          <dt>System:</dt>
          <dd>Microsoft Windows 95</dd>
          <dt>Registered to:</dt>
          <dd>Aubrey Arcangel</dd>
          <dt>Computer:</dt>
          <dd>Pentium(r) 133</dd>
          <dd>16.0MB RAM</dd>
          <dd>GPUs: 0</dd>
          <dd>Modem: 28.8 kbps</dd>
          <dd>Context window: 640K</dd>
        </dl>
      </div>
      <Button className='dialog-ok' data-autofocus onClick={close}>
        OK
      </Button>
    </div>
  )
}
