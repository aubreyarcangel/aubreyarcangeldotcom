import { List, TaskBar } from '@react95/core'
import { CdMusic } from '@react95/icons/CdMusic'
import { Computer } from '@react95/icons/Computer'
import { FolderOpen } from '@react95/icons/FolderOpen'
import { Globe } from '@react95/icons/Globe'
import { Freecell1 } from '@react95/icons/Freecell1'
import { Ie } from '@react95/icons/Ie'
import { InfoBubble } from '@react95/icons/InfoBubble'
import { KeyboardMouse } from '@react95/icons/KeyboardMouse'
import { Mailnews20 } from '@react95/icons/Mailnews20'
import { Notepad } from '@react95/icons/Notepad'
import { Computer3 } from '@react95/icons/Computer3'
import { Progman10 } from '@react95/icons/Progman10'
import { Progman4 } from '@react95/icons/Progman4'
import { RecycleFull } from '@react95/icons/RecycleFull'
import { Shell3210 } from '@react95/icons/Shell3210'
import { Sysmon1000 } from '@react95/icons/Sysmon1000'
import { WindowsExplorer } from '@react95/icons/WindowsExplorer'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { MouseEvent } from 'react'
import { EvalsweeperIcon } from './apps/EvalsweeperIcon.tsx'
import {
  AboutMeIcon,
  AgentsMdIcon,
  SystemPromptIcon,
} from './apps/FileIcons.tsx'
import { PaintIcon } from './apps/PaintIcon.tsx'
import { SlopIcon } from './apps/slop/SlopIcon.tsx'
import { runAction } from './actions.ts'
import type { Action, IconComponent } from './apps/types.ts'
import { IconButton, IconLink } from './components/IconButton.tsx'
import { DesktopMenu } from './components/DesktopMenu.tsx'
import { useDesktopMenu } from './components/useDesktopMenu.ts'
import { IdleWatcher } from './components/IdleWatcher.tsx'
import { PiEgg } from './components/PiEgg.tsx'
import { eventFromUrl } from './lib/eventRef.ts'
import { PowerProvider } from './power/PowerProvider.tsx'
import { PowerScreens } from './power/PowerScreens.tsx'
import { usePower } from './power/context.ts'
import {
  GITHUB_URL,
  LINKEDIN_URL,
  WINAMP_JOKE,
  aboutMeAction,
  agentsMdAction,
  isUnlocked,
  subscribeUnlocked,
  systemPromptAction,
  unlockSystemPrompt,
} from './fs.ts'
import { useWindows } from './wm/context.ts'
import { WindowManager } from './wm/WindowManager.tsx'

/** Set once the event wizard has opened, so closing it is final for this page load. */
let wizardShown = false

const SOCIAL_LINKS = [
  {
    icon: <Mailnews20 variant='16x16_4' />,
    name: 'LinkedIn',
    url: LINKEDIN_URL,
  },
  {
    icon: <KeyboardMouse variant='32x32_4' />,
    name: 'GitHub',
    url: GITHUB_URL,
  },
]

const computerAction: Action = {
  type: 'app',
  appId: 'explorer',
  props: { path: [] },
}
const ieAction: Action = {
  type: 'app',
  appId: 'internet-explorer',
  props: {},
}

const winampAction: Action = { type: 'app', appId: 'winamp', props: {} }
const taskManagerAction: Action = {
  type: 'app',
  appId: 'task-manager',
  props: {},
}
const dosAction: Action = { type: 'app', appId: 'dos-prompt', props: {} }
const defragAction: Action = { type: 'app', appId: 'defrag', props: {} }
const evalsweeperAction: Action = {
  type: 'app',
  appId: 'evalsweeper',
  props: {},
}
const paintAction: Action = { type: 'app', appId: 'paint', props: {} }
const freecellAction: Action = { type: 'app', appId: 'freecell', props: {} }
const slopAction: Action = { type: 'app', appId: 'slop', props: {} }
const screensaverAction: Action = {
  type: 'app',
  appId: 'screensaver',
  props: {},
}

type DesktopIcon = {
  label: string
  icon: IconComponent
  action?: Action
  href?: string
  title?: string
}

const DESKTOP_ICONS: DesktopIcon[] =
  [
    { label: "Aubrey's Computer", icon: Computer, action: computerAction },
    { label: 'LinkedIn', icon: Globe, href: LINKEDIN_URL },
    {
      label: 'Recycle Bin',
      icon: RecycleFull,
      action: { type: 'app', appId: 'recycle-bin', props: {} },
    },
    { label: 'Internet Explorer', icon: Ie, action: ieAction },
    {
      label: 'Winamp',
      icon: CdMusic,
      action: winampAction,
      title: WINAMP_JOKE,
    },
    {
      label: 'Free Cell',
      icon: Freecell1,
      action: freecellAction,
    },
    { label: 'Evalsweeper', icon: EvalsweeperIcon, action: evalsweeperAction },
    { label: 'Slop 3D', icon: SlopIcon, action: slopAction },
    { label: 'Paint', icon: PaintIcon, action: paintAction },
    { label: 'About Me.txt', icon: AboutMeIcon, action: aboutMeAction },
    { label: 'AGENTS.md', icon: AgentsMdIcon, action: agentsMdAction },
  ]

/**
 * Clicking a submenu parent ("Programs", "Find me") must not close the Start
 * menu (the TaskBar closes it on any click). On touch there is no hover, so
 * focus the row; the CSS below shows its submenu while focused.
 */
const keepMenuOpen = (e: MouseEvent<HTMLElement>) => {
  const row = e.currentTarget
  if ((e.target as HTMLElement).closest('[role="menu"]') === row.parentElement) {
    e.stopPropagation()
    row.focus()
  }
}

function Desktop() {
  const { open } = useWindows()
  const [selected, setSelected] = useState<string>()
  const unlocked = useSyncExternalStore(subscribeUnlocked, isUnlocked)
  const { screen } = usePower()
  const menu = useDesktopMenu()
  const [blink, setBlink] = useState(false)
  const refresh = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setBlink(true)
    window.setTimeout(() => setBlink(false), 140)
  }, [])
  // Never leave the menu open under (or reappearing after) power screens.
  const { at: menuAt, close: closeMenu, openAt: openMenuAt } = menu
  useEffect(() => {
    if (screen !== 'on' && menuAt) closeMenu()
  }, [screen, menuAt, closeMenu])

  // Keyboard: Shift+F10 / the Menu key opens the desktop menu, anchored to the
  // focused desktop icon (or the top-left). Not from inside windows or dialogs.
  useEffect(() => {
    if (screen !== 'on') return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) return
      const el = document.activeElement as HTMLElement | null
      if (el?.closest('.win, [role="dialog"], [role="menu"], input, textarea')) return
      e.preventDefault()
      const r = el?.closest('.icon-btn')?.getBoundingClientRect()
      openMenuAt(r ? { x: r.left + 8, y: r.bottom - 4 } : { x: 24, y: 24 })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [screen, openMenuAt])

  const icons: DesktopIcon[] = unlocked
    ? [
        ...DESKTOP_ICONS,
        {
          label: 'SYSTEM PROMPT.txt',
          icon: SystemPromptIcon,
          action: systemPromptAction,
        },
      ]
    : DESKTOP_ICONS
  const reveal = useCallback(() => {
    unlockSystemPrompt()
    runAction(systemPromptAction, open)
  }, [open])

  // Deep link: /#about opens About Me.txt.
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === '#about') runAction(aboutMeAction, open)
    }
    openFromHash()
    window.addEventListener('hashchange', openFromHash)
    return () => window.removeEventListener('hashchange', openFromHash)
  }, [open])

  // Event QR code (?ref=aidevnyc): the hardware wizard, once per page load.
  useEffect(() => {
    if (wizardShown) return
    const event = eventFromUrl()
    if (!event) return
    wizardShown = true
    open('hardware-wizard', { event })
  }, [open])

  return (
    <>
      <main
        className={blink ? 'desktop desktop--blink' : 'desktop'}
        {...menu.bind}
        onClick={(e) => e.target === e.currentTarget && setSelected(undefined)}
      >
        {icons.map(({ label, icon, action, href, title }) =>
          href ? (
            <IconLink key={label} icon={icon} label={label} href={href} />
          ) : (
            <IconButton
              key={label}
              tone='desktop'
              icon={icon}
              label={label}
              title={title}
              selected={selected === label}
              onSelect={() => setSelected(label)}
              onOpen={() => action && runAction(action, open)}
            />
          ),
        )}
      </main>
      {menu.at && screen === 'on' && (
        <DesktopMenu
          at={menu.at}
          onClose={menu.close}
          onRefresh={refresh}
          onProperties={() => open('display-properties')}
        />
      )}
      <IdleWatcher suspended={screen !== 'on'} />
      <PowerScreens />
      <PiEgg onReveal={reveal} />

      <TaskBar
        list={
          <List>
            <List.Item
              icon={<FolderOpen variant='32x32_4' />}
              onClick={keepMenuOpen}
            >
              Programs
              <List>
                <List.Item
                  icon={<Computer variant='32x32_4' />}
                  onClick={() => runAction(computerAction, open)}
                >
                  Aubrey's Computer
                </List.Item>
                <List.Item
                  icon={<Ie variant='32x32_4' />}
                  onClick={() => runAction(ieAction, open)}
                >
                  Internet Explorer
                </List.Item>
                <List.Item
                  icon={<Notepad variant='32x32_4' />}
                  onClick={() => runAction(aboutMeAction, open)}
                >
                  Notepad
                </List.Item>
                <List.Item
                  icon={<PaintIcon variant='32x32_4' />}
                  onClick={() => runAction(paintAction, open)}
                >
                  Paint
                </List.Item>
                <List.Item
                  icon={<CdMusic variant='32x32_4' />}
                  title={WINAMP_JOKE}
                  onClick={() => runAction(winampAction, open)}
                >
                  Winamp
                </List.Item>
                <List.Item
                  icon={<Sysmon1000 variant='32x32_4' />}
                  onClick={() => runAction(taskManagerAction, open)}
                >
                  Task Manager
                </List.Item>
                <List.Item
                  icon={<Shell3210 variant='32x32_4' />}
                  onClick={() => runAction(defragAction, open)}
                >
                  Disk Defragmenter
                </List.Item>
                <List.Item
                  icon={<Progman10 variant='32x32_4' />}
                  onClick={() => runAction(dosAction, open)}
                >
                  MS-DOS Prompt
                </List.Item>
                <List.Item
                  icon={<EvalsweeperIcon variant='32x32_4' />}
                  onClick={() => runAction(evalsweeperAction, open)}
                >
                  Evalsweeper
                </List.Item>
                <List.Item
                  icon={<Freecell1 variant='32x32_4' />}
                  onClick={() => runAction(freecellAction, open)}
                >
                  FreeCell
                </List.Item>
                <List.Item
                  icon={<FolderOpen variant='32x32_4' />}
                  onClick={keepMenuOpen}
                >
                  Games
                  <List>
                    <List.Item
                      icon={<SlopIcon variant='32x32_4' />}
                      onClick={() => runAction(slopAction, open)}
                    >
                      Slop 3D
                    </List.Item>
                  </List>
                </List.Item>
                <List.Item
                  icon={<Progman4 variant='32x32_4' />}
                  onClick={() => runAction(screensaverAction, open)}
                >
                  Latent Space
                </List.Item>
              </List>
            </List.Item>

            <List.Item
              icon={<WindowsExplorer variant='32x32_4' />}
              onClick={keepMenuOpen}
            >
              Find me
              <List>
                {SOCIAL_LINKS.map(({ icon, name, url }) => (
                  <List.Item key={name} style={{ padding: 0 }}>
                    <a
                      className='menu-link'
                      href={url}
                      rel='noopener noreferrer'
                      target='_blank'
                    >
                      {icon}
                      {name}
                    </a>
                  </List.Item>
                ))}
              </List>
            </List.Item>

            <List.Divider />

            <List.Item
              icon={<InfoBubble variant='32x32_4' />}
              onClick={() => runAction(aboutMeAction, open)}
            >
              About Me
            </List.Item>

            <List.Divider />

            <List.Item
              icon={<Computer3 variant='32x32_4' />}
              onClick={() => open('shutdown')}
            >
              Shut Down…
            </List.Item>
          </List>
        }
      />
    </>
  )
}

function App() {
  return (
    <PowerProvider>
      <WindowManager>
        <Desktop />
      </WindowManager>
    </PowerProvider>
  )
}

export default App
