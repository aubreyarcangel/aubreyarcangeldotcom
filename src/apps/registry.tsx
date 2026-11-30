import { List } from '@react95/core'
import type { Modal } from '@react95/core'
import { Computer } from '@react95/icons/Computer'
import { Computer2 } from '@react95/icons/Computer2'
import { Desk100 } from '@react95/icons/Desk100'
import { Freecell1 } from '@react95/icons/Freecell1'
import { CdMusic } from '@react95/icons/CdMusic'
import { Ie } from '@react95/icons/Ie'
import { Network3 } from '@react95/icons/Network3'
import { Mplayer10 } from '@react95/icons/Mplayer10'
import { Progman10 } from '@react95/icons/Progman10'
import { Progman4 } from '@react95/icons/Progman4'
import { Shell3210 } from '@react95/icons/Shell3210'
import { Sysmon1000 } from '@react95/icons/Sysmon1000'
import { Notepad } from '@react95/icons/Notepad'
import { RecycleFile } from '@react95/icons/RecycleFile'
import { RecycleFull } from '@react95/icons/RecycleFull'
import { User4 } from '@react95/icons/User4'
import type { ComponentProps, ComponentType } from 'react'
import { resolvePath, root } from '../fs.ts'
import { AlignProgress } from './AlignProgress.tsx'
import { Defrag } from './Defrag.tsx'
import { DosPrompt } from './DosPrompt.tsx'
import { DisplayProperties } from './DisplayProperties.tsx'
import { ErrorDialog } from './ErrorDialog.tsx'
import { Evalsweeper } from './Evalsweeper.tsx'
import { EvalsweeperIcon } from './EvalsweeperIcon.tsx'
import { Explorer } from './Explorer.tsx'
import { notepadIconFor } from './FileIcons.tsx'
import { FreeCell } from './freecell/FreeCell.tsx'
import { Gibson } from './Gibson.tsx'
import { GarbageWorm } from './GarbageWorm.tsx'
import { HardwareWizard } from './HardwareWizard.tsx'
import { HumanHardwareIcon } from './HardwareWizardIcon.tsx'
import { InternetExplorer } from './InternetExplorer.tsx'
import { MediaPlayer } from './MediaPlayer.tsx'
import { Notepad as NotepadApp } from './Notepad.tsx'
import { Paint } from './Paint.tsx'
import { PaintIcon } from './PaintIcon.tsx'
import { RecycleBin } from './RecycleBin.tsx'
import { Screensaver } from './Screensaver.tsx'
import { ShutDown } from './ShutDown.tsx'
import { SlopApp } from './slop/SlopApp.tsx'
import { SlopIcon } from './slop/SlopIcon.tsx'
import { SystemProperties } from './SystemProperties.tsx'
import { TaskManager } from './TaskManager.tsx'
import { Winamp } from './Winamp.tsx'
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
  /** Per-window title-bar/taskbar icon; falls back to `icon`. */
  windowIcon?: (props: AppPropsMap[K]) => IconComponent
  component: ComponentType<AppComponentProps<AppPropsMap[K]>>
  /** Initial size in px. Omit height to size to content (dialogs). */
  size: { width: number; height?: number }
  /** Smallest size the window can be resized to (title bar stays usable). */
  minSize?: { width: number; height: number }
  /** Phones: height follows the content (up to the available space) instead of `size.height`. */
  phoneAutoHeight?: boolean
  /** Not resizable or maximizable (the app sizes its own window via setGeom). */
  fixedSize?: boolean
  /** Only one window ever; opening again focuses it. */
  singleton?: boolean
  /** Opening with an equal key focuses the existing window instead. */
  instanceKey?: (props: AppPropsMap[K]) => string
  /** Small centered dialog: no minimize, Enter/Esc close it. */
  dialog?: boolean
  /** Invisible window: only a taskbar button and store entry (Webamp draws itself elsewhere). */
  ghost?: boolean
  /** No chrome at all (full-screen overlays). */
  bare?: boolean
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
    minSize: { width: 320, height: 220 },
    menu: fileMenu('Close'),
  },
  notepad: {
    id: 'notepad',
    title: ({ name }) => `${name} - Notepad`,
    icon: Notepad,
    windowIcon: ({ name }) => notepadIconFor(name),
    component: NotepadApp,
    size: { width: 440, height: 280 },
    minSize: { width: 260, height: 160 },
    phoneAutoHeight: true,
    instanceKey: ({ name }) => name,
    menu: fileMenu('Exit'),
  },
  'recycle-bin': {
    id: 'recycle-bin',
    title: () => 'Recycle Bin',
    icon: RecycleFull,
    component: RecycleBin,
    size: { width: 540, height: 300 },
    minSize: { width: 360, height: 200 },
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
  'display-properties': {
    id: 'display-properties',
    title: () => 'Display Properties',
    icon: Desk100,
    component: DisplayProperties,
    size: { width: 380 },
    singleton: true,
    dialog: true,
  },
  'internet-explorer': {
    id: 'internet-explorer',
    title: ({ pageTitle }) =>
      `${pageTitle ?? 'Under Construction'} - Microsoft Internet Explorer`,
    icon: Ie,
    component: InternetExplorer,
    // Old pages assumed 640-800 px; opening clamps this to the screen.
    size: { width: 840, height: 620 },
    minSize: { width: 320, height: 260 },
    singleton: true,
  },
  winamp: {
    id: 'winamp',
    title: () => 'Winamp',
    icon: CdMusic,
    component: Winamp,
    size: { width: 1, height: 1 },
    singleton: true,
    ghost: true,
  },
  'media-player': {
    id: 'media-player',
    title: () => 'never_gonna.avi - Media Player',
    icon: Mplayer10,
    component: MediaPlayer,
    size: { width: 480, height: 400 },
    minSize: { width: 320, height: 260 },
    singleton: true,
    menu: fileMenu('Close'),
  },
  'task-manager': {
    id: 'task-manager',
    title: () => 'Windows Task Manager',
    icon: Sysmon1000,
    component: TaskManager,
    size: { width: 440, height: 380 },
    minSize: { width: 320, height: 240 },
    singleton: true,
    menu: fileMenu('Exit Task Manager'),
  },
  'garbage-worm': {
    id: 'garbage-worm',
    title: () => 'garbage',
    icon: RecycleFile,
    component: GarbageWorm,
    size: { width: 440, height: 400 },
    minSize: { width: 300, height: 260 },
    singleton: true,
    menu: fileMenu('Close'),
  },
  defrag: {
    id: 'defrag',
    title: () => 'Disk Defragmenter - Context Window (C:)',
    icon: Shell3210,
    component: Defrag,
    size: { width: 540, height: 390 },
    minSize: { width: 400, height: 320 },
    singleton: true,
    menu: fileMenu('Exit'),
  },
  evalsweeper: {
    id: 'evalsweeper',
    title: () => 'Evalsweeper',
    icon: EvalsweeperIcon,
    component: Evalsweeper,
    size: { width: 258 },
    phoneAutoHeight: true,
    fixedSize: true,
    singleton: true,
  },
  paint: {
    id: 'paint',
    title: () => 'untitled - Paint',
    icon: PaintIcon,
    component: Paint,
    size: { width: 590, height: 470 },
    minSize: { width: 300, height: 280 },
    phoneAutoHeight: true,
    singleton: true,
  },
  freecell: {
    id: 'freecell',
    title: () => 'FreeCell',
    icon: Freecell1,
    component: FreeCell,
    size: { width: 640, height: 500 },
    minSize: { width: 360, height: 340 },
    singleton: true,
  },
  // Opened from its desktop icon, the Start menu, C:\SLOP3D.EXE, or by typing
  // `slop3d` (or `slop`) at the MS-DOS Prompt.
  slop: {
    id: 'slop',
    title: () => 'Slop 3D',
    icon: SlopIcon,
    component: SlopApp,
    // A 640x400 view (2x) plus chrome.
    size: { width: 660, height: 440 },
    minSize: { width: 300, height: 220 },
    phoneAutoHeight: true,
    singleton: true,
  },
  gibson: {
    id: 'gibson',
    title: () => 'The Gibson',
    icon: Network3,
    component: Gibson,
    size: { width: 600, height: 420 },
    minSize: { width: 280, height: 220 },
    singleton: true,
  },
  screensaver: {
    id: 'screensaver',
    title: () => 'Latent Space',
    icon: Progman4,
    component: Screensaver,
    size: { width: 1, height: 1 },
    singleton: true,
    bare: true,
    taskbar: false,
  },
  'dos-prompt': {
    id: 'dos-prompt',
    title: () => 'MS-DOS Prompt',
    icon: Progman10,
    component: DosPrompt,
    size: { width: 580, height: 340 },
    minSize: { width: 300, height: 180 },
    menu: fileMenu('Close'),
  },
  shutdown: {
    id: 'shutdown',
    title: () => 'Shut Down Windows',
    icon: Computer2,
    component: ShutDown,
    size: { width: 400 },
    singleton: true,
    dialog: true,
    taskbar: false,
  },
  align: {
    id: 'align',
    title: () => 'Align',
    icon: Computer2,
    component: AlignProgress,
    size: { width: 300 },
    singleton: true,
    dialog: true,
    taskbar: false,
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
  // Opened only by an event QR code (lib/eventRef.ts); no icon, menu or command.
  'hardware-wizard': {
    id: 'hardware-wizard',
    title: () => 'Add New Hardware Wizard',
    icon: HumanHardwareIcon,
    component: HardwareWizard,
    size: { width: 400 },
    singleton: true,
    dialog: true,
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

