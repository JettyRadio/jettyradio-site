# Episode Pages — Implementation Plan

## Objective

Generate a static page for every archived episode at a stable, unique URL. Each page should show:

- album art
- episode/show title
- air date
- DJ names, linked the same way they are in `src/components/show.astro`
- the full setlist below the metadata

Archive pages should link to the episode page from the episode title. The same behavior should apply to the card grid used by `archive-preview`.

## Current state

- `getArchives()` in `src/lib/azuracast/get-archives.ts` fetches AzuraCast files and maps the archived ones to `Show`.
- `Show` already contains everything needed: `title`, `date`, `artists`, `setlist`, `art`, `download`, `length_text`, and `unique_id`.
- Three pages independently fetch/sort/group archive data:
  - `src/pages/archive.astro`
  - `src/pages/archive-preview.astro`
  - `src/pages/dj/[slug].astro`
- `src/components/show.astro` owns all episode metadata markup, archive-card styling, and player-button wiring. Its title is currently not a link.
- The site is static, so episode pages must be generated with `getStaticPaths()` during `astro build`.

## Recommended design

### 1. Route and URL shape

Use:

```text
/episode/<slugified-title>-<unique-id>
```

Examples:

```text
/episode/tactile-2-384165575cf90746a2ce1425
/episode/every-day-is-a-lifetime-3f61ea072e6a75b7b492ff63
```

Why this shape:

- Readable, like the existing `/dj/<dj-name>` URLs.
- `unique_id` guarantees uniqueness, including duplicate titles such as “Forgetting My Manners”.
- No lookup by title or date is required.
- The route is generated directly from the slug map; the slug never needs to be parsed back into its parts.

If permanent URLs matter more than readability later, change `getEpisodeSlug()` to return only the `unique_id`. Nothing else in the design needs to change.

Do not nest episodes under `/dj/<dj>/...`: an episode can have multiple DJs, which would create duplicate canonical pages.

### 2. One archive index instead of repeated page logic

Create a single archive index that:

- calls `getArchives()` once per build where possible
- sorts episodes newest-first once
- groups episodes by DJ
- maps episode slugs to episodes
- exposes the data needed by `/archive`, `/archive-preview`, `/dj/[slug]`, and `/episode/[slug]`

This removes the current duplicated sorting and artist-grouping code.

In development, bypass the build cache so archive changes show up immediately. Cache in production only:

```ts
let indexPromise: Promise<ArchiveIndex> | undefined

export const getArchiveIndex = () => {
  if (!import.meta.env.PROD) return getArchives().then(buildArchiveIndex)
  return (indexPromise ??= getArchives().then(buildArchiveIndex))
}
```

The cache is an optimization, not a correctness requirement.

### 3. Split `show.astro` into reusable presentation pieces

`show.astro` currently mixes three responsibilities:

1. archive row/card layout
2. episode metadata rendering
3. play/download controls and player wiring

Split the first two apart:

- `show-details.astro` — title, date, and linked DJs
- `setlist.astro` — collapsed setlist for archive cards, expanded setlist for episode pages
- `show.astro` — archive row/card layout, art, play/download controls only

Then the episode page can reuse `show-details.astro` and `setlist.astro` without inheriting the archive card layout.

> Astro scoped styles do not cross component boundaries. Move `.show-date`, `.show-title`, `.dj`, and `.setlist` styles into the new components and use a `variant` prop (`list | card | detail`) instead of relying on parent selectors like `.show.card .show-title`.

### 4. Make `Show` take the domain object

Replace the current prop list:

```astro
<Show
  djs={show.artists}
  title={show.title}
  date={show.date}
  setlist={show.setlist}
  image={show.art}
  downloadLink={show.download}
/>
```

with:

```astro
<Show show={show} />
<Show show={show} variant="card" />
```

This removes repeated prop plumbing at every call site and keeps the component coupled to the `Show` type it already renders. `duration` can be derived from `show.length_text` for card variants instead of being passed separately.

## File-by-file plan

### New: `src/lib/azuracast/episode-url.ts`

Pure URL helpers. This module must not import API/config code so that it is safe to use from components.

```ts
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
  show: Pick<Show, 'title' | 'unique_id' | 'id'>,
) => `${slugify(show.title) || 'episode'}-${slugify(getEpisodeKey(show))}`

export const getEpisodePath = (slug: string) => `/episode/${slug}`

export const getEpisodeHref = (
  show: Pick<Show, 'title' | 'unique_id' | 'id'>,
) => getEpisodePath(getEpisodeSlug(show))
```

Keep `getDjSlug()` in `src/utils.ts` unchanged. Its existing output drives the current `/dj/...` URLs; changing its slug rules would break existing links.

### New: `src/lib/azuracast/archive-index.ts`

One server-side entry point for archive-derived page data.

```ts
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
```

The duplicate-slug guard is intentional: it turns a data problem into a clear build error instead of silently dropping an episode.

### New: `src/components/show-details.astro`

Renders the metadata shared by archive cards and episode pages.

Suggested props:

```ts
interface Props {
  show: Show
  titleAs?: 'h1' | 'h2' | 'div'
  titleHref?: string
  variant?: 'list' | 'card' | 'detail'
  dateLabel?: string
}
```

Responsibilities:

- format the date with the existing `formatShowDate()`
- emit a local `YYYY-MM-DD` value for the `<time datetime>` attribute
- optionally prefix the date, e.g. `Aired July 6, 2026`
- render the title as `h1`, `h2`, or `div`
- wrap the title in a link when `titleHref` is provided
- render DJ names as comma-separated links using the existing `/dj/...` pattern, URL-encoding the slug
- filter empty artist strings defensively

Use a dynamic tag for the title:

```astro
const TitleTag = titleAs
```

This keeps heading hierarchy correct:

- archive card: `h2`
- archive list / DJ page: `div`
- episode page: `h1`

Move the existing date/title/DJ styles from `show.astro` into this component. Use the `variant` prop for the card and detail typography rather than parent descendant selectors.

### New: `src/components/setlist.astro`

Suggested props:

```ts
interface Props {
  setlist: string
  collapsible?: boolean
  heading?: string
  variant?: 'list' | 'card' | 'detail'
}
```

Behavior:

- return nothing when the setlist is empty/whitespace
- `collapsible` renders `<details><summary>Setlist</summary><pre>…</pre></details>` for archive cards
- otherwise render a `<section>` with a heading and `<pre>` for the episode page
- preserve whitespace and line breaks with `white-space: pre-wrap`
- keep the existing monospace setlist typography for line-based track lists
- render the setlist as escaped Astro text, not with `set:html`
- move the current `.setlist` styles out of `show.astro` into this component

### New: `src/pages/episode/[slug].astro`

Generate one page per archived episode:

```astro
export async function getStaticPaths() {
  const { episodesBySlug } = await getArchiveIndex()

  return [...episodesBySlug].map(([slug, episode]) => ({
    params: { slug },
    props: { episode },
  }))
}
```

Page composition:

```astro
<MainLayout title={`${episode.title} | Jetty Radio`} wide>
  <article class="episode-page">
    <img
      class="episode-art"
      src={episode.art || '/apple-touch-icon.png'}
      alt={`Album art for ${episode.title}`}
    />

    <div class="episode-summary">
      <ShowDetails
        show={episode}
        titleAs="h1"
        variant="detail"
        dateLabel="Aired"
      />
    </div>
  </article>

  {episode.setlist.trim()
    ? <Setlist setlist={episode.setlist} variant="detail" heading="Setlist" />
    : <p class="empty-setlist">No setlist posted for this episode.</p>}
</MainLayout>
```

Layout notes:

- use `wide` on `MainLayout`, then constrain the episode content with a page-level max-width for readable line lengths
- two-column art + metadata on desktop, stacked on mobile
- setlist below the art/metadata block, full width
- add a back link or `RouteLinks` entry to `/archive` and `/schedule`; episode pages use the `always` prop so this navigation is not hidden by the `PUBLIC_SITE_FLOW` preview flag
- add a `<meta name="description">` in the `head` slot using title, DJs, and air date

Keep the first pass focused on the requested content. The existing `Show` component remains responsible for play/download controls on archive pages. If play/download actions are later added to the episode page, extract the play-button setup from `show.astro` into a shared client module first rather than duplicating the `astro:page-load` wiring.

### Refactor: `src/components/show.astro`

- Change props to `{ show: Show; variant?: 'list' | 'card'; href?: string | null }`.
- Default `href` to `getEpisodeHref(show)`; allow `null` to render an unlinked title if needed.
- Render `<ShowDetails>` for date/title/DJs.
- Render `<Setlist collapsible>` for the collapsed archive setlist.
- Derive the card duration from `show.length_text`.
- Keep the existing art, play overlay, download button, and play-button script in this component.
- Preserve the current archive card/row appearance. This is a structural refactor, not a redesign.
- Add a persistent underline plus hover/focus styling for the title link.

### Refactor: `src/pages/archive.astro`

- Replace the direct `getArchives()` call and manual sort with `getArchiveIndex()`.
- Use the already-sorted `shows`.
- Render `<Show show={show} />`.
- This is the page where the episode-title link satisfies the main navigation requirement.

### Refactor: `src/pages/archive-preview.astro`

- Replace `getArchives()` and the manual artist map with `getArchiveIndex()`.
- Build the DJ `<select>` options from `djs`.
- Render `<Show show={show} variant="card" />`.
- Keep the existing search/sort JavaScript; it operates on the rendered list and does not care how the data was produced.
- Card titles will link to episode pages automatically through `Show`.

### Refactor: `src/pages/dj/[slug].astro`

- Replace custom `getStaticPaths()` grouping with `djs` from `getArchiveIndex()`.
- Props can remain `{ dj, shows }` to minimize changes.
- Render `<Show show={show} />`.
- DJ pages then automatically gain episode-title links.

### Refactor: `src/components/header.astro`

Update the Archives active-state check so episode pages keep “Archives” highlighted:

```ts
const isArchiveRoute =
  path === '/archive' ||
  path.startsWith('/dj/') ||
  path.startsWith('/episode/')
```

Keep the existing `siteFlowEnabled` behavior intact.

### Documentation follow-up

Update the file-structure section of `README.md` to mention:

- the new `src/pages/episode/[slug].astro` route
- the shared `ShowDetails` and `Setlist` components
- the fact that archive data now flows through `getArchiveIndex()`

## Edge cases and decisions

- **Duplicate titles**: handled by the `unique_id` suffix.
- **Missing artwork**: fall back to `/apple-touch-icon.png`, matching `Show`.
- **Empty setlist**: hide the setlist section or show a short placeholder on the episode page.
- **Missing air date**: keep the current `mapAzuraShowToShow()` fallback behavior; do not add special handling in this change.
- **Upcoming/unarchived files**: not included, because pages are generated from `getArchives()`.
- **Multi-DJ episodes**: every DJ links to their own existing `/dj/[slug]` page.
- **Empty DJ names**: skipped when grouping DJs and rendering metadata links.
- **DJ URLs**: unchanged; do not alter `getDjSlug()`.
- **Static build**: a new/build-time archived episode requires the normal site build to generate its page. No Worker or database changes are needed.
- **No tests**: per `AGENTS.md`, do not add tests for this feature. Verify with the build and manual inspection.

## Validation checklist

1. Run the production build:

   ```sh
   npm run build
   ```

2. Confirm the build generates an `index.html` for episode routes, for example:

   ```text
   dist/episode/tactile-2-384165575cf90746a2ce1425/index.html
   ```

3. Start the site and inspect manually:

   ```sh
   npm run dev:site
   ```

4. Check:
   - archive list title links to the episode page
   - archive-preview card title links to the episode page
   - DJ page title links to the episode page
   - episode page shows art, title, air date, linked DJs, and full setlist
   - multi-DJ episode links both DJs
   - duplicate episode titles produce distinct URLs
   - empty setlist does not render an empty heading
   - missing artwork falls back correctly
   - keyboard focus and hover states are visible on title links
   - mobile layout stacks art, metadata, and setlist cleanly
   - client-side navigation from archive to episode keeps the persistent player working

## Suggested implementation order

1. Add `episode-url.ts` and `archive-index.ts`.
2. Add `show-details.astro` and `setlist.astro`, moving existing markup/styles out of `show.astro`.
3. Refactor `show.astro` to use the new components and `Show` data object.
4. Update `archive.astro`, `archive-preview.astro`, and `dj/[slug].astro` to use `getArchiveIndex()`.
5. Add `src/pages/episode/[slug].astro`.
6. Update the header active-route logic and README.
7. Run the build and manual checks.

## Out of scope

- No backstage/desk/Worker API changes.
- No database migrations.
- No redesign of archive cards or the player.
- No new tests.
- No RSS/sitemap generation, OpenGraph images, or canonical URL work in the first pass; those can be added later without changing the route or data model.
