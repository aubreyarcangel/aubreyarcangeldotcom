import { Button } from '@react95/core'
import { Globe } from '@react95/icons/Globe'

const ADDRESS = 'http://www.geocities.com/SiliconValley/aubrey/links.html'

export function InternetExplorer() {
  return (
    <div className='ie' data-autofocus tabIndex={-1}>
      <div className='toolbar'>
        {['Back', 'Forward', 'Stop', 'Refresh', 'Home'].map((label) => (
          <Button key={label} disabled>
            {label}
          </Button>
        ))}
      </div>
      <div className='toolbar'>
        <label className='address'>
          <span>Address</span>
          <input readOnly value={ADDRESS} aria-label='Address' />
        </label>
      </div>
      <div className='pane ie-scroll'>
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
            <strong>Links coming soon.</strong>
          </p>
          <ul className='geo-list'>
            <li>My Favorite Models (coming soon)</li>
            <li>Cool Prompts (coming soon)</li>
            <li>Webring: The AI Agents Ring (coming soon)</li>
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
      </div>
      <div className='statusbar'>
        <span>
          <Globe variant='32x32_4' width={16} height={16} aria-hidden /> Done
        </span>
        <span>Internet zone</span>
      </div>
    </div>
  )
}
