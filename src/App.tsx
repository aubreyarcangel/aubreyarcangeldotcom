import { List, Modal, TaskBar, TitleBar } from '@react95/core'
import { Explorer100 } from '@react95/icons/Explorer100'
import { Freecell1 } from '@react95/icons/Freecell1'
import { Ie } from '@react95/icons/Ie'
import { InfoBubble } from '@react95/icons/InfoBubble'
import { KeyboardMouse } from '@react95/icons/KeyboardMouse'
import { Mailnews20 } from '@react95/icons/Mailnews20'
import { RecycleFull } from '@react95/icons/RecycleFull'
import { WindowsExplorer } from '@react95/icons/WindowsExplorer'
import { useState } from 'react'

const SOCIAL_LINKS = [
  {
    icon: <Mailnews20 variant='16x16_4' />,
    name: 'LinkedIn',
    url: 'https://linkedin.com/in/aubreyarcangel',
  },
  {
    icon: <KeyboardMouse variant='32x32_4' />,
    name: 'GitHub',
    url: 'https://github.com/aubreyarcangel',
  },
]

function App() {
  const [showAbout, setShowAbout] = useState(false)
  const closeAbout = () => setShowAbout(false)

  return (
    <main className='desktop'>
      <a href='https://www.youtube.com/watch?v=dQw4w9WgXcQ'>
        <div className='desktop-icon'>
          <Explorer100 variant='32x32_4' />
          <p>
            Aubrey's
            <br />
            Computer
          </p>
        </div>
      </a>
      <div className='desktop-icon'>
        <RecycleFull variant='32x32_4' />
        <p>
          Recycle
          <br />
          Bin
        </p>
      </div>
      <div className='desktop-icon'>
        <Ie variant='32x32_4' />
        <p>
          Internet
          <br />
          Explorer
        </p>
      </div>
      <div className='desktop-icon'>
        <Freecell1 variant='32x32_4' />
        <p>Free Cell</p>
      </div>

      {showAbout && (
        <Modal
          dragOptions={{ defaultPosition: { x: 50, y: 50 } }}
          height='200px'
          icon={<InfoBubble variant='32x32_4' />}
          title='About me'
          titleBarOptions={<TitleBar.Close onClick={closeAbout} />}
          width='350px'
          buttons={[{ value: 'Ok', onClick: closeAbout }]}
        >
          <Modal.Content>
            <p>
              Hi, I'm Aubrey Arcangel.
              <br /> <br />
              I'm a NYC-area based software engineer specializing in
              <br />
              JavaScript technologies, frameworks, and libraries.
            </p>
          </Modal.Content>
        </Modal>
      )}

      <TaskBar
        list={
          <List>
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
              onClick={() => setShowAbout(true)}
            >
              About
            </List.Item>
          </List>
        }
      />
    </main>
  )
}

export default App
