import { useState } from 'react'
import { RecycleFile } from '@react95/icons/RecycleFile'
import { useWindows } from '../wm/context.ts'

const ITEMS: {
  name: string
  from: string
  size: string
  type: string
  app?: 'garbage-worm'
}[] = [
  {
    name: 'prompt_final_v2_REAL.txt',
    from: 'C:\\My Documents',
    size: '2 KB',
    type: 'Text Document',
  },
  {
    name: 'agi_timeline_2023.xls',
    from: 'C:\\Desktop',
    size: '48 KB',
    type: 'Microsoft Excel Worksheet',
  },
  {
    name: 'langchain_wrapper_wrapper.py',
    from: 'C:\\WEIGHTS',
    size: '14 KB',
    type: 'Python File',
  },
  {
    name: 'garbage',
    from: 'C:\\GIBSON',
    size: '3 KB',
    type: 'File',
    app: 'garbage-worm',
  },
]

export function RecycleBin() {
  const { open } = useWindows()
  const [selected, setSelected] = useState<string>()
  const openItem = (item: (typeof ITEMS)[number]) => {
    if (item.app) {
      open(item.app)
      return
    }
    open('error-dialog', {
      message: 'Cannot open file: it is in the Recycle Bin for a reason.',
    })
  }

  return (
    <div className='explorer' data-autofocus tabIndex={-1}>
      <div className='pane'>
        <table className='details'>
          <thead>
            <tr>
              <th>Name</th>
              <th>Original Location</th>
              <th>Size</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            {ITEMS.map((item) => (
              <tr
                key={item.name}
                data-selected={selected === item.name || undefined}
                onClick={() => setSelected(item.name)}
                onDoubleClick={() => openItem(item)}
              >
                <td>
                  <button
                    type='button'
                    className='details-name'
                    onFocus={() => setSelected(item.name)}
                    onClick={(e) => {
                      if (e.detail === 0 || window.matchMedia('(pointer: coarse)').matches)
                        openItem(item)
                    }}
                  >
                    <RecycleFile variant='32x32_4' width={16} height={16} aria-hidden />
                    {item.name}
                  </button>
                </td>
                <td>{item.from}</td>
                <td>{item.size}</td>
                <td>{item.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className='statusbar'>
        <span>{ITEMS.length} object(s)</span>
      </div>
    </div>
  )
}
