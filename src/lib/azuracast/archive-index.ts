import { getDjSlug } from '../../utils'
import { getArchives } from './get-archives'
import { getEpisodeSlug } from './episode-url'
import type { Show } from './types'

export interface DjArchive {
  slug: string
  name: string
  shows: Show[]
}

export interface ArchiveIndex {
  shows: Show[]
  djs: DjArchive[]
  episodesBySlug: Map<string, Show>
}

export const buildArchiveIndex = (archives: Show[]): ArchiveIndex => {
  const shows = [...archives].sort(
    (a, b) => b.date.getTime() - a.date.getTime(),
  )
  const djsBySlug = new Map<string, DjArchive>()
  const episodesBySlug = new Map<string, Show>()

  for (const show of shows) {
    const episodeSlug = getEpisodeSlug(show)
    if (episodesBySlug.has(episodeSlug)) {
      throw new Error(`Duplicate episode slug: ${episodeSlug}`)
    }
    episodesBySlug.set(episodeSlug, show)

    const seenDjSlugs = new Set<string>()
    for (const artist of show.artists) {
      const name = artist.trim()
      if (!name) continue

      const slug = getDjSlug(name)
      if (seenDjSlugs.has(slug)) continue
      seenDjSlugs.add(slug)

      const existing = djsBySlug.get(slug)
      if (existing) existing.shows.push(show)
      else djsBySlug.set(slug, { slug, name, shows: [show] })
    }
  }

  return {
    shows,
    djs: [...djsBySlug.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    episodesBySlug,
  }
}

let indexPromise: Promise<ArchiveIndex> | undefined

export const getArchiveIndex = () => {
  if (!import.meta.env.PROD) return getArchives().then(buildArchiveIndex)
  return (indexPromise ??= getArchives().then(buildArchiveIndex))
}
