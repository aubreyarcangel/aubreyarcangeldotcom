/**
 * Headless Chrome over the DevTools protocol, with no dependencies: Node's
 * global WebSocket and fetch. `launchChrome` starts Chrome on a fresh temp
 * profile and a free debugging port; `close()` always takes it down, and a
 * process-exit hook does too if the script ends any other way.
 */
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
/** A sleep that does not keep the process alive, for timeouts raced against an exit. */
const grace = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref())

const MAC_CHROME = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
]
const PATH_CHROME = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']

/** The Chrome binary: CHROME_PATH, then the macOS app, then a Chrome or Chromium on PATH. */
export function findChrome(): string {
  const env = process.env.CHROME_PATH
  if (env) {
    if (!existsSync(env)) throw new Error(`CHROME_PATH is set to ${env}, which does not exist`)
    return env
  }
  const mac = MAC_CHROME.find((p) => existsSync(p))
  if (mac) return mac
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  for (const name of PATH_CHROME) {
    for (const dir of dirs) if (existsSync(join(dir, name))) return join(dir, name)
  }
  throw new Error(`Chrome not found. Set CHROME_PATH to a Chrome or Chromium binary (looked for the macOS app and ${PATH_CHROME.join(', ')} on PATH)`)
}

export interface Chrome {
  /** Open a DevTools session on the browser's first page. */
  page(): Promise<Page>
  /** Close Chrome (gracefully, then by signal) and delete the temp profile. Safe to call twice. */
  close(): Promise<void>
}

/** Send a signal to a child process. */
const signal = (p: ChildProcess, sig: NodeJS.Signals) => p.kill(sig)

/** Live Chrome processes and their temp profiles. */
const running = new Map<ChildProcess, string>()
let hooked = false
function hookExit() {
  if (hooked) return
  hooked = true
  // Last resort: whatever ends the script, no Chrome outlives it.
  process.on('exit', () => {
    for (const [p, profile] of running) {
      signal(p, 'SIGKILL')
      rmSync(profile, { recursive: true, force: true })
    }
  })
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(sig, () => {
      console.error(`\n${sig}: closing Chrome`)
      process.exit(130)
    })
  }
}

export async function launchChrome(width = 1280, height = 800): Promise<Chrome> {
  const bin = findChrome()
  hookExit()
  const profile = mkdtempSync(join(tmpdir(), 'slop-chrome-'))
  const proc = spawn(bin, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
    // CI runners (GitHub's ubuntu-latest) cannot start Chrome's sandbox.
    ...(process.env.CI ? ['--no-sandbox'] : []),
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  running.set(proc, profile)
  let stderr = ''
  proc.stderr?.on('data', (d: Buffer) => { stderr = (stderr + d.toString()).slice(-4000) })
  const exited = new Promise<void>((r) => proc.once('exit', () => { running.delete(proc); r() }))

  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    if (proc.exitCode === null && proc.signalCode === null) {
      signal(proc, 'SIGTERM')
      await Promise.race([exited, grace(3000)])
      if (proc.exitCode === null && proc.signalCode === null) {
        signal(proc, 'SIGKILL')
        await Promise.race([exited, grace(2000)])
      }
    }
    running.delete(proc)
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }

  try {
    // Chrome writes the port it picked to DevToolsActivePort in the profile.
    const portFile = join(profile, 'DevToolsActivePort')
    let port = 0
    for (let i = 0; i < 100 && !port; i++) {
      if (proc.exitCode !== null) throw new Error(`Chrome exited at start:\n${stderr}`)
      if (existsSync(portFile)) port = Number(readFileSync(portFile, 'utf8').split('\n')[0])
      if (!port) await sleep(100)
    }
    if (!port) throw new Error(`Chrome gave no debugging port:\n${stderr}`)
    return { page: () => connect(port), close }
  } catch (e) {
    await close()
    throw e
  }
}

const KEYS: Record<string, [string, number]> = {
  KeyW: ['w', 87], KeyS: ['s', 83], KeyA: ['a', 65], KeyD: ['d', 68], KeyF: ['f', 70], KeyE: ['e', 69], Space: [' ', 32],
  Digit1: ['1', 49], Digit2: ['2', 50], Digit3: ['3', 51], Digit4: ['4', 52],
  ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40],
  Enter: ['Enter', 13], ShiftLeft: ['Shift', 16], Tab: ['Tab', 9], Escape: ['Escape', 27],
}

/** Center and size of an element in CSS pixels. */
export interface Box { x: number; y: number; w: number; h: number }

export type Page = Awaited<ReturnType<typeof connect>>

async function connect(port: number) {
  let targets: { type: string; webSocketDebuggerUrl: string }[] = []
  for (let i = 0; i < 50 && !targets.some((t) => t.type === 'page'); i++) {
    try {
      targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as typeof targets
    } catch {
      // not listening yet
    }
    if (!targets.some((t) => t.type === 'page')) await sleep(200)
  }
  const target = targets.find((t) => t.type === 'page')
  if (!target) throw new Error('no page target in Chrome')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r, j) => {
    ws.addEventListener('open', r, { once: true })
    ws.addEventListener('error', j, { once: true })
  })

  let seq = 0
  const pending = new Map<number, { res: (v: never) => void; rej: (e: Error) => void }>()
  /** Console errors, warnings and uncaught exceptions, in order. */
  const consoleLog: { level: 'error' | 'warning'; text: string }[] = []
  ws.addEventListener('message', (m: MessageEvent) => {
    const msg = JSON.parse(String(m.data))
    const p = msg.params
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id)!
      pending.delete(msg.id)
      if (msg.error) rej(new Error(JSON.stringify(msg.error)))
      else res(msg.result as never)
    } else if (msg.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'warning')) {
      consoleLog.push({ level: p.type, text: p.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' ') })
    } else if (msg.method === 'Runtime.exceptionThrown') {
      consoleLog.push({ level: 'error', text: `uncaught: ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}` })
    } else if (msg.method === 'Log.entryAdded' && (p.entry.level === 'error' || p.entry.level === 'warning')) {
      consoleLog.push({ level: p.entry.level, text: `${p.entry.text} ${p.entry.url ?? ''}`.trim() })
    }
  })

  const send = (method: string, params: object = {}): Promise<any> =>
    new Promise((res, rej) => {
      const id = ++seq
      pending.set(id, { res, rej })
      ws.send(JSON.stringify({ id, method, params }))
    })
  /** Evaluate an expression in the page (promises awaited) and return its JSON value. */
  const evaluate = async (expression: string): Promise<any> => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(`in page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
    return r.result.value
  }
  const screenshot = async (file: string) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(file, Buffer.from(data, 'base64'))
    return file
  }
  const key = async (code: string, type: 'keyDown' | 'keyUp') => {
    const [k, vk] = KEYS[code] ?? [code, 0]
    const text = type === 'keyDown' ? (k.length === 1 ? k : code === 'Enter' ? '\r' : undefined) : undefined
    await send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk, text })
  }
  const press = async (code: string, ms = 30) => {
    await key(code, 'keyDown')
    await sleep(ms)
    await key(code, 'keyUp')
  }
  const click = async (x: number, y: number, count = 1) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    for (let c = 1; c <= count; c++) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: c })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: c })
      await sleep(40)
    }
  }
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number; id: number }[]) =>
    send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const tap = async (x: number, y: number, ms = 60, id = 7) => {
    await touch('touchStart', [{ x, y, id }])
    await sleep(ms)
    await touch('touchEnd', [])
  }
  /** Box of the element an expression evaluates to, or null. */
  const rect = (expr: string): Promise<Box | null> =>
    evaluate(`(() => { const e = ${expr}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height } })()`)
  /** Set the viewport: desktop mouse or a touch phone. */
  const emulate = async (width: number, height: number, phone: boolean) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone })
    await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 1 })
    if (phone) await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' })
    await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  }

  await send('Runtime.enable')
  await send('Log.enable')
  await send('Page.enable')
  return { send, evaluate, screenshot, key, press, click, touch, tap, rect, emulate, consoleLog }
}
