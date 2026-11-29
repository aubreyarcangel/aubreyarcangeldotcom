import { Icon, List, Modal, TaskBar } from '@react95/core'
import { useState, useCallback } from 'react'

import IconBox from '../components/icon-box'
import IconText from '../components/icon-text'
import Page from '../components/page'

const MODAL_DEFAULT_POSITION = { x: 56, y: 56 }

const SOCIAL_ANCHORS_LIST = [
  {
    icon: 'mailnews_20',
    name: 'LinkedIn',
    url: '//linkedin.com/in/aubreyarcangel',
  },
  {
    icon: 'keyboard_mouse',
    name: 'GitHub',
    url: '//github.com/aubreyarcangel',
  },
]

const Home = () => {
  const [showAboutModal, setShowAboutModal] = useState(false)

  const handleOpenAboutModal = useCallback(() => {
    setShowAboutModal(true)
  }, [])

  const handleCloseAboutModal = useCallback(() => {
    setShowAboutModal(false)
  }, [])

  return (
    <Page>
      <a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">
      <IconBox>
        <Icon name='explorer_100' />
        <IconText>Aubrey's<br />Computer</IconText>
        </IconBox>
      </a>
      <IconBox>
        <Icon name='recycle_full' />
        <IconText>Recycle<br />Bin</IconText>
      </IconBox>
      <IconBox>
        <Icon name='ie' />
        <IconText>Internet<br />Explorer</IconText>
      </IconBox>
      <IconBox>
        <Icon name='freecell_1' />
        <IconText>Free Cell</IconText>
      </IconBox>

      {showAboutModal && (
        <Modal
          closeModal={handleCloseAboutModal}
          defaultPosition={{x: 50, y: 50}}
          width="350"
          height="200"
          icon='info_bubble'
          title='About me'
          width={350}
          buttons={[{ value: 'Ok', onClick: handleCloseAboutModal}]}
        >
          <p>
            Hi, I'm Aubrey Arcangel.<br /> <br />I'm a NYC-area based software engineer specializing in
            <br /> 
            JavaScript technologies, frameworks, and libraries.
          </p>
        </Modal>
      )}
            
        {/* <Modal
          closeModal={handleCloseAboutModal}
          defaultPosition={{ x: -100, y: 50 }}
          height={100}
          icon='info_bubble'
          menu={[
            {
              name: 'File',
              list: (
                <List>
                  <List.Item onClick={handleCloseAboutModal}>Exit</List.Item>
                </List>
              ),
            },
          ]}
          title='About me'
          width={350}
        >
          <p>
            Hi, I'm Aubrey Arcangel. I'm a NYC-area based software engineer specializing in 
            JavaScript technologies, frameworks, and libraries.
          </p>
        </Modal> */}
      
      

      <TaskBar
        list={
          <List>
            <List.Item icon='windows_explorer'>
              Find me
              <List>
                {SOCIAL_ANCHORS_LIST.map(({ icon, name, url }) => (
                  <List.Item
                    as='a'
                    href={url}
                    icon={icon}
                    key={name}
                    rel='noopener noreferrer'
                    target='_blank'
                  >
                    {name}
                  </List.Item>
                ))}
              </List>
            </List.Item>
            {/* <List.Item
              as='a'
              href='mailto: aarcangel at gmail dot com'
              icon='mail'
              target='_blank'
            >
              Contact me
            </List.Item> */}

            <List.Divider />

            <List.Item icon='info_bubble' onClick={handleOpenAboutModal}>
              About
            </List.Item>
            {/* <List.Item icon='computer_3' onClick={handleClose}>
							Close
						</List.Item> */}
          </List>
        }
      />
    </Page>
  )
}

export default Home
