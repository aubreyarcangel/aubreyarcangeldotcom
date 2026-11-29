import { List, TaskBar } from '@react95/core'
import { Computer } from '@react95/icons/Computer'
import { FileText } from '@react95/icons/FileText'
import { FolderOpen } from '@react95/icons/FolderOpen'
import { Globe } from '@react95/icons/Globe'
import { Freecell1 } from '@react95/icons/Freecell1'
import { Ie } from '@react95/icons/Ie'
import { InfoBubble } from '@react95/icons/InfoBubble'
import { KeyboardMouse } from '@react95/icons/KeyboardMouse'
import { Mailnews20 } from '@react95/icons/Mailnews20'
import { Notepad } from '@react95/icons/Notepad'
import { RecycleFull } from '@react95/icons/RecycleFull'
import { WindowsExplorer } from '@react95/icons/WindowsExplorer'
import { useEffect, useState } from 'react'
import { runAction } from './actions.ts'
import type { Action, IconComponent } from './apps/types.ts'
import { IconButton, IconLink } from './components/IconButton.tsx'
import {
  GITHUB_URL,
  LINKEDIN_URL,
  aboutMeAction,
  agentsMdAction,
} from './fs.ts'
import { useWindows } from './wm/context.ts'
import { WindowManager } from './wm/WindowManager.tsx'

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

const DESKTOP_ICONS: { label: string; icon: IconComponent; action: Action }[] =
  [
    { label: "Aubrey's Computer", icon: Computer, action: computerAction },
    {
      label: 'Recycle Bin',
      icon: RecycleFull,
      action: { type: 'app', appId: 'recycle-bin', props: {} },
    },
    { label: 'Internet Explorer', icon: Ie, action: ieAction },
    {
      label: 'Free Cell',
      icon: Freecell1,
      action: { type: 'error', message: 'FreeCell requires 12 GB of VRAM.' },
    },
    { label: 'About Me.txt', icon: FileText, action: aboutMeAction },
    { label: 'AGENTS.md', icon: FileText, action: agentsMdAction },
  ]

function Desktop() {
  const { open } = useWindows()
  const [selected, setSelected] = useState<string>()

  // Deep link: /#about opens About Me.txt.
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === '#about') runAction(aboutMeAction, open)
    }
    openFromHash()
    window.addEventListener('hashchange', openFromHash)
    return () => window.removeEventListener('hashchange', openFromHash)
  }, [open])

  return (
    <>
      <main
        className='desktop'
        onClick={(e) => e.target === e.currentTarget && setSelected(undefined)}
      >
        {DESKTOP_ICONS.map(({ label, icon, action }) => (
          <IconButton
            key={label}
            tone='desktop'
            icon={icon}
            label={label}
            selected={selected === label}
            onSelect={() => setSelected(label)}
            onOpen={() => runAction(action, open)}
          />
        ))}
        <IconLink icon={Globe} label='LinkedIn' href={LINKEDIN_URL} />
      </main>

      <TaskBar
        list={
          <List>
            <List.Item icon={<FolderOpen variant='32x32_4' />}>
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
              </List>
            </List.Item>

            <List.Item icon={<WindowsExplorer variant='32x32_4' />}>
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
          </List>
        }
      />
    </>
  )
}

function App() {
  return (
    <WindowManager>
      <Desktop />
    </WindowManager>
  )
}

export default App
