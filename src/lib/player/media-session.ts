import { setIsPlaying } from './is-playing'
import { pausePlayer, playPlayer } from './toggle-player'

const STATION_NAME = 'Jetty Radio'
const PLAYING_PREFIX = '▶ '
const DEFAULT_ARTWORK = '/apple-touch-icon.png'

type MediaSessionTrack = {
  title: string
  artist: string
  artwork: string
}

type MediaActionHandler = (details: MediaSessionActionDetails) => void

let currentTrack: MediaSessionTrack | null = null
let baseTitle = document.title || STATION_NAME
let playing = false
let stopped = false

const mediaSession =
  'mediaSession' in navigator ? navigator.mediaSession : null

const absoluteUrl = (url: string) => {
  if (!url) return ''
  try {
    return new URL(url, window.location.href).href
  } catch {
    return ''
  }
}

const applyMetadata = () => {
  if (!mediaSession || !('MediaMetadata' in window) || !currentTrack) return

  const artwork = absoluteUrl(currentTrack.artwork || DEFAULT_ARTWORK)
  mediaSession.metadata = new MediaMetadata({
    title: currentTrack.title || STATION_NAME,
    artist: currentTrack.artist || STATION_NAME,
    album: STATION_NAME,
    artwork: artwork ? [{ src: artwork }] : [],
  })
}

const applyDocumentTitle = () => {
  const track = currentTrack?.title
  document.title = playing
    ? track
      ? `${PLAYING_PREFIX}${track} — ${STATION_NAME}`
      : `${PLAYING_PREFIX}${STATION_NAME}`
    : baseTitle
}

const setActionHandler = (
  action: MediaSessionAction,
  handler: MediaActionHandler,
) => {
  try {
    mediaSession?.setActionHandler(action, handler)
  } catch {
    // Some browsers expose a media session but not every action.
  }
}

const syncPlaybackState = () => {
  const audios = [
    document.getElementById('audio'),
    document.getElementById('audio-live'),
  ] as (HTMLAudioElement | null)[]
  const isPlaying = audios.some((audio) => audio && !audio.paused)
  if (isPlaying) stopped = false

  if (isPlaying === playing) return
  playing = isPlaying
  setIsPlaying(playing)
  // Re-apply on playback start; some mobile browsers only surface metadata
  // once the audio actually starts.
  if (playing) applyMetadata()

  if (mediaSession) {
    mediaSession.playbackState = playing
      ? 'playing'
      : stopped
        ? 'none'
        : 'paused'
  }
  applyDocumentTitle()
}

const boundAudios = new WeakSet<HTMLAudioElement>()

const bindAudioEvents = () => {
  for (const id of ['audio', 'audio-live']) {
    const audio = document.getElementById(id) as HTMLAudioElement | null
    if (!audio || boundAudios.has(audio)) continue
    boundAudios.add(audio)
    // A source switch pauses one element and starts the other. Defer the check
    // so that transition does not briefly restore the page title.
    audio.addEventListener('play', syncPlaybackState)
    audio.addEventListener('pause', () => queueMicrotask(syncPlaybackState))
    audio.addEventListener('ended', () => queueMicrotask(syncPlaybackState))
  }
}

const initMediaSession = () => {
  bindAudioEvents()

  if (!mediaSession) return

  setActionHandler('play', () => playPlayer())
  setActionHandler('pause', () => pausePlayer())
  setActionHandler('stop', () => {
    stopped = true
    pausePlayer()
    if (mediaSession) mediaSession.playbackState = 'none'
  })
}

/**
 * Mirrors the track shown in the persistent player to the OS media session and
 * the document title. Safe to call on every now-playing update.
 */
export const setMediaSessionTrack = (track: MediaSessionTrack) => {
  if (
    currentTrack &&
    currentTrack.title === track.title &&
    currentTrack.artist === track.artist &&
    currentTrack.artwork === track.artwork
  ) {
    return
  }

  currentTrack = track
  applyMetadata()
  applyDocumentTitle()
}

initMediaSession()

// The client router swaps the document title before firing this event. Keep the
// new page title as the one to restore when playback pauses.
document.addEventListener('astro:page-load', () => {
  bindAudioEvents()
  if (!playing || !document.title.startsWith(PLAYING_PREFIX)) {
    baseTitle = document.title || STATION_NAME
  }
  applyDocumentTitle()
})
