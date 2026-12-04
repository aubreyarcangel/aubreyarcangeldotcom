/**
 * The in-game help as data: controls, problems, tools, pickups and the About
 * paragraph. Only content that exists in the game today is listed. The
 * wording is the approved text (mixed case) plus a few short added lines,
 * marked "added" below, that the approved text lacked.
 */
import { getArt } from './art.ts'
import type { Surface } from './art.ts'
import { getSprites } from './sprites.ts'
import type { PickupKind, ProblemKind, ToolKind } from './sprites.ts'

export type SpriteKey =
  | `problem:${ProblemKind}`
  | `tool:${ToolKind}`
  | `pickup:${Extract<PickupKind, 'tokens' | 'context' | 'compaction' | 'skill' | 'sandbox' | 'gpu' | 'floppy'>}`
  | 'key:approval'
  | 'key:api'
  | 'switch:deploy'

export interface HelpEntry {
  name: string
  description: string
  /** Small label shown beside the name (a tool slot). */
  badge?: string
  sprite?: SpriteKey
}

export interface HelpGroup {
  title?: string
  entries: HelpEntry[]
}

export interface HelpSection {
  id: 'controls' | 'problems' | 'tools' | 'pickups' | 'about'
  title: string
  groups: HelpGroup[]
  /** Short lines under the entries. */
  notes: string[]
}

export const ABOUT_TEXT =
  'Slop 3D v0.1. A small first-person tidy-up game for an on-call engineer and a very helpful AI pair partner, built with a raycaster and a lot of Windows 95 affection. Every problem is a real failure mode, nobody is hurt, and everything gets resolved into a tidy file. Best played with sound off and the pager on.'

export const NO_CANVAS_MESSAGE = 'Slop 3D needs canvas support. Try a newer browser.'

/** Group titles of the Controls section; a touch screen lists its own controls first. */
const KEYBOARD_GROUP = 'Keyboard and mouse'
const PHONE_GROUP = 'Phone'

export const HELP_SECTIONS: readonly HelpSection[] = [
  {
    id: 'controls',
    title: 'Controls',
    groups: [
      {
        title: KEYBOARD_GROUP,
        entries: [
          { name: 'Arrows / WASD', description: 'Move' },
          { name: 'Shift', description: 'Run' },
          { name: 'Space or E', description: 'Use / open' },
          { name: 'F or click', description: 'Use tool' },
          { name: '1 2 3 4', description: 'Pick tool' },
          // added: H and F1 are how this panel opens.
          { name: 'H or F1', description: 'This help' },
          // added: sound is off until M is pressed.
          { name: 'M', description: 'Sound on or off. Sound is off by default.' },
        ],
      },
      {
        title: PHONE_GROUP,
        entries: [
          { name: 'Left pad', description: 'Moves and turns. Push it to the edge to run.' },
          { name: 'CHECK', description: 'Uses the tool in hand.' },
          { name: 'USE', description: 'Opens doors and flips the DEPLOY switch.' },
          { name: 'TOOL', description: 'Switches tools.' },
          // added: Web Audio on iPhone is muted by silent mode.
          { name: 'SOUND', description: 'Sound on or off. On iPhone, turn off silent mode to hear it.' },
          // added: the ? button opens this help.
          { name: '?', description: 'This help.' },
        ],
      },
    ],
    notes: [],
  },
  {
    id: 'problems',
    title: 'Problems',
    groups: [
      {
        entries: [
          { name: 'Slop', description: 'Shambling generated filler. Plenty of it, none of it urgent.', sprite: 'problem:slop' },
          {
            name: 'Hallucination',
            description: 'Appears from nowhere without a sound. Entirely confident, entirely wrong. Needs a source.',
            sprite: 'problem:hallucination',
          },
          {
            name: 'Runaway Loop',
            description: 'Fast, low to the ground, and keeps coming back for another turn.',
            sprite: 'problem:loop',
          },
          {
            name: 'Green PR',
            description: 'Looks fine. Passes the checks it was shown. Is not fine. Needs better evals.',
            sprite: 'problem:greenpr',
          },
          {
            name: 'Overthinker',
            description: 'Slow, and takes a lot of tool calls to resolve. Considering its options.',
            sprite: 'problem:overthinker',
          },
          {
            name: 'Sub-agent',
            description: 'Never works alone. Arrives in packs, each one sure it was delegated.',
            sprite: 'problem:subagent',
          },
          {
            name: 'Flaky Test',
            description: 'Passes. Fails. Passes. Only there some of the time, so catch it while it is.',
            sprite: 'problem:flakytest',
          },
          {
            name: 'Trash Mountain',
            description: 'The boss. A backlog of unreviewed generated files, folded into one very large pile.',
            sprite: 'problem:trashmountain',
          },
        ],
      },
    ],
    notes: ['Resolved problems turn into a tidy file with a green tick.'],
  },
  {
    id: 'tools',
    title: 'Tools',
    groups: [
      {
        entries: [
          {
            name: 'Linter',
            badge: '1',
            description: 'Cheap, quick, and picky about style. Good against Slop.',
            sprite: 'tool:linter',
          },
          {
            name: 'Unit Test',
            badge: '2',
            description: 'Checks one thing properly. Reliable against Runaway Loops.',
            sprite: 'tool:unittest',
          },
          {
            name: 'Eval Suite',
            badge: '3',
            description: 'Costs more tokens, covers more ground. Handles packs and Hallucinations.',
            sprite: 'tool:evals',
          },
          {
            name: 'Formal Verifier',
            badge: '4',
            description: 'Proves it. Slow and expensive. For the problems that will not move.',
            sprite: 'tool:verifier',
          },
        ],
      },
    ],
    // added: the Linter spends no tokens.
    notes: ['The Linter needs no tokens.'],
  },
  {
    id: 'pickups',
    title: 'Pickups',
    groups: [
      {
        title: 'Pickups',
        entries: [
          {
            name: 'Tokens',
            description: 'What your tools consume. Run out and the tool just sits there.',
            sprite: 'pickup:tokens',
          },
          { name: 'Context', description: 'Your health, shown as a percentage. Keep it above zero.', sprite: 'pickup:context' },
          {
            name: 'Compaction',
            description: 'A large context restore. Summarizes the past and makes room.',
            sprite: 'pickup:compaction',
          },
          {
            name: 'SKILL.md',
            description: 'A power-up. A page of instructions that makes you faster for a while.',
            sprite: 'pickup:skill',
          },
          { name: 'Sandbox', description: 'Protection. Anything that goes wrong in here stays in here.', sprite: 'pickup:sandbox' },
          {
            name: 'GPU',
            description: 'Collectible treasure. The hardware that makes all of this possible.',
            sprite: 'pickup:gpu',
          },
          {
            name: 'Floppy disk',
            description: 'Old backup. Bonus points. Nobody knows what is on it.',
            sprite: 'pickup:floppy',
          },
        ],
      },
      {
        title: 'Keys and the exit',
        entries: [
          { name: 'Approval key', description: 'Opens doors that ask "Approve? (Y/N)".', sprite: 'key:approval' },
          { name: 'API key', description: 'Opens doors that need credentials. Do not commit it.', sprite: 'key:api' },
          {
            name: 'DEPLOY switch',
            description: 'Wall switch at the end of each floor. Flip it to finish.',
            sprite: 'switch:deploy',
          },
        ],
      },
    ],
    // added: secret rooms exist behind some walls.
    notes: ['Some walls hide secret rooms. Press Use on a suspicious wall.'],
  },
  {
    id: 'about',
    title: 'About',
    groups: [],
    notes: [ABOUT_TEXT],
  },
]

/** The help sections for this device: on a touch screen the Phone controls come before the keyboard. */
export function helpSectionsFor(touch: boolean): readonly HelpSection[] {
  if (!touch) return HELP_SECTIONS
  const first = (t?: string) => (t === PHONE_GROUP ? 0 : t === KEYBOARD_GROUP ? 1 : 2)
  return HELP_SECTIONS.map((s) =>
    s.id === 'controls' ? { ...s, groups: [...s.groups].sort((a, b) => first(a.title) - first(b.title)) } : s,
  )
}

/** The baked sprite for a help entry, or undefined if the key names nothing. */
export function spriteSurface(key: SpriteKey): Surface | undefined {
  const [group, name] = key.split(':') as [string, string]
  const sprites = getSprites()
  const art = getArt()
  switch (group) {
    case 'problem': {
      const set = (sprites.problems as Record<string, { stand: Surface; walk: Surface[] } | undefined>)[name]
      // A Green PR stands disguised as a resolved file; help shows it found out, so the tell is left to find.
      return name === 'greenpr' ? set?.walk[0] : set?.stand
    }
    case 'tool':
      return (sprites.tools as Record<string, { icon: Surface } | undefined>)[name]?.icon
    case 'pickup':
      return (sprites.pickups as Record<string, Surface | undefined>)[name]
    case 'key':
      return (art.keys as Record<string, Surface | undefined>)[name]
    case 'switch':
      return name === 'deploy' ? art.walls[8] : undefined
    default:
      return undefined
  }
}
