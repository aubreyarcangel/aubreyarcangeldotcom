import {graphics,chooseLite} from './quality.ts'
import {units,names,gear,collectible} from './atlas.ts'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { helpSectionsFor, spriteSurface } from './helpText.ts'
import type { HelpEntry, HelpSection, SpriteKey } from './helpText.ts'
import './win95.css'
import './HelpPanel.css'

export interface HelpPanelProps {
  onClose(): void
  /** A touch screen: the Controls tab lists the phone controls first. */
  touch: boolean
}

/** A sprite drawn crisp into a small canvas. */
function SpriteCanvas({ sprite }: { sprite: SpriteKey }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const surface = spriteSurface(sprite)
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !surface) return
    const [group,key]=sprite.split(':')
    const art=group==='problem'?units[names.indexOf(key)]:group==='tool'?gear[['linter','unittest','evals','verifier'].indexOf(key)]:collectible(key)
    if(art){
      canvas.width=canvas.height=200
      ctx.drawImage(art,0,0,200,200)
      return
    }
    canvas.width = surface.w
    canvas.height = surface.h
    const bytes = new Uint8ClampedArray(surface.px.byteLength)
    bytes.set(new Uint8Array(surface.px.buffer, surface.px.byteOffset, surface.px.byteLength))
    ctx.putImageData(new ImageData(bytes, surface.w, surface.h), 0, 0)
  }, [sprite])
  return <canvas ref={ref} className='help-art' aria-hidden='true' />
}

function Entry({ entry }: { entry: HelpEntry }) {
  return (
    <div className={entry.sprite ? 'help-entry help-entry--art' : 'help-entry'}>
      {entry.sprite && <SpriteCanvas sprite={entry.sprite} />}
      <dt>
        {entry.name}
        {entry.badge && <span className='help-badge'>{entry.badge}</span>}
      </dt>
      <dd>{['USE', 'Space or E'].includes(entry.name) ? 'Open doors, read wall displays and flip DEPLOY.' : entry.description.replace(' Sound is off by default.', '')}</dd>
    </div>
  )
}

function Content({ section }: { section: HelpSection }) {
  return (
    <>
      {section.groups.map((g, i) => (
        <section key={g.title ?? i}>
          {g.title && section.groups.length > 1 && <h3 className='help-group'>{g.title}</h3>}
          <dl className='help-list'>
            {g.entries.map((e) => (
              <Entry key={e.name} entry={e} />
            ))}
          </dl>
        </section>
      ))}
      {section.notes.map((n) => (
        <p key={n} className='help-note'>
          {n.startsWith('Slop 3D v') ? 'Slop 3D Modern Edition. You and your AI partner are on call. Find the keys, clear the problems and deploy before your context runs out.' : n}
        </p>
      ))}
    </>
  )
}

const FOCUSABLE = 'button:not(:disabled):not([tabindex="-1"]), [tabindex="0"]'

export function HelpPanel({ onClose, touch }: HelpPanelProps) {
  const sections = helpSectionsFor(touch)
  const [lite,setLite]=useState(graphics.lite)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const section = sections[active]!

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true })
  }, [])

  const pick = (i: number) => {
    setActive(i)
    tabRefs.current[i]?.focus({ preventScroll: true })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key === 'Tab') {
      const items = [...rootRef.current!.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const first = items[0]
      const last = items[items.length - 1]
      if (first && last) {
        // The dialog itself takes focus when a click lands on its plain text.
        const at = document.activeElement
        if (e.shiftKey && (at === first || at === rootRef.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && at === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
  }

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const n = sections.length
    if (e.key === 'ArrowRight') pick((active + 1) % n)
    else if (e.key === 'ArrowLeft') pick((active + n - 1) % n)
    else if (e.key === 'Home') pick(0)
    else if (e.key === 'End') pick(n - 1)
    else return
    e.preventDefault()
  }

  return (
    <div
      ref={rootRef}
      className='help'
      role='dialog'
      aria-modal='true'
      aria-label='Slop 3D Help'
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className='help-title'>Slop 3D Help</div>
      <div className='help-body'>
        <div className='help-tabs' role='tablist' aria-label='Help sections'>
          {sections.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              type='button'
              role='tab'
              id={`help-tab-${s.id}`}
              aria-selected={i === active}
              aria-controls='help-panel'
              tabIndex={i === active ? 0 : -1}
              className='help-tab'
              onClick={() => setActive(i)}
              onKeyDown={onTabKey}
            >
              {s.title}
            </button>
          ))}
        </div>
        <div id='help-panel' className='help-scroll' role='tabpanel' aria-labelledby={`help-tab-${section.id}`} tabIndex={0}>
          {active===0&&<p>{touch?'Swipe the view to turn. ':''}The Harness uses 3D on supported devices. Choose Lite for the illustrated renderer.</p>}
          <Content section={section} />
        </div>
        <div className='help-buttons'>
          <button type="button" disabled={!graphics.available} onClick={()=>{chooseLite(!lite);setLite(!lite)}}>{!graphics.available?'Lite (no WebGL)':lite?'Use 3D':'Use Lite'}</button>
          <button ref={closeRef} type='button' data-initial-focus onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
