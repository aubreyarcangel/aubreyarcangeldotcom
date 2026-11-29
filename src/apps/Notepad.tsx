import { useEffect, useState } from 'react'
import { useWindows } from '../wm/context.ts'
import type { AppComponentProps, AppPropsMap } from './types.ts'

type Content = { status: 'loading' } | { status: 'ready'; text: string }

export function Notepad({
  props,
  close,
}: AppComponentProps<AppPropsMap['notepad']>) {
  const { name, text, src, links } = props
  const { open } = useWindows()
  const [content, setContent] = useState<Content>(
    text !== undefined ? { status: 'ready', text } : { status: 'loading' },
  )

  useEffect(() => {
    if (text !== undefined || !src) return
    const controller = new AbortController()
    fetch(src, { signal: controller.signal })
      .then((res) => {
        // A host that falls back to index.html would return 200 + HTML.
        const isHtml = res.headers.get('content-type')?.includes('text/html')
        if (!res.ok || isHtml) throw new Error(`HTTP ${res.status}`)
        return res.text()
      })
      .then((body) => setContent({ status: 'ready', text: body }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error(err)
        open('error-dialog', {
          message: `Cannot open ${name}. The file could not be read.`,
        })
        close()
      })
    return () => controller.abort()
  }, [text, src, name, open, close])

  return (
    <>
      <pre className='notepad' data-autofocus tabIndex={0}>
        {content.status === 'loading' ? 'Loading…' : content.text}
      </pre>
      {links && (
        <p className='notepad-links'>
          {links.map(({ label, url }) => (
            <a key={url} href={url} target='_blank' rel='noopener noreferrer'>
              {label}
            </a>
          ))}
        </p>
      )}
    </>
  )
}
