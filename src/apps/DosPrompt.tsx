import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ABOUT_ME_TEXT, root } from '../fs.ts'
import type { FsNode } from '../fs.ts'
import { useWindows } from '../wm/context.ts'
import './dos.css'
import type { Action, AppComponentProps, AppPropsMap } from './types.ts'

interface Props extends AppComponentProps<AppPropsMap['dos-prompt']> {
  /** MS-DOS mode: covers the screen, no window chrome. */
  fullscreen?: boolean
  /** Called by `exit` / `win` in fullscreen mode. */
  onExit?: () => void
}

interface Cwd {
  drive: string
  /** Folder names below the drive root. */
  segs: string[]
}

const BANNER = [
  'Aubrey OS [Version 4.00.950]',
  '(C) Copyright Aubrey Arcangel 1981-1995.',
  '',
]

const driveNode = (letter: string): FsNode | undefined =>
  root.children?.find(
    (n) =>
      n.addr === `${letter}:` || n.name.endsWith(`(${letter}:)`),
  )

/** Programs you can start by name (with or without .exe). */
const PROGRAMS: Record<string, Action> = {
  winamp: { type: 'app', appId: 'winamp', props: {} },
  taskmgr: { type: 'app', appId: 'task-manager', props: {} },
  defrag: { type: 'app', appId: 'defrag', props: {} },
  explorer: { type: 'app', appId: 'explorer', props: { path: [] } },
  iexplore: { type: 'app', appId: 'internet-explorer', props: {} },
  notepad: {
    type: 'app',
    appId: 'notepad',
    props: { name: 'Untitled', text: '' },
  },
  scrnsave: { type: 'app', appId: 'screensaver', props: {} },
  evalsweeper: { type: 'app', appId: 'evalsweeper', props: {} },
  evalswp: { type: 'app', appId: 'evalsweeper', props: {} },
  display: { type: 'app', appId: 'display-properties', props: {} },
  desk: { type: 'app', appId: 'display-properties', props: {} },
  control: { type: 'app', appId: 'explorer', props: { path: ['Control Panel'] } },
  freecell: { type: 'app', appId: 'freecell', props: {} },
  slop3d: { type: 'app', appId: 'slop', props: {} },
  slop: { type: 'app', appId: 'slop', props: {} },
}

const UNITS: Record<string, number> = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }
function bytesOf(n: FsNode): number {
  if (n.name === 'About Me.txt') return ABOUT_ME_TEXT.length
  const m = n.size?.match(/^([\d.]+)\s*(KB|MB|GB)$/)
  return m ? Math.round(parseFloat(m[1]) * UNITS[m[2]]) : 0
}
const fmt = (n: number) => n.toLocaleString('en-US')

/** 8.3-style short name for long names, Win95 `dir` style. */
function shortName(name: string): [string, string] {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot + 1) : ''
  const clean = base.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase()
  const needsTilde = base.length > 8 || /[^A-Za-z0-9_-]/.test(base) || ext.length > 3
  return [
    needsTilde ? `${clean.slice(0, 6)}~1` : clean,
    ext.slice(0, 3).toUpperCase(),
  ]
}

function dosDate(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())}-${String(d.getFullYear()).slice(2)}`
}

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The four most common passwords, per a certain 1995 sysadmin. */
const GIBSON_PASSWORDS = ['love', 'sex', 'secret', 'god']

export function DosPrompt({ close, fullscreen, onExit }: Props) {
  const { open, windows, update } = useWindows()
  const [cwd, setCwd] = useState<Cwd>({ drive: 'C', segs: [] })
  const [lines, setLines] = useState<string[]>(BANNER)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  /** The next line typed is the GIBSON password: masked, not in history. */
  const [askPassword, setAskPassword] = useState(false)
  /** Set by `gibson` so the password line follows its output directly. */
  const passwordNext = useRef(false)
  const history = useRef<string[]>([])
  const histPos = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const prompt = `${cwd.drive}:\\${cwd.segs.join('\\')}${cwd.segs.length ? '\\' : ''}>`

  // Keep the newest output in view.
  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight })
  }, [lines, busy])

  const print = (...out: string[]) =>
    setLines((l) => [...l, ...out.flatMap((s) => s.split('\n'))])

  const exit = () => (fullscreen ? onExit?.() : close())

  /** Walk `segs` from a drive's root; undefined if any step isn't a folder. */
  const nodeAt = (drive: string, segs: string[]): FsNode | undefined => {
    let node = driveNode(drive)
    for (const s of segs) {
      node = node?.children?.find(
        (c) => c.name.toLowerCase() === s.toLowerCase() && c.children,
      )
      if (!node) return undefined
    }
    return node?.children ? node : undefined
  }

  /** Resolve a DOS path like `C:\WEIGHTS`, `..` or `weights` against cwd. */
  const resolve = (arg: string): (Cwd & { node: FsNode }) | string => {
    let drive = cwd.drive
    let rest = arg
    const m = arg.match(/^([a-zA-Z]):(.*)$/)
    if (m) {
      drive = m[1].toUpperCase()
      rest = m[2]
    }
    if (!driveNode(drive)?.children) return `Invalid drive specification`
    let segs = rest.startsWith('\\') || rest.startsWith('/') ? [] : m && m[1].toUpperCase() !== cwd.drive ? [] : [...cwd.segs]
    for (const part of rest.split(/[\\/]/).filter(Boolean)) {
      if (part === '.') continue
      if (part === '..') segs.pop()
      else segs = [...segs, part]
    }
    const node = nodeAt(drive, segs)
    if (!node) return 'Invalid directory'
    // Normalise folder names to their real casing.
    const real: string[] = []
    let cur = driveNode(drive)!
    for (const s of segs) {
      cur = cur.children!.find((c) => c.name.toLowerCase() === s.toLowerCase())!
      real.push(cur.name)
    }
    return { drive, segs: real, node }
  }

  const dir = (arg: string) => {
    const target = resolve(arg || '.')
    if (typeof target === 'string') return print('File not found')
    const { drive, segs, node } = target
    const items = node.children ?? []
    const path = `${drive}:\\${segs.join('\\')}`
    const out = [
      ` Volume in drive ${drive} has no label`,
      ' Volume Serial Number is 4096-AGI0',
      ` Directory of ${path}`,
      '',
    ]
    const row = (name: string, ext: string, mid: string, long = '') =>
      `${name.padEnd(9)}${ext.padEnd(4)}${mid.padStart(14)}  ${dosDate()}  12:00a ${long}`.trimEnd()
    if (segs.length) {
      out.push(row('.', '', '<DIR>'), row('..', '', '<DIR>'))
    }
    let files = 0
    let total = 0
    let dirs = 0
    for (const n of items) {
      const [base, ext] = shortName(n.name)
      const longName = n.name.toUpperCase() === `${base}${ext ? `.${ext}` : ''}` ? '' : n.name
      if (n.children) {
        dirs++
        out.push(row(base, ext, '<DIR>', longName))
      } else {
        files++
        const b = bytesOf(n)
        total += b
        out.push(row(base, ext, fmt(b), longName))
      }
    }
    const free =
      drive === 'C' ? '(-39,500,000,000 bytes free)' : '0 bytes free'
    out.push(
      `${String(files).padStart(9)} file(s)${fmt(total).padStart(16)} bytes`,
      `${String(dirs).padStart(9)} dir(s)${free.padStart(32)}`,
      '',
    )
    print(...out)
  }

  const typeFile = async (arg: string) => {
    if (!arg) return print('Required parameter missing')
    const node = nodeAt(cwd.drive, cwd.segs)?.children?.find(
      (c) => c.name.toLowerCase() === arg.toLowerCase(),
    )
    if (!node) return print('File not found - ' + arg.toUpperCase())
    if (node.children || node.open?.type !== 'app' || node.open.appId !== 'notepad')
      return print('Access denied')
    const p = node.open.props
    if (p.text !== undefined) return print(p.text, '')
    if (p.src) {
      try {
        const res = await fetch(p.src)
        if (!res.ok) throw new Error(String(res.status))
        print(await res.text())
      } catch {
        print('Error reading file')
      }
    }
  }

  const launch = (name: string): boolean => {
    const key = name.toLowerCase().replace(/\.(exe|com|scr|cpl)$/, '')
    const action = PROGRAMS[key]
    if (!action) return false
    if (fullscreen) {
      print('Cannot start Windows programs in MS-DOS mode. Type EXIT to return.')
    } else if (action.type === 'app') {
      ;(open as (id: string, props: unknown) => void)(action.appId, action.props)
      print(`Starting ${name.toUpperCase()}...`)
    } else if (action.type === 'error') {
      open('error-dialog', { message: action.message })
      print(`Starting ${name.toUpperCase()}...`)
    }
    return true
  }

  /** Opens the Gibson window; false in MS-DOS mode, where it can't. */
  const openGibson = (): boolean => {
    if (fullscreen) {
      print('Cannot start Windows programs in MS-DOS mode. Type EXIT to return.')
      return false
    }
    open('gibson')
    return true
  }

  const run = async (raw: string) => {
    const cmdline = raw.trim().replace(/^(cd)(\.\.|\\|\/)/i, '$1 $2')
    if (!cmdline) return
    const [head, ...rest] = cmdline.split(/\s+/)
    const cmd = head.toLowerCase()
    const arg = rest.join(' ')
    const lower = cmdline.toLowerCase()

    // Easter egg phrase: matched on the whole line, not the first word.
    const phrase = lower.replace(/[!.]+$/, '').replace(/\s+/g, ' ')
    if (phrase === 'hack the planet' || phrase === 'hacktheplanet') {
      if (!fullscreen) print('Planet hacked. Skipping the password.')
      openGibson()
      return
    }

    if (/^[a-z]:$/i.test(cmdline)) {
      const letter = cmdline[0].toUpperCase()
      if (letter === 'A') return print('Not ready reading drive A', 'Abort, Retry, Fail?')
      const node = driveNode(letter)
      if (letter === 'G' && node?.open?.type === 'error') return print(node.open.message)
      if (!node?.children) return print('Invalid drive specification')
      return setCwd({ drive: letter, segs: [] })
    }

    switch (cmd) {
      case 'help':
        return print(
          'Commands: CD, CLS, DATE, DIR, ECHO, EXIT, HELP, MEM, START, TYPE, VER',
          'Drives: A: C: D: G:   Programs: WINAMP, TASKMGR, DEFRAG, EXPLORER, NOTEPAD, EVALSWEEPER, FREECELL, SLOP3D, DISPLAY, CONTROL',
          'There are other commands. They are not here because there is no room.',
        )
      case 'cls':
        return setLines([])
      case 'ver':
        return print('', 'Aubrey OS [Version 4.00.950]', '')
      case 'echo':
        return print(arg || 'ECHO is on')
      case 'date': {
        const now = new Date()
        const p = (n: number) => String(n).padStart(2, '0')
        return print(
          `Current date is ${now.toLocaleDateString('en-US', { weekday: 'short' })} ${p(now.getMonth() + 1)}-${p(now.getDate())}-${now.getFullYear()}`,
        )
      }
      case 'time':
        return print(`Current time is ${new Date().toLocaleTimeString('en-US')}`)
      case 'mem':
        return print(
          '',
          'Memory Type         Total       Used       Free',
          '----------------  --------   --------   --------',
          'Conventional          640K       639K         1K',
          'Extended            15,744K     15,743K         1K',
          '----------------  --------   --------   --------',
          'Total memory        16,384K     16,382K         2K',
          '',
          'Context window       640K (the first 639K are AGENTS.md)',
          'GPUs                    0',
          '',
        )
      case 'dir':
        return dir(arg)
      case 'cd':
      case 'chdir': {
        if (!arg) return print(prompt.slice(0, -1))
        const t = resolve(arg)
        if (typeof t === 'string') return print(t)
        return setCwd({ drive: t.drive, segs: t.segs })
      }
      case 'type':
        return typeFile(arg)
      case 'exit':
        return exit()
      case 'win':
        if (fullscreen) return exit()
        return print('You are already running Windows.')
      case 'start': {
        if (!arg) return print('Usage: START <program>')
        if (/^latent space(\.scr)?$/i.test(arg)) {
          launch('scrnsave')
          return
        }
        return launch(arg) ? undefined : print('Bad command or file name')
      }
      case 'iexplore':
      case 'iexplore.exe': {
        if (!arg || fullscreen) {
          launch(cmd)
          return
        }
        // Opens IE at the address, or re-aims the one already open.
        const req = Date.now()
        const ie = windows.find((w) => w.appId === 'internet-explorer')
        if (ie) update(ie.id, { url: arg, req })
        open('internet-explorer', { url: arg, req })
        return print('Starting IEXPLORE...')
      }
      // Easter eggs: deliberately missing from HELP.
      case 'gibson':
        print('Connecting to GIBSON (4,096 GPUs, none of them idle)...')
        passwordNext.current = true
        setAskPassword(true)
        return
      case 'zerocool':
        return print(
          'CASE NO. 95-1507        IN RE: "ZERO COOL", A MINOR',
          'Charge:    crashed 1,507 eval runs in one day',
          'Finding:   all of them, including the baseline',
          'Sentence:  may not own or operate a GPU until age 18',
          'Note:      defendant asked if CPU inference counts. It does.',
        )
      case 'crashoverride':
        return print(
          'CRASH OVERRIDE: same defendant, now 18, new handle.',
          'GPU ban: expired.',
          'Prod access: denied. See ZEROCOOL.',
        )
      case 'nvidia-smi':
        return print(
          '',
          '+-----------------------------------------------------------+',
          '| NVIDIA-SMI 1.0     Driver Version: 3dfx 1.02    CUDA: n/a |',
          '|--------------------+--------------------+-----------------|',
          '| GPU  Name          | Memory-Usage       | GPU-Util        |',
          '|====================+====================+=================|',
          '|   0  3dfx Voodoo   |    4MiB /    4MiB  |      100%       |',
          '|      4 MB          |                    |                 |',
          '+--------------------+--------------------+-----------------+',
          '| Processes:                                     GPU Memory |',
          '|   0   SOL.EXE                                       4MiB  |',
          '+-----------------------------------------------------------+',
          '',
        )
      case 'pip':
        return print(
          lower.startsWith('pip install')
            ? [
                `Collecting ${rest.slice(1).join(' ') || 'agi'}`,
                '  Downloading agi-0.0.1.tar.gz (640 kB)',
                'Please insert floppy disk 2 of 4,096 into drive A:',
              ].join('\n')
            : 'Usage: pip install <package>   (requires floppy disks)',
        )
      case 'python':
      case 'python3':
        return print(
          'Python 1.2 (Apr 1995) [MSC 32 bit (Intel)]',
          '>>> import torch',
          'MemoryError: need 2,147,483,648 bytes, have 16,777,216',
          '>>> exit()',
        )
      case 'claude':
        return print('Claude Code requires Windows 10 or later. You are on Windows 95.', 'Press any key to feel behind.')
      case 'codex':
        return print('codex: the sandbox is this computer. Approve changes to this computer? (n)')
      case 'ollama':
        return print('Error: could not connect to ollama app, is it running?', '(it needs 40 GB; this computer has 16 MB)')
      case 'sudo':
        return print('Bad command or file name. Nice try.')
      case 'format':
        return print('Access denied. The weights stay.')
      case 'git':
        return print(
          /push\s+(.*\s)?(--force|-f)\b/.test(lower)
            ? 'Not on a Friday.'
            : 'Bad command or file name',
        )
      case 'ping': {
        const host = rest[0] ?? 'agi'
        print('', `Pinging ${host} [0.0.0.0] with 32 bytes of data:`, '')
        setBusy(true)
        for (let i = 0; i < 4; i++) {
          if (!prefersReducedMotion()) await wait(700)
          if (!alive.current) return
          print('Request timed out.')
        }
        if (host.toLowerCase() === 'agi') {
          print('', 'Estimated arrival: 2 years (as of every year)', '')
        } else print('')
        return
      }
      default:
        if (launch(cmd)) return
        return print('Bad command or file name')
    }
  }

  /** Exactly one blank line after every command's output, as DOS does
   *  (outputs differ in whether they end with one). */
  const endBlock = () =>
    setLines((l) => {
      if (l.length === 0) return l
      const t = [...l]
      while (t.length && t[t.length - 1] === '') t.pop()
      return [...t, '']
    })

  const refocus = () => requestAnimationFrame(() => inputRef.current?.focus())

  const submitPassword = (pw: string | null) => {
    setText('')
    setAskPassword(false)
    print(`Password: ${'*'.repeat(pw?.length ?? 0)}`)
    const guess = pw?.trim().toLowerCase() ?? ''
    if (!guess) {
      print('Connection closed.')
    } else if (GIBSON_PASSWORDS.includes(guess)) {
      print(
        'Access granted.',
        'That is one of the four most common passwords. Change it after the heist.',
      )
      openGibson()
    } else {
      print(
        'Access denied.',
        'Hint: the admin used one of the four most common passwords. Two of them are three letters long.',
      )
    }
    endBlock()
    histPos.current = history.current.length
    refocus()
  }

  const submit = async () => {
    const cmd = text
    setText('')
    print(`${prompt}${cmd}`)
    if (cmd.trim()) {
      history.current.push(cmd)
    }
    histPos.current = history.current.length
    setBusy(true)
    try {
      await run(cmd)
    } finally {
      // Not after CLS or an empty line.
      if (alive.current && cmd.trim() && !passwordNext.current) endBlock()
      passwordNext.current = false
      if (alive.current) {
        setBusy(false)
        refocus()
      }
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (askPassword) {
      // Enter submits, Escape cancels (and must not close the window); no
      // history recall into a password field.
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        submitPassword(e.key === 'Enter' ? text : null)
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
      }
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (!busy) void submit()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const h = history.current
      histPos.current = Math.min(
        Math.max(histPos.current + (e.key === 'ArrowUp' ? -1 : 1), 0),
        h.length,
      )
      setText(h[histPos.current] ?? '')
    } else if (e.key === 'Escape' && fullscreen) {
      e.preventDefault()
    }
  }

  return (
    <div
      ref={boxRef}
      className={`dos${fullscreen ? ' dos--full' : ''}`}
      onClick={() => {
        // Clicking anywhere focuses the prompt, unless the user is selecting text.
        if (!window.getSelection()?.toString()) inputRef.current?.focus()
      }}
    >
      {lines.length > 0 && <pre className='dos-out'>{lines.join('\n')}</pre>}
      <label className='dos-line'>
        <span>{askPassword ? 'Password: ' : prompt}</span>
        <span className='dos-field'>
          <input
            ref={inputRef}
            className={`dos-input${askPassword ? ' dos-input--masked' : ''}`}
            data-autofocus
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            autoFocus={fullscreen}
            spellCheck={false}
            autoCapitalize='off'
            autoCorrect='off'
            autoComplete='off'
            enterKeyHint='go'
            aria-label={askPassword ? 'Password' : 'MS-DOS command line'}
          />
          {askPassword && (
            <span className='dos-mask' aria-hidden>
              {'*'.repeat(text.length)}
            </span>
          )}
        </span>
      </label>
    </div>
  )
}
