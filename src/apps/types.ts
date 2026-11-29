import type { ComponentType } from 'react'

/** Every icon in @react95/icons has a 32x32_4 variant; CSS scales it down. */
export type IconComponent = ComponentType<{ variant?: '32x32_4' }>

type NoProps = Record<string, never>

/** Props each app's windows carry. Add one line per new app. */
export type AppPropsMap = {
  explorer: { path: string[] }
  notepad: {
    name: string
    text?: string
    src?: string
    /** Real anchors shown under the text. */
    links?: { label: string; url: string }[]
  }
  'recycle-bin': NoProps
  'system-properties': NoProps
  'internet-explorer': {
    /** Address to open (typed text, e.g. from `iexplore <url>`). */
    url?: string
    /** Bumped to re-open `url` in a window that is already open. */
    req?: number
    /** Title of the page on show, for the title bar. */
    pageTitle?: string
  }
  'error-dialog': { message: string; title?: string; kind?: 'error' | 'info' }
  winamp: NoProps
  'media-player': NoProps
  'task-manager': NoProps
  defrag: NoProps
  evalsweeper: NoProps
  paint: NoProps
  freecell: NoProps
  slop: NoProps
  gibson: NoProps
  'garbage-worm': NoProps
  screensaver: NoProps
  'dos-prompt': NoProps
  shutdown: NoProps
  align: NoProps
  'display-properties': NoProps
  /** `event`: display name of the conference the visitor came from. */
  'hardware-wizard': { event: string }
}

export type AppId = keyof AppPropsMap

/** What happens when a desktop icon, menu item or file is opened. */
export type Action =
  | { [K in AppId]: { type: 'app'; appId: K; props: AppPropsMap[K] } }[AppId]
  | { type: 'url'; url: string }
  | { type: 'error'; message: string }

export type OpenFn = <K extends AppId>(
  appId: K,
  ...args: Record<string, never> extends AppPropsMap[K]
    ? [props?: AppPropsMap[K]]
    : [props: AppPropsMap[K]]
) => void

/** A window's normal (non-maximized) rectangle in CSS px. `h` unset = auto. */
export interface Geom {
  x: number
  y: number
  w: number
  h?: number
}

export interface WindowState {
  id: string
  appId: AppId
  props: AppPropsMap[AppId]
  /** Cascade slot used for the window's initial position. */
  slot: number
  geom: Geom
  maximized: boolean
}

export interface AppComponentProps<P> {
  id: string
  props: P
  close: () => void
  update: (patch: Partial<P>) => void
}
