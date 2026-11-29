import type { AppId } from '../apps/types.ts'

/**
 * Friendly, stable names sent to analytics as the `app_id` value, so reports
 * read "MS-DOS Prompt" instead of "dos-prompt". Static on purpose: window
 * titles can be dynamic (file names, page titles) and must not leave the page.
 * `Record<AppId, string>` makes a new app fail the build until it is named.
 */
export const APP_NAMES: Record<AppId, string> = {
  explorer: 'Explorer',
  notepad: 'Notepad',
  'recycle-bin': 'Recycle Bin',
  'system-properties': 'System Properties',
  'internet-explorer': 'Internet Explorer',
  'error-dialog': 'Error dialog',
  winamp: 'Winamp',
  'media-player': 'Media Player',
  'task-manager': 'Task Manager',
  defrag: 'Disk Defragmenter',
  evalsweeper: 'Evalsweeper',
  paint: 'Paint',
  freecell: 'FreeCell',
  slop: 'Slop 3D',
  gibson: 'The Gibson',
  'garbage-worm': 'Garbage file',
  screensaver: 'Latent Space',
  'dos-prompt': 'MS-DOS Prompt',
  shutdown: 'Shut Down',
  align: 'Align progress',
  'display-properties': 'Display Properties',
  'hardware-wizard': 'Hardware Wizard',
}

export const appName = (id: AppId): string => APP_NAMES[id]
