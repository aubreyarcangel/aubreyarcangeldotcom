import type { MouseEvent } from 'react'
import type { IconComponent } from '../apps/types.ts'

interface Props {
  icon: IconComponent
  label: string
  selected: boolean
  onSelect: () => void
  onOpen: () => void
  /** Label color: white on the desktop, black inside windows. */
  tone?: 'desktop' | 'window'
  title?: string
}

/** A desktop shortcut that is a real link, so middle-click, Tab/Enter and tap all work. */
export function IconLink({
  icon: Icon,
  label,
  href,
}: {
  icon: IconComponent
  label: string
  href: string
}) {
  return (
    <a
      className='icon-btn icon-btn--desktop'
      href={href}
      target='_blank'
      rel='noopener noreferrer'
    >
      <Icon variant='32x32_4' />
      <span className='icon-label'>{label}</span>
    </a>
  )
}

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches

/**
 * A desktop/Explorer icon. Mouse: click selects, double-click opens.
 * Touch: tap opens. Keyboard: Tab to focus, Enter/Space opens.
 */
export function IconButton({
  icon: Icon,
  label,
  selected,
  onSelect,
  onOpen,
  tone = 'window',
  title,
}: Props) {
  const onClick = (e: MouseEvent) => {
    // detail === 0 means the click came from the keyboard.
    if (e.detail === 0 || isCoarsePointer()) onOpen()
    else onSelect()
  }
  return (
    <button
      type='button'
      className={`icon-btn icon-btn--${tone}`}
      data-selected={selected || undefined}
      title={title}
      onClick={onClick}
      onDoubleClick={onOpen}
      onFocus={onSelect}
    >
      <Icon variant='32x32_4' />
      <span className='icon-label'>{label}</span>
    </button>
  )
}
