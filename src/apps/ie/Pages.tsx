import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { destinationOf, favorite } from './favorites.ts'
import { CUTOFF_YEAR, LOOKUP_TIMEOUT_MS } from './nav.ts'
import type { Destination } from './nav.ts'
import { pageTitle } from './pageTitle.ts'
import type { Page } from './pageTitle.ts'

interface Props {
  page: Page
  go: (dest: Destination) => void
  retry: () => void
}

function Link({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type='button' className='ie-doc-link' onClick={onClick}>
      {children}
    </button>
  )
}

export function ErrorPage({ page, go, retry }: Props) {
  const home = <Link onClick={() => go({ kind: 'home' })}>Go to the Home page</Link>
  const favorites = 'Pick a site that exists already from the Favorites menu.'
  let glyph = '!'
  let body: ReactNode
  let tries: ReactNode[]
  let code: string

  switch (page.type) {
    case 'not-yet':
      glyph = '?'
      body =
        page.year === undefined ? (
          <p>
            Internet Explorer looked for <b>{page.url}</b> in the Wayback
            Machine and found no copy from {CUTOFF_YEAR} or earlier. Most
            likely, nobody has built it yet.
          </p>
        ) : (
          <p>
            The closest copy of <b>{page.url}</b> in the Wayback Machine is
            from {page.year}, which has not happened yet.
          </p>
        )
      tries = [
        'Check that the address is spelled correctly.',
        page.year === undefined
          ? 'Wait. Some sites take a few years.'
          : `Wait until ${page.year}.`,
        favorites,
        home,
      ]
      code = 'Cannot find server or year'
      break
    case 'unreachable':
      body = {
        timeout: (
          <p>
            Internet Explorer asked the Wayback Machine for <b>{page.url}</b>{' '}
            and stopped waiting after {LOOKUP_TIMEOUT_MS / 1000} seconds.
            archive.org may be busy.
          </p>
        ),
        busy: (
          <p>
            Internet Explorer asked the Wayback Machine for <b>{page.url}</b>,
            and archive.org gave up looking. It may be busy. Try again in a
            moment.
          </p>
        ),
        failed: (
          <p>
            Internet Explorer asked the Wayback Machine for <b>{page.url}</b>{' '}
            and got no answer. This computer may be offline, or archive.org may
            be busy.
          </p>
        ),
      }[page.why]
      tries = [
        <Link key='retry' onClick={retry}>Retry</Link>,
        'Check that this computer is connected to the Internet.',
        home,
      ]
      code = page.why === 'failed' ? 'Server not found' : 'Server timed out'
      break
    case 'invalid':
      body = (
        <p>
          <b>{page.input}</b> is not an Internet address. Addresses look like
          www.yahoo.com.
        </p>
      )
      tries = [
        'Check the spelling.',
        <Fragment key='search'>
          To search the Web,{' '}
          <Link onClick={() => go(destinationOf(favorite('AltaVista')))}>
            use AltaVista
          </Link>
          .
        </Fragment>,
        home,
      ]
      code = 'Invalid address'
      break
    case 'canceled':
      glyph = 'i'
      body = (
        <p>
          You stopped Internet Explorer before <b>{page.url}</b> arrived.
        </p>
      )
      tries = [<Link key='refresh' onClick={retry}>Refresh the page</Link>, home]
      code = 'Navigation canceled'
      break
    case 'special':
      glyph = page.special.offers?.[0]?.to.kind === 'home' ? 'i' : '?'
      body = page.special.lines.map((line) => <p key={line}>{line}</p>)
      tries = [
        ...(page.special.offers ?? []).map((o) => (
          <Link key={o.label} onClick={() => go(o.to)}>{o.label}</Link>
        )),
        ...(page.special.offers?.some((o) => o.to.kind === 'home') ? [] : [home]),
      ]
      code = 'Site not found in this decade'
      break
  }

  return (
    <article className='ie-doc'>
      <header className='ie-doc-head'>
        <span className='ie-doc-icon' aria-hidden>
          {glyph}
        </span>
        <h1>{pageTitle(page)}</h1>
      </header>
      <hr />
      {body}
      <p>Please try the following:</p>
      <ul>
        {tries.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
      <hr />
      <p className='ie-doc-foot'>
        {code}
        <br />
        Internet Explorer
      </p>
    </article>
  )
}
