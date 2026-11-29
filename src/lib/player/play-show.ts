import {
  loadPlayer,
  setPlayerInfo,
  togglePlayer,
  unloadLiveRadioInfo,
} from '.'
import { getIsLive } from './is-live'

// Any element that loads an archived episode into the persistent player.
const PLAY_SHOW_SELECTOR = '[data-play-show]'

const boundButtons = new WeakSet<HTMLElement>()
// Survives client-side navigation so re-clicking the same episode resumes it
// instead of restarting it from the beginning.
let currentSrc: string | null = null

const playShowFromButton = (button: HTMLElement) => {
  const { src, thumbnail, title, dj } = button.dataset
  if (!src) return

  const alreadyLoaded = src === currentSrc && !getIsLive()
  if (alreadyLoaded) {
    togglePlayer(true)
    return
  }

  currentSrc = src
  unloadLiveRadioInfo()
  loadPlayer(src)
  setPlayerInfo({
    thumbnail: thumbnail ?? '',
    title: title ?? '',
    dj: dj ?? '',
    live: false,
  })
  togglePlayer(true)
}

export const setupPlayShowButtons = () => {
  document
    .querySelectorAll<HTMLElement>(PLAY_SHOW_SELECTOR)
    .forEach((button) => {
      if (boundButtons.has(button)) return
      boundButtons.add(button)
      button.addEventListener('click', () => playShowFromButton(button))
    })
}

let listening = false

/**
 * Wires every episode play control on the current page. Safe to call more
 * than once: buttons are bound a single time even though page scripts re-run
 * on client-side navigation.
 */
export const initPlayShowButtons = () => {
  setupPlayShowButtons()
  if (listening) return
  listening = true
  document.addEventListener('astro:page-load', setupPlayShowButtons)
}
