import { loadLiveRadioPlayer } from '.'
import { getIsLive } from './is-live'
import { setIsPlaying } from './is-playing'

const getPlayerElements = () => ({
  transBtn: document.getElementById('transport-button') as HTMLButtonElement,
  audio: document.getElementById('audio') as HTMLAudioElement,
  liveAudio: document.getElementById('audio-live') as HTMLAudioElement,
})

export const playPlayer = () => {
  const { transBtn, audio, liveAudio } = getPlayerElements()
  const isLive = getIsLive()

  if (isLive) {
    if (!liveAudio.src) {
      loadLiveRadioPlayer()
    }
    audio.pause()
    if (liveAudio.paused) {
      setIsPlaying(true)
      liveAudio.play()
      transBtn.classList.add('playing')
    }
  } else {
    liveAudio.pause()
    if (audio.paused) {
      setIsPlaying(true)
      audio.play()
      transBtn.classList.add('playing')
    }
  }
}

export const pausePlayer = () => {
  const { transBtn, audio, liveAudio } = getPlayerElements()
  audio.pause()
  liveAudio.pause()
  setIsPlaying(false)
  transBtn.classList.remove('playing')
}

export const togglePlayer = (onlyOn: boolean = false) => {
  const isLive = getIsLive()
  const source = isLive
    ? (document.getElementById('audio-live') as HTMLAudioElement)
    : (document.getElementById('audio') as HTMLAudioElement)

  if (source.paused) {
    playPlayer()
  } else if (!onlyOn) {
    pausePlayer()
  }
}
