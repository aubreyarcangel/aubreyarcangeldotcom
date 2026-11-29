import { Button, Tab, Tabs } from '@react95/core'
import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
  SCHEMES,
  WALLPAPERS,
  applyDisplay,
  useDisplay,
} from '../lib/display.ts'
import type { DisplaySettings } from '../lib/display.ts'
import type { AppComponentProps, AppPropsMap } from './types.ts'

/** A small monitor that draws the pending choice with the real CSS rules. */
function Monitor({ value }: { value: DisplaySettings }) {
  return (
    <div className='mon' aria-hidden>
      <div
        className='mon-screen'
        data-wp={value.wallpaper}
        data-scheme={value.scheme}
      >
        <div className='mon-icon'>
          <i />
          <span>My PC</span>
        </div>
        <div className='mon-win'>
          <div className='mon-title'>Active Window</div>
          <div className='mon-text'>
            Window Text <b>Selected</b>
          </div>
        </div>
        <div className='mon-task' />
      </div>
    </div>
  )
}

interface ListProps<T extends string> {
  label: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
}

/** A single-select list box: arrows, Home and End move the selection. */
function ListBox<T extends string>({
  label,
  options,
  value,
  onChange,
}: ListProps<T>) {
  const base = useId()
  const labelId = `${base}-label`
  const index = options.findIndex((o) => o.id === value)

  const onKeyDown = (e: KeyboardEvent) => {
    const step =
      e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : undefined
    let next: number | undefined
    if (step) next = Math.min(options.length - 1, Math.max(0, index + step))
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = options.length - 1
    if (next === undefined) return
    e.preventDefault()
    onChange(options[next].id)
    document.getElementById(`${base}-${next}`)?.scrollIntoView({
      block: 'nearest',
    })
  }

  return (
    <>
      <p className='dp-label' id={labelId}>
        {label}
      </p>
      <div
        className='dp-list'
        role='listbox'
        tabIndex={0}
        aria-labelledby={labelId}
        aria-activedescendant={`${base}-${index}`}
        onKeyDown={onKeyDown}
      >
        {options.map((o, i) => (
          <div
            key={o.id}
            id={`${base}-${i}`}
            role='option'
            className='dp-opt'
            aria-selected={o.id === value}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </div>
        ))}
      </div>
    </>
  )
}

export function DisplayProperties({
  close,
}: AppComponentProps<AppPropsMap['display-properties']>) {
  const applied = useDisplay()
  const [pending, setPending] = useState<DisplaySettings>(applied)
  const dirty =
    pending.wallpaper !== applied.wallpaper || pending.scheme !== applied.scheme

  const apply = () => applyDisplay(pending)
  const ok = () => {
    apply()
    close()
  }

  // Enter is OK (the window's own Enter handler would close without applying).
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.target instanceof HTMLButtonElement) return
    e.preventDefault()
    ok()
  }

  return (
    <div className='dp' onKeyDown={onKeyDown}>
      <Tabs defaultActiveTab='Background'>
        <Tab title='Background'>
          <div className='dp-body'>
            <Monitor value={pending} />
            <ListBox
              label='Wallpaper'
              options={WALLPAPERS}
              value={pending.wallpaper}
              onChange={(wallpaper) => setPending((p) => ({ ...p, wallpaper }))}
            />
          </div>
        </Tab>
        <Tab title='Appearance'>
          <div className='dp-body'>
            <Monitor value={pending} />
            <ListBox
              label='Scheme'
              options={SCHEMES}
              value={pending.scheme}
              onChange={(scheme) => setPending((p) => ({ ...p, scheme }))}
            />
          </div>
        </Tab>
      </Tabs>
      <div className='dp-buttons'>
        <Button data-autofocus onClick={ok}>
          OK
        </Button>
        <Button onClick={close}>Cancel</Button>
        <Button disabled={!dirty} onClick={apply}>
          Apply
        </Button>
      </div>
    </div>
  )
}
