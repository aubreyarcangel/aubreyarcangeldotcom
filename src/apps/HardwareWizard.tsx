import { Button } from '@react95/core'
import { useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { LINKEDIN_URL } from '../fs.ts'
import { track } from '../lib/analytics.ts'
import { appName } from '../lib/appNames.ts'
import { useWindows } from '../wm/context.ts'
import { TASKBAR_H } from '../wm/placement.ts'
import { HumanHardwareIcon } from './HardwareWizardIcon.tsx'
import type { AppComponentProps, AppPropsMap } from './types.ts'
import './HardwareWizard.css'

/**
 * Shown to visitors who scan an event QR code (see lib/eventRef.ts): one step,
 * one real link to LinkedIn, and a way out to the normal desktop.
 */
export function HardwareWizard({
  id,
  props,
  close,
}: AppComponentProps<AppPropsMap['hardware-wizard']>) {
  const { setGeom } = useWindows()
  const ref = useRef<HTMLDivElement>(null)

  // Dialogs open at a guessed height; center this one on its real height.
  useLayoutEffect(() => {
    const center = () => {
      const win = ref.current?.closest<HTMLElement>('.win')
      if (!win) return
      const r = win.getBoundingClientRect()
      const vh = window.innerHeight - TASKBAR_H
      setGeom(id, {
        x: Math.max(0, (window.innerWidth - r.width) / 2),
        y: Math.max(0, (vh - r.height) / 2),
        w: r.width,
      })
    }
    center()
    let live = true
    document.fonts?.ready.then(() => live && center())
    return () => {
      live = false
    }
  }, [id, setGeom])

  // Enter on the link follows it; it must not reach the dialog's Enter-to-close.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.target instanceof HTMLAnchorElement) e.stopPropagation()
  }

  return (
    <div className='hw' ref={ref} onKeyDown={onKeyDown}>
      <div className='hw-top'>
        <div className='hw-art'>
          <HumanHardwareIcon />
        </div>
        <div className='hw-text'>
          <p>Windows has found new hardware:</p>
          <p className='hw-device'>Human ({props.event})</p>
          <p>No driver is available for this human. Install a connection instead?</p>
        </div>
      </div>
      <div className='hw-card'>
        <p className='hw-name'>Aubrey Arcangel</p>
        <p>Senior software engineer building AI systems</p>
        <p className='hw-where'>NYC area</p>
      </div>
      <Button
        as='a'
        className='hw-connect'
        href={LINKEDIN_URL}
        target='_blank'
        rel='noopener noreferrer'
        data-autofocus
        onClick={() => track('wizard_linkedin', { app_id: appName('hardware-wizard') })}
      >
        Connect on LinkedIn
      </Button>
      <div className='hw-footer'>
        <span className='hw-step'>Step 1 of 1</span>
        <Button className='hw-skip' onClick={close}>
          Skip to desktop
        </Button>
      </div>
    </div>
  )
}
