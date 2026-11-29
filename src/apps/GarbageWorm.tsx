import { Button } from '@react95/core'
import { useEffect, useMemo, useState } from 'react'
import './GarbageWorm.css'

const PAYLOAD =
  'for req in inference: take(0.0003 tok); send(acct_7731); log(none);'
const PER_ROW = 8
const FILLER_ROWS = 3
const PER_REQUEST = 0.0003

/** Deterministic noise so the dump looks the same on every open. */
function noise(n: number, seed: number) {
  const out: number[] = []
  let x = seed
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    out.push((x >> 16) & 0xff)
  }
  return out
}

interface Row {
  offset: string
  hex: string[]
  ascii: string
  payload: boolean
}

function buildRows(): Row[] {
  const head = noise(FILLER_ROWS * PER_ROW, 7)
  const body = Array.from(PAYLOAD, (c) => c.charCodeAt(0))
  while (body.length % PER_ROW) body.push(0x20)
  const tail = noise(2 * PER_ROW, 99)
  const bytes = [...head, ...body, ...tail]
  const rows: Row[] = []
  for (let i = 0; i < bytes.length; i += PER_ROW) {
    const chunk = bytes.slice(i, i + PER_ROW)
    rows.push({
      offset: i.toString(16).padStart(4, '0'),
      hex: chunk.map((b) => b.toString(16).padStart(2, '0')),
      ascii: chunk
        .map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.'))
        .join(''),
      payload: i >= head.length && i < head.length + body.length,
    })
  }
  return rows
}

export function GarbageWorm() {
  const rows = useMemo(() => buildRows(), [])
  const [requests, setRequests] = useState(1204)
  const [note, setNote] = useState('')

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const id = window.setInterval(
      () => setRequests((n) => n + 1 + Math.floor(Math.random() * 6)),
      reduced ? 2000 : 600,
    )
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className='gw' data-autofocus tabIndex={-1}>
      <pre className='gw-dump' aria-label='Hex dump of the file garbage'>
        {rows.map((r) => (
          <span key={r.offset} className='gw-row' data-payload={r.payload || undefined}>
            {r.offset}  {r.hex.join(' ')}  {r.ascii}
            {'\n'}
          </span>
        ))}
      </pre>
      <p className='gw-lede'>
        Not garbage. This file is a worm. It takes a rounding error off every
        inference request and nobody has noticed.
      </p>
      <dl className='gw-stats'>
        <dt>Requests intercepted</dt>
        <dd>{requests.toLocaleString('en-US')}</dd>
        <dt>Tokens skimmed</dt>
        <dd>{(requests * PER_REQUEST).toFixed(4)}</dd>
        <dt>Sent to</dt>
        <dd>acct_7731 (not yours)</dd>
      </dl>
      <div className='gw-actions'>
        <span className='gw-note' role='status'>
          {note}
        </span>
        <Button
          onClick={() =>
            setNote('Quarantined: moved to the Recycle Bin. It was already there.')
          }
        >
          Quarantine
        </Button>
      </div>
    </div>
  )
}
