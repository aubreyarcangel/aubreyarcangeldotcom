import { Globe } from '@react95/icons/Globe'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { useWindows } from '../wm/context.ts'
import { FAVORITES, FAVORITE_GROUPS, destinationOf, favorite } from './ie/favorites.ts'
import { lookupCapture } from './ie/lookup.ts'
import {
  CUTOFF_YEAR,
  addressOf,
  canGoBack,
  canGoForward,
  captureDate,
  current,
  displayUrl,
  frameUrl,
  goBack,
  goForward,
  judge,
  parseAddress,
  pushHistory,
  startHistory,
  yearOf,
} from './ie/nav.ts'
import type { Destination, History } from './ie/nav.ts'
import { ErrorPage } from './ie/Pages.tsx'
import { pageTitle } from './ie/pageTitle.ts'
import type { Page } from './ie/pageTitle.ts'
import { findSpecial } from './ie/specials.ts'
import './ie/ie.css'
import type { AppComponentProps, AppPropsMap } from './types.ts'

type View =
  | { type: 'home' }
  | { type: 'page'; page: Page }
  | {
      type: 'frame'
      src: string
      title: string
      /** Capture timestamp (Wayback pages only). */
      timestamp?: string
      /** One-line note above the frame (embeds). */
      note?: string
    }

type MenuId = 'file' | 'favorites' | 'help'

/** Old pages may run scripts and forms, but never navigate this site away. */
const SANDBOX = 'allow-scripts allow-forms allow-same-origin'
const EMBED_SANDBOX = `${SANDBOX} allow-pointer-lock`

export function InternetExplorer({
  props,
  update,
}: AppComponentProps<AppPropsMap['internet-explorer']>) {
  const { open } = useWindows()
  const [history, setHistory] = useState<History>(() =>
    startHistory({ kind: 'home' }),
  )
  const [view, setView] = useState<View>({ type: 'home' })
  /** Address being opened (lookup or frame still loading), or null when done. */
  const [busy, setBusy] = useState<string | null>(null)
  const [status, setStatus] = useState('Done')
  const [address, setAddress] = useState(addressOf({ kind: 'home' }))
  /** The address of the page on show; Esc in the address bar returns to it. */
  const [committed, setCommitted] = useState(address)
  const [frameKey, setFrameKey] = useState(0)
  const [menu, setMenu] = useState<MenuId | null>(null)
  const seq = useRef(0)
  const lookupCtl = useRef<AbortController | null>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const setTitle = useCallback(
    (pageTitle: string) => update({ pageTitle }),
    [update],
  )

  /** Shows a destination. `push` adds it to history (false for Back/Forward/Refresh). */
  const navigate = useCallback(
    async (dest: Destination, push: boolean) => {
      const id = ++seq.current
      lookupCtl.current?.abort()
      lookupCtl.current = null
      setMenu(null)
      if (push) setHistory((h) => pushHistory(h, dest))
      const showAddress = (text: string) => {
        setAddress(text)
        setCommitted(text)
      }
      showAddress(addressOf(dest))

      const showPage = (page: Page) => {
        setView({ type: 'page', page })
        setBusy(null)
        setStatus('Done')
        setTitle(pageTitle(page))
      }
      const showFrame = (src: string, title: string, timestamp?: string, note?: string) => {
        setView({ type: 'frame', src, title, timestamp, note })
        setFrameKey(id)
        setTitle(title)
      }

      if (dest.kind === 'home') {
        setView({ type: 'home' })
        setBusy(null)
        setStatus('Done')
        setTitle('Under Construction')
        return
      }
      setBusy(addressOf(dest))
      setStatus(`Opening page ${addressOf(dest)}...`)
      if (dest.kind === 'embed') {
        showFrame(dest.src, dest.title, undefined, dest.note)
        return
      }
      const special = findSpecial(dest.url)
      if (special) {
        showPage({ type: 'special', url: dest.url, special })
        return
      }
      if (dest.capture && yearOf(dest.capture) <= CUTOFF_YEAR) {
        showFrame(frameUrl(dest.capture, dest.url), dest.title ?? dest.url, dest.capture)
        return
      }
      const ctl = new AbortController()
      lookupCtl.current = ctl
      const result = await lookupCapture(dest.url, dest.near, ctl.signal)
      if (id !== seq.current || result.type === 'aborted') return
      lookupCtl.current = null
      if (result.type !== 'ok') {
        showPage({ type: 'unreachable', url: dest.url, why: result.type })
        return
      }
      const verdict = judge(result.json)
      if (!verdict.ok && verdict.reason === 'error') {
        showPage({ type: 'unreachable', url: dest.url, why: 'busy' })
        return
      }
      if (!verdict.ok) {
        showPage({
          type: 'not-yet',
          url: dest.url,
          year: verdict.reason === 'too-new' ? verdict.year : undefined,
        })
        return
      }
      const shown = displayUrl(verdict.original)
      showAddress(shown)
      setStatus(`Opening page ${shown}...`)
      showFrame(verdict.frameUrl, dest.title ?? shown, verdict.timestamp)
    },
    [setTitle],
  )

  const go = useCallback((dest: Destination) => navigate(dest, true), [navigate])

  const goTyped = useCallback(
    (text: string) => {
      const parsed = parseAddress(text)
      if (parsed.kind === 'invalid') {
        ++seq.current
        lookupCtl.current?.abort()
        setMenu(null)
        setView({ type: 'page', page: { type: 'invalid', input: parsed.input } })
        setBusy(null)
        setStatus('Done')
        setTitle('Cannot open address')
        return
      }
      void go(
        parsed.kind === 'home'
          ? { kind: 'home' }
          : { kind: 'web', url: parsed.url, near: parsed.near },
      )
    },
    [go, setTitle],
  )

  const back = () => {
    const h = goBack(history)
    setHistory(h)
    void navigate(current(h), false)
  }
  const forward = () => {
    const h = goForward(history)
    setHistory(h)
    void navigate(current(h), false)
  }
  const refresh = () => void navigate(current(history), false)
  const stop = () => {
    if (!busy) return
    ++seq.current
    lookupCtl.current?.abort()
    lookupCtl.current = null
    setView({ type: 'page', page: { type: 'canceled', url: busy } })
    setBusy(null)
    setStatus('Stopped')
    setTitle('Navigation canceled')
  }

  // Opened (or re-aimed) with an address, e.g. `iexplore yahoo.com` in DOS.
  const { url: requested, req } = props
  const openRequested = useEffectEvent(() => {
    if (requested) goTyped(requested)
  })
  // A request from outside (the window manager's props), not derived state.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => openRequested(), [requested, req])

  // Abort a pending lookup when the window closes.
  useEffect(() => () => lookupCtl.current?.abort(), [])

  // Clicks inside the cross-origin frame never reach this document, so the
  // window would not come to the front. When the frame takes focus, replay
  // the mousedown the window manager listens for.
  useEffect(() => {
    const onBlur = () =>
      setTimeout(() => {
        const frame = frameRef.current
        if (frame && document.activeElement === frame) {
          frame.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        }
      }, 0)
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [])

  // Close an open menu on a click anywhere else.
  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => {
      const bar = rootRef.current?.querySelector('.ie-menubar')
      if (!bar?.contains(e.target as Node)) setMenu(null)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [menu])

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    // Like a real browser, hand focus to the page, so the next click on the
    // address bar selects it all again.
    rootRef.current?.focus({ preventScroll: true })
    goTyped(address)
  }

  // Esc closes a menu, stops a page that is opening, or undoes typing in the
  // address bar, before it is allowed to close the window.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    const inAddress = (e.target as HTMLElement).id === 'ie-address'
    if (menu) setMenu(null)
    else if (busy) stop()
    else if (inAddress && address !== committed) setAddress(committed)
    else return
    e.preventDefault()
  }

  const about = () => {
    setMenu(null)
    open('error-dialog', {
      kind: 'info',
      title: 'About Internet Explorer',
      message:
        `This browser shows the Web as it was, using copies saved by the Internet Archive's Wayback Machine (web.archive.org). Only pages from ${CUTOFF_YEAR} or earlier open. Addresses you type go to archive.org and nowhere else.`,
    })
  }

  const menuButton = (id: MenuId, label: ReactNode, items: ReactNode) => (
    <div className='ie-menu'>
      <button
        type='button'
        className='ie-menu-btn'
        aria-haspopup='menu'
        aria-expanded={menu === id}
        onClick={() => setMenu((m) => (m === id ? null : id))}
        onPointerEnter={(e) => {
          if (menu && menu !== id && e.pointerType === 'mouse') setMenu(id)
        }}
      >
        {label}
      </button>
      {menu === id && (
        <ul className='ie-menu-list' role='menu'>
          {items}
        </ul>
      )}
    </div>
  )

  const isFrame = view.type === 'frame'
  const embed = isFrame && view.note !== undefined
  const zone =
    view.type === 'frame'
      ? view.timestamp
        ? { long: `Archived ${captureDate(view.timestamp)} by archive.org`, short: captureDate(view.timestamp) }
        : { long: 'Running on archive.org', short: 'archive.org' }
      : null

  return (
    <div
      className='ie'
      ref={rootRef}
      // The frame takes focus instead when there is one (games need keys).
      data-autofocus={isFrame ? undefined : true}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className='ie-menubar' role='menubar'>
        {menuButton(
          'file',
          <>
            <u>F</u>ile
          </>,
          <>
            <MenuItem label='Home Page' run={() => void go({ kind: 'home' })} />
            <MenuItem label='Refresh' run={refresh} />
          </>,
        )}
        {menuButton(
          'favorites',
          <>
            F<u>a</u>vorites
          </>,
          FAVORITE_GROUPS.map((group, i) => (
            <li role='none' key={group}>
              {i > 0 && <div role='separator' className='ie-sep' />}
              <div className='ie-menu-group' role='presentation'>
                {group}
              </div>
              <ul role='group' aria-label={group} className='ie-menu-sub'>
                {FAVORITES.filter((f) => f.group === group).map((f) => (
                  <MenuItem key={f.url} label={f.title} run={() => void go(destinationOf(f))} />
                ))}
              </ul>
            </li>
          )),
        )}
        {menuButton(
          'help',
          <>
            <u>H</u>elp
          </>,
          <MenuItem label='About Internet Explorer' run={about} />,
        )}
      </div>

      <div className='ie-toolbar' role='toolbar' aria-label='Navigation'>
        <button type='button' className='ie-btn' onClick={back} disabled={!canGoBack(history)}>
          Back
        </button>
        <button type='button' className='ie-btn' onClick={forward} disabled={!canGoForward(history)}>
          Forward
        </button>
        <button type='button' className='ie-btn' onClick={stop} disabled={!busy}>
          Stop
        </button>
        <button type='button' className='ie-btn' onClick={refresh}>
          Refresh
        </button>
        <button type='button' className='ie-btn' onClick={() => void go({ kind: 'home' })}>
          Home
        </button>
      </div>

      <form className='ie-address' onSubmit={onSubmit}>
        <label htmlFor='ie-address'>Address</label>
        <input
          id='ie-address'
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onMouseDown={(e) => {
            // The first click selects everything instead of placing a caret.
            const input = e.currentTarget
            if (document.activeElement !== input) {
              e.preventDefault()
              input.focus()
            }
          }}
          spellCheck={false}
          autoCapitalize='off'
          autoCorrect='off'
          inputMode='url'
          enterKeyHint='go'
        />
        <button type='submit' className='ie-btn'>
          Go
        </button>
      </form>

      <div className='pane ie-view'>
        {view.type === 'home' && <HomePage go={(d) => void go(d)} />}
        {view.type === 'page' && (
          <ErrorPage page={view.page} go={(d) => void go(d)} retry={refresh} />
        )}
        {view.type === 'frame' && (
          <>
            {view.note && <p className='ie-note'>{view.note}</p>}
            <iframe
              key={frameKey}
              ref={frameRef}
              className='ie-frame'
              src={view.src}
              title={view.title}
              referrerPolicy='no-referrer'
              sandbox={embed ? EMBED_SANDBOX : SANDBOX}
              allow={embed ? 'fullscreen' : undefined}
              data-autofocus
              onLoad={() => {
                setBusy(null)
                setStatus('Done')
              }}
            />
          </>
        )}
      </div>

      <div className='statusbar ie-status'>
        <span className='ie-status-main' role='status'>
          <Globe variant='32x32_4' width={16} height={16} aria-hidden />
          <span className='ie-status-text'>{status}</span>
          {busy && <span className='ie-progress' aria-hidden />}
        </span>
        {zone && (
          <span className='ie-status-date'>
            <span className='ie-long'>{zone.long}</span>
            <span className='ie-short'>{zone.short}</span>
          </span>
        )}
        <span className='ie-status-zone'>Internet zone</span>
      </div>
    </div>
  )
}

function MenuItem({ label, run }: { label: string; run: () => void }) {
  return (
    <li role='none'>
      <button type='button' role='menuitem' onClick={run}>
        {label}
      </button>
    </li>
  )
}

/** The 1997 homepage. Its links now go somewhere. */
function HomePage({ go }: { go: (dest: Destination) => void }) {
  const link = (label: string, title: string) => (
    <li>
      <button type='button' className='geo-link' onClick={() => go(destinationOf(favorite(title)))}>
        {label}
      </button>
    </li>
  )
  return (
    <article className='geo'>
      <div className='geo-tape' aria-hidden />
      <h1 className='geo-title'>Welcome to Aubrey's Homepage!!!</h1>
      <p className='geo-construction'>
        <span className='geo-blink'>UNDER CONSTRUCTION</span>
      </p>
      <div className='geo-tape' aria-hidden />
      <p className='geo-ticker' aria-hidden>
        <span>
          This page was last updated by an agent. The agent has since been
          deprecated.
        </span>
      </p>
      <h2>Links</h2>
      <p>
        <strong>Now with links.</strong>
      </p>
      <ul className='geo-list'>
        {link('My Favorite Model: Deep Blue', 'Kasparov vs. Deep Blue')}
        {link('Cool Prompts: Ask Jeeves', 'Ask Jeeves')}
        {link('Webring: The A.L.I.C.E. Nexus', 'The A.L.I.C.E. Nexus')}
        {link('Search the Whole Web (AltaVista)', 'AltaVista')}
        {link('The Hampster Dance!!', 'The Hampster Dance')}
        <li>Sign my Guestbook (coming soon)</li>
      </ul>
      <hr className='geo-rule' />
      <p>
        You are visitor number
        <span className='geo-counter' role='img' aria-label='000001'>
          000001
        </span>
      </p>
      <p>
        <small>Best viewed in 800x600</small>
      </p>
    </article>
  )
}
