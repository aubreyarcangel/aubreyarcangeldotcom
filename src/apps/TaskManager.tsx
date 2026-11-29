import { Button } from '@react95/core'
import { useEffect, useRef, useState } from 'react'
import { useWindows } from '../wm/context.ts'

interface Proc {
  key: number
  name: string
  status: 'Running' | 'Not responding' | 'Waiting'
  mem: string
}

const INITIAL: Omit<Proc, 'key'>[] = [
  { name: 'orchestrator.exe', status: 'Running', mem: '640 K' },
  { name: 'subagent_1.exe', status: 'Running', mem: '1,152 K' },
  { name: 'subagent_2.exe', status: 'Running', mem: '1,088 K' },
  { name: 'subagent_3.exe', status: 'Not responding', mem: '1,152 K' },
  { name: 'mcp_server.exe', status: 'Running', mem: '896 K' },
  { name: 'vibes.exe', status: 'Running', mem: '2 K' },
  { name: 'eval_harness.exe', status: 'Waiting', mem: '768 K' },
  { name: 'prompt_cache.exe', status: 'Running', mem: '2,048 K' },
  { name: 'EXPLORER.EXE', status: 'Running', mem: '1,436 K' },
]

const isSubagent = (name: string) => /^subagent_\d+\.exe$/.test(name)

export function TaskManager() {
  const { open } = useWindows()
  const [procs, setProcs] = useState<Proc[]>(() =>
    INITIAL.map((p, key) => ({ ...p, key })),
  )
  const [selected, setSelected] = useState<number>()
  const nextKey = useRef(INITIAL.length)
  const nextAgent = useRef(4)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((t) => window.clearTimeout(t))
  }, [])

  const spawnAgent = () => {
    const n = nextAgent.current++
    setProcs((list) => [
      ...list,
      {
        key: nextKey.current++,
        name: `subagent_${n}.exe`,
        status: 'Running',
        mem: '1,024 K',
      },
    ])
  }

  const endTask = () => {
    const proc = procs.find((p) => p.key === selected)
    if (!proc) return
    if (proc.name === 'subagent_3.exe') {
      open('error-dialog', {
        message: 'This agent is not responding. It is waiting for another agent.',
      })
      return
    }
    if (!isSubagent(proc.name)) return
    setProcs((list) => list.filter((p) => p.key !== proc.key))
    setSelected(undefined)
    timers.current.push(window.setTimeout(spawnAgent, 1000))
  }

  return (
    <div className='explorer' data-autofocus tabIndex={-1}>
      <div className='pane'>
        <table className='details'>
          <thead>
            <tr>
              <th>Image Name</th>
              <th>Status</th>
              <th>Mem Usage</th>
            </tr>
          </thead>
          <tbody>
            {procs.map((p) => (
              <tr
                key={p.key}
                data-selected={selected === p.key || undefined}
                onClick={() => setSelected(p.key)}
              >
                <td>
                  <button
                    type='button'
                    className='details-name'
                    onFocus={() => setSelected(p.key)}
                  >
                    {p.name}
                  </button>
                </td>
                <td>{p.status}</td>
                <td>{p.mem}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className='toolbar tm-actions'>
        <Button disabled={selected === undefined} onClick={endTask}>
          End Task
        </Button>
      </div>
      <div className='statusbar tm-status'>
        <span>Processes: {procs.length}</span>
        <span>CPU Usage: 100%</span>
        <span>GPU Usage: 0%</span>
        <span>Mem Usage: 15.9M / 16.0M</span>
      </div>
    </div>
  )
}
