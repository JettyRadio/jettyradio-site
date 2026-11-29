import type { Show } from './types'

const slugify = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export const getEpisodeKey = (show: Pick<Show, 'unique_id' | 'id'>) =>
  show.unique_id || String(show.id)

export const getEpisodeSlug = (
  show: Pick<Show, 'unique_id' | 'id'>,
) => slugify(getEpisodeKey(show)) || String(show.id)

export const getEpisodePath = (slug: string) => `/episode/${slug}`

export const getEpisodeHref = (
  show: Pick<Show, 'title' | 'unique_id' | 'id'>,
) => getEpisodePath(getEpisodeSlug(show))
