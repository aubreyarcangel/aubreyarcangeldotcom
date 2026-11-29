import { List } from '@react95/core'
import type { Modal } from '@react95/core'
import { Computer } from '@react95/icons/Computer'
import { Computer2 } from '@react95/icons/Computer2'
import { Ie } from '@react95/icons/Ie'
import { Notepad } from '@react95/icons/Notepad'
import { RecycleFull } from '@react95/icons/RecycleFull'
import { User4 } from '@react95/icons/User4'
import type { ComponentProps, ComponentType } from 'react'
import { resolvePath, root } from '../fs.ts'
import { ErrorDialog } from './ErrorDialog.tsx'
import { Explorer } from './Explorer.tsx'
import { InternetExplorer } from './InternetExplorer.tsx'
import { Notepad as NotepadApp } from './Notepad.tsx'
import { RecycleBin } from './RecycleBin.tsx'
import { SystemProperties } from './SystemProperties.tsx'
import type {
  AppComponentProps,
  AppId,
  AppPropsMap,
  IconComponent,
} from './types.ts'

type ModalMenus = NonNullable<ComponentProps<typeof Modal>['menu']>

export interface AppDef<K extends AppId> {
  id: K
  title: (props: AppPropsMap[K]) => string
  icon: IconComponent
  component: ComponentType<AppComponentProps<AppPropsMap[K]>>
  /** Initial size in px. Omit height to size to content (dialogs). */
  size: { width: number; height?: number }
  /** Only one window ever; opening again focuses it. */
  singleton?: boolean
  /** Opening with an equal key focuses the existing window instead. */
  instanceKey?: (props: AppPropsMap[K]) => string
  /** Small centered dialog: no minimize, Enter/Esc close it. */
  dialog?: boolean
  /** Set false to keep the window off the taskbar. */
  taskbar?: boolean
  menu?: (win: { close: () => void }) => ModalMenus
}

/**
 * To add an app: add its props to AppPropsMap in ./types.ts, write a
 * component, and add one entry here.
 */
export const registry: { [K in AppId]: AppDef<K> } = {
  explorer: {
    id: 'explorer',
    title: ({ path }) => (resolvePath(path) ?? [root]).at(-1)!.name,
    icon: Computer,
    component: Explorer,
    size: { width: 500, height: 360 },
    menu: fileMenu('Close'),
  },
  notepad: {
    id: 'notepad',
    title: ({ name }) => `${name} - Notepad`,
    icon: Notepad,
    component: NotepadApp,
    size: { width: 440, height: 280 },
    instanceKey: ({ name }) => name,
    menu: fileMenu('Exit'),
  },
  'recycle-bin': {
    id: 'recycle-bin',
    title: () => 'Recycle Bin',
    icon: RecycleFull,
    component: RecycleBin,
    size: { width: 540, height: 300 },
    singleton: true,
    menu: fileMenu('Close'),
  },
  'system-properties': {
    id: 'system-properties',
    title: () => 'System Properties',
    icon: Computer2,
    component: SystemProperties,
    size: { width: 340, height: 330 },
    singleton: true,
    dialog: true,
  },
  'internet-explorer': {
    id: 'internet-explorer',
    title: () => 'Under Construction - Microsoft Internet Explorer',
    icon: Ie,
    component: InternetExplorer,
    size: { width: 680, height: 480 },
    singleton: true,
    menu: fileMenu('Close'),
  },
  'error-dialog': {
    id: 'error-dialog',
    title: ({ title }) => title ?? 'Error',
    icon: User4,
    component: ErrorDialog,
    size: { width: 320 },
    instanceKey: ({ message }) => message,
    dialog: true,
    taskbar: false,
  },
}

function fileMenu(exitLabel: string): AppDef<AppId>['menu'] {
  return ({ close }) => [
    {
      name: 'File',
      list: (
        <List>
          <List.Item onClick={close}>{exitLabel}</List.Item>
        </List>
      ),
    },
  ]
}

/** Erased lookup for code that handles any window (key and props are paired by construction). */
export function getApp(id: AppId): AppDef<AppId> {
  return registry[id] as unknown as AppDef<AppId>
}

