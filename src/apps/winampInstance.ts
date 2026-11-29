import type Webamp from 'webamp'
import type { Track } from 'webamp'

/**
 * One Webamp instance for the page's lifetime: dispose() leaks, so closing
 * Winamp only hides it and reopening shows the same instance.
 */
let instance: Webamp | undefined
let loading: Promise<Webamp | null> | undefined

export const SILENCE_URL = '/music/silence.wav'

const ARTIST = 'HoliznaCC0'
const TRACKS: Track[] = [
  ['sunny-afternoon', 'Sunny Afternoon', 115],
  ['rising-hero', 'Rising Hero', 162],
  ['npc-theme', 'NPC Theme', 228],
].map(([file, title, duration]) => ({
  url: `/music/${file}.mp3`,
  metaData: { artist: ARTIST, title: String(title) },
  duration: Number(duration),
}))
TRACKS.push({
  url: SILENCE_URL,
  metaData: {
    artist: 'Unknown Artist',
    title: 'definitely_not_a_rickroll.mp3',
  },
  duration: 1,
})

export const isWinampPlaying = () => instance?.getMediaStatus() === 'PLAYING'

/** Above our windows (z 2+), below error dialogs (500), taskbar (1000) and the screensaver. */
export const WEBAMP_FRONT_Z = 100
/** Below every ordinary window (z 2+) but above the desktop. */
export const WEBAMP_BACK_Z = 1
const WEBAMP_Z = WEBAMP_FRONT_Z

/** Resolves to the instance, or null if this browser can't run Webamp. */
export function loadWinamp(): Promise<Webamp | null> {
  loading ??= (async () => {
    // Full entry, not `webamp/lazy`: the lazy build needs jszip and
    // music-metadata injected, which are not installed.
    const { default: WebampClass } = await import('webamp')
    if (!WebampClass.browserIsSupported()) return null
    const webamp = new WebampClass({
      initialTracks: TRACKS,
      enableHotkeys: false,
      zIndex: WEBAMP_Z,
      windowLayout: {
        main: { position: { top: 0, left: 0 } },
        playlist: { position: { top: 116, left: 0 } },
        equalizer: { position: { top: 0, left: 275 }, closed: true },
      },
    })
    // Webamp centers its windows on this node; keep the box narrow so it
    // fits on phones.
    const anchor = document.createElement('div')
    anchor.setAttribute('aria-hidden', 'true')
    // Top-right on desktop so it stays off the window cascade origin; flush
    // left on phones, where 275px is most of the screen.
    const left = window.innerWidth < 600 ? 0 : window.innerWidth - 275 - 32
    anchor.style.cssText = `position:fixed;pointer-events:none;visibility:hidden;left:${left}px;top:40px;width:275px;height:232px`
    document.body.appendChild(anchor)
    await webamp.renderWhenReady(anchor)
    instance = webamp
    return webamp
  })()
  return loading
}
