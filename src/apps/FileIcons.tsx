import { Notepad } from '@react95/icons/Notepad'
import { WIN95_PALETTE, pixelIcon } from './pixelIcon.tsx'
import type { IconComponent } from './types.ts'

// Original 32x32 pixel art for the special text files. Each grid row is one
// pixel row; letters are WIN95_PALETTE keys, '.' is transparent.

/** About Me.txt: a page with a framed portrait (a generic figure). */
export const AboutMeIcon = pixelIcon(
  [
  '................................',
  '....KKKKKKKKKKKKKKKKK...........',
  '....KWWWWWWWWWWWWWWWKK..........',
  '....KWKKKKKKKKKKKKWWKSK.........',
  '....KWKCCCCCCCCCCKWWKSSK........',
  '....KWKCCCCHHHCCCKWWKSSSK.......',
  '....KWKCCCHHHHHCCKWWKSSSSK......',
  '....KWKCCCHFFFHCCKWWKKKKKKK.....',
  '....KWKCCCFKFKFCCKWWWWWWWWK.....',
  '....KWKCCCFFFFFCCKWNNNNNWWKG....',
  '....KWKCCCCFMFCCCKWWWWWWWWKG....',
  '....KWKCCCCCFCCCCKWGGGGWWWKG....',
  '....KWKCCRRRRRRRCKWWWWWWWWKG....',
  '....KWKCRRRRRRRRRKWGGGGGWWKG....',
  '....KWKKKKKKKKKKKKWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWNNNNNNNNNNNNNNNNNWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGGGWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGGGGGWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGGGGWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KKKKKKKKKKKKKKKKKKKKKKKG....',
  '......GGGGGGGGGGGGGGGGGGGGGG....',
  ],
  WIN95_PALETTE,
)

/** AGENTS.md: a page with a friendly robot head. */
export const AgentsMdIcon = pixelIcon(
  [
  '................................',
  '....KKKKKKKKKKKKKKKKK...........',
  '....KWWWWWWWWWWWWWWWKK..........',
  '....KWWWWWWWWWWWWWWWKSK.........',
  '....KWWWWWWWWWWWWWWWKSSK........',
  '....KWWWWWWWWWYYWWWWKSSSK.......',
  '....KWWWWWWWWWYYWWWWKSSSSK......',
  '....KWWWWWWWWWWKWWWWKKKKKKK.....',
  '....KWWWWWWWWWWKWWWWWWWWWWK.....',
  '....KWWWWWKKKKKKKKKKWWWWWWKG....',
  '....KWWWWKCCCCCCCCCBKWWWWWKG....',
  '....KWWWSKCBBBBBBBBNKSWWWWKG....',
  '....KWWWSKCBYYBBYYBNKSWWWWKG....',
  '....KWWWSKCBYYBBYYBNKSWWWWKG....',
  '....KWWWSKCBBBBBBBBNKSWWWWKG....',
  '....KWWWWKCBWKWKWKBNKWWWWWKG....',
  '....KWWWWKCBBBBBBBBNKWWWWWKG....',
  '....KWWWWKNNNNNNNNNNKWWWWWKG....',
  '....KWWWWWKKKKKKKKKKWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGGGGGWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGGWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWGGGGGGGGGGGGGGGGWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KWWWWWWWWWWWWWWWWWWWWWKG....',
  '....KKKKKKKKKKKKKKKKKKKKKKKG....',
  '......GGGGGGGGGGGGGGGGGGGGGG....',
  ],
  WIN95_PALETTE,
)

/** SYSTEM PROMPT.txt: a classified page with its padlock hanging open. */
export const SystemPromptIcon = pixelIcon(
  [
  '................................',
  '....KKKKKKKKKKKKKKKKK...........',
  '....KWWWWWWWWWWWWWWWKK..........',
  '....KWWWWWWWWWWWWWWWKSK.........',
  '....KWWGGGGGGGGGGGWWKSSK........',
  '....KWWWWWWWWWWWWWWWKSSSK.......',
  '....KWWGGGGGGGGGWWWWKSSSSK......',
  '....KWWWWWWWWWWWWWWWKKKKKKK.....',
  '....KKKKKKKKKKKKKKKKKKKKKKK.....',
  '....RRRRRRRRRRRRRRRRRRRRRRRG....',
  '....RRRRRRRRRRRRRRRRRRRRRRRG....',
  '....RRWWWRWWWRWWRWWWRWWWRRRG....',
  '....RRRRRRRRRRRRRRRRRRRRRRRG....',
  '....MMMMMMMMMMMMMMMMMMMMMMMG....',
  '....KKKKKKKKKKKKKKKKKKKKKKKG....',
  '....KWWWWWWWWWWWWWWWKSSSSSKG....',
  '....KWWWWWWWWWWWWWWKSGKKKGGK....',
  '....KWWGGGGGGGGGGWWKSKWWWKGK....',
  '....KWWWWWWWWWWWWWWKSKWWWKGK....',
  '....KWWGGGGGGGGWWWWKSKWWWKKK....',
  '....KWWWWWWWWWWWWWWKSKWWWWKG....',
  '....KWWGGGGGGGGGGWWKSKWWWWKG....',
  '....KWWWWWWWWWWWWWWKSKWWWWKG....',
  '....KWWGGGGGGGWWWWKKKKKKKKKKK...',
  '....KWWWWWWWWWWWWWKWWWWWWWWYK...',
  '....KWWGGGGGGGGGWWKWYYKKKYYOK...',
  '....KWWWWWWWWWWWWWKWYYKKKYYOK...',
  '....KWWGGGGGGWWWWWKWYYYKYYYOK...',
  '....KWWWWWWWWWWWWWKWYYYKYYYOK...',
  '....KWWWWWWWWWWWWWKWYYYYYYYOK...',
  '....KKKKKKKKKKKKKKKOOOOOOOOOK...',
  '......GGGGGGGGGGGGKKKKKKKKKKK...',
  ],
  WIN95_PALETTE,
)

const BY_NAME: Record<string, IconComponent> = {
  'About Me.txt': AboutMeIcon,
  'AGENTS.md': AgentsMdIcon,
  'SYSTEM PROMPT.txt': SystemPromptIcon,
}

/** Title-bar/taskbar icon for a Notepad window showing `name`. */
export const notepadIconFor = (name: string): IconComponent =>
  BY_NAME[name] ?? Notepad
