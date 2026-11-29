import { Button } from '@react95/core'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { IconButton } from '../components/IconButton.tsx'
import { runAction } from '../actions.ts'
import { addressOf, resolvePath, root } from '../fs.ts'
import type { FsNode } from '../fs.ts'
import { useWindows } from '../wm/context.ts'
import type { AppComponentProps, AppPropsMap } from './types.ts'

export function Explorer({
  props,
  update,
}: AppComponentProps<AppPropsMap['explorer']>) {
  const { open } = useWindows()
  const rootRef = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<{ key: string; name?: string }>()

  const path = props.path
  const pathKey = path.join('/')
  const chain = resolvePath(path) ?? [root]
  const node = chain[chain.length - 1]
  const items = node.children ?? []
  const drive: FsNode | undefined = chain.find((n) => n.free)
  // Selection belongs to the folder it was made in.
  const selected = selection?.key === pathKey ? selection.name : undefined
  const selectedNode = items.find((n) => n.name === selected)
  const setSelected = (name?: string) => setSelection({ key: pathKey, name })

  const goTo = (next: string[]) => update({ path: next })
  const up = () => path.length > 0 && goTo(path.slice(0, -1))
  const openItem = (item: FsNode) => {
    if (item.children) goTo([...path, item.name])
    else if (item.open) runAction(item.open, open)
  }

  // After navigating, focus returns to the pane so Backspace keeps working.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true })
  }, [pathKey])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Backspace') {
      e.preventDefault()
      up()
    }
  }

  return (
    <div
      className='explorer'
      ref={rootRef}
      data-autofocus
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className='toolbar'>
        <Button disabled={path.length === 0} onClick={up} title='Up one level'>
          ↑ Up
        </Button>
        <label className='address'>
          <span>Address</span>
          <input readOnly value={addressOf(chain)} aria-label='Address' />
        </label>
      </div>
      <div className='pane' onClick={(e) => e.target === e.currentTarget && setSelected(undefined)}>
        <div className='icon-grid'>
          {items.map((item) => (
            <IconButton
              key={item.name}
              icon={item.icon}
              label={item.name}
              title={[item.type, item.size].filter(Boolean).join(', ')}
              selected={selected === item.name}
              onSelect={() => setSelected(item.name)}
              onOpen={() => openItem(item)}
            />
          ))}
        </div>
      </div>
      <div className='statusbar'>
        <span>{items.length} object(s)</span>
        {selectedNode?.hint && (
          <span className='status-hint'>{selectedNode.hint}</span>
        )}
        {selectedNode?.size && <span>{selectedNode.size}</span>}
        {drive?.free && !selectedNode?.hint && <span>{drive.free}</span>}
        {drive?.capacity && !selectedNode?.hint && (
          <span>Capacity: {drive.capacity}</span>
        )}
      </div>
    </div>
  )
}
