import { Computer } from '@react95/icons/Computer'
import { Computer2 } from '@react95/icons/Computer2'
import { Controls3000 } from '@react95/icons/Controls3000'
import { FileSettings } from '@react95/icons/FileSettings'
import { FileText } from '@react95/icons/FileText'
import { Folder } from '@react95/icons/Folder'
import { HhctrlIcondisk350 } from '@react95/icons/HhctrlIcondisk350'
import { MediaCd } from '@react95/icons/MediaCd'
import { MediaVideo } from '@react95/icons/MediaVideo'
import { ReaderShared } from '@react95/icons/ReaderShared'
import { Shell3210 } from '@react95/icons/Shell3210'
import type { Action, IconComponent } from './apps/types.ts'

export interface FsNode {
  name: string
  icon: IconComponent
  /** Shown in the address bar instead of the name (e.g. `C:\`). */
  addr?: string
  /** Type label, e.g. "Text Document". */
  type?: string
  size?: string
  /** Folder: contents. Mutually exclusive with `open`. */
  children?: FsNode[]
  /** File: what opening it does. Swap these to change behavior. */
  open?: Action
  /** Drive stats shown in the status bar of the drive and its subfolders. */
  free?: string
  capacity?: string
}

export const ABOUT_ME_TEXT =
  "Hi, I'm Aubrey. I'm a senior software engineer building AI systems. This computer has 16 MB of RAM and zero GPUs."

export const LINKEDIN_URL = 'https://linkedin.com/in/aubreyarcangel'
export const GITHUB_URL = 'https://github.com/aubreyarcangel'

export const aboutMeAction: Action = {
  type: 'app',
  appId: 'notepad',
  props: {
    name: 'About Me.txt',
    text: ABOUT_ME_TEXT,
    links: [
      { label: 'LinkedIn', url: LINKEDIN_URL },
      { label: 'GitHub', url: GITHUB_URL },
    ],
  },
}

export const agentsMdAction: Action = {
  type: 'app',
  appId: 'notepad',
  props: { name: 'AGENTS.md', src: '/AGENTS.md' },
}

const error = (message: string): Action => ({ type: 'error', message })

export const root: FsNode = {
  name: "Aubrey's Computer",
  icon: Computer,
  children: [
    {
      name: '3½ Floppy (A:)',
      icon: HhctrlIcondisk350,
      type: '3½-Inch Floppy Disk',
      open: error('A:\\ is not accessible. Please insert a disk.'),
    },
    {
      name: '(C:)',
      addr: 'C:',
      icon: Shell3210,
      type: 'Local Disk',
      free: '-39.5 GB free',
      capacity: '540 MB',
      children: [
        {
          name: 'About Me.txt',
          icon: FileText,
          type: 'Text Document',
          size: '1 KB',
          open: aboutMeAction,
        },
        {
          name: 'AGENTS.md',
          icon: FileText,
          type: 'Markdown File',
          size: '1 KB',
          open: agentsMdAction,
        },
        {
          name: 'WEIGHTS',
          icon: Folder,
          type: 'File Folder',
          children: [
            {
              name: 'llama-70b.gguf',
              icon: FileSettings,
              type: 'GGUF File',
              size: '40 GB',
              open: error(
                'Not enough memory. This computer has 16 MB of RAM.',
              ),
            },
          ],
        },
      ],
    },
    {
      name: '(D:)',
      addr: 'D:',
      icon: MediaCd,
      type: 'CD-ROM Disc',
      children: [
        {
          name: 'never_gonna.avi',
          icon: MediaVideo,
          type: 'Video Clip',
          size: '4 MB',
          // A Media Player window comes next increment: swap this for
          // { type: 'app', appId: 'media-player', ... }.
          open: {
            type: 'url',
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          },
        },
      ],
    },
    {
      name: 'GPU Cluster (G:)',
      icon: ReaderShared,
      type: 'Network Drive',
      open: error('G:\\ is not accessible. You are number 48,211 on the waitlist.'),
    },
    {
      name: 'Control Panel',
      icon: Controls3000,
      type: 'System Folder',
      children: [
        {
          name: 'System',
          icon: Computer2,
          type: 'Control Panel Item',
          open: { type: 'app', appId: 'system-properties', props: {} },
        },
      ],
    },
  ],
}

/** The chain of nodes from the root down to `path`, or undefined if invalid. */
export function resolvePath(path: string[]): FsNode[] | undefined {
  const chain = [root]
  for (const name of path) {
    const next = chain[chain.length - 1].children?.find((n) => n.name === name)
    if (!next?.children) return undefined
    chain.push(next)
  }
  return chain
}

/** `C:\WEIGHTS`-style address for a path. */
export function addressOf(chain: FsNode[]): string {
  if (chain.length === 1) return chain[0].name
  const [, first, ...rest] = chain
  const path = [first.addr ?? first.name, ...rest.map((n) => n.name)].join('\\')
  return first.addr && rest.length === 0 ? `${path}\\` : path
}
