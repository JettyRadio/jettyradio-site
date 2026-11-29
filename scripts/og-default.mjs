// Generates public/og-default.jpg — the social preview image used by every page that
// has no artwork of its own (home, archive, schedule, about, support, DJ pages).
//
// It is committed as a static asset instead of being rendered during `astro build` so
// the build never depends on fonts being installed. Re-run after changing the logo:
//   npm run og:default
import { fileURLToPath } from 'node:url'
import sharp from 'sharp' // ships with Astro

const root = fileURLToPath(new URL('../', import.meta.url))
const WIDTH = 1200
const HEIGHT = 630
const logoWidth = 620
const logoPath = `${root}src/assets/jettyradio2.png`
const texturePath = `${root}public/bg.png`
const outputPath = `${root}public/og-default.jpg`

const logo = await sharp(logoPath)
  .resize({ width: logoWidth })
  .toBuffer()
const { height: logoHeight } = await sharp(logo).metadata()
// Sit the wordmark above centre so the caption lines have room underneath.
const logoTop = 72

const caption = (y, size, color, text, letterSpacing = 0) => `
  <text x="${WIDTH / 2}" y="${y}" text-anchor="middle"
        font-family="Georgia, 'Times New Roman', serif" font-size="${size}"
        letter-spacing="${letterSpacing}" fill="${color}">${text}</text>`

const text = `
<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  ${caption(logoTop + logoHeight + 62, 30, '#d8d8d8', 'Santa Cruz-based internet radio')}
  ${caption(logoTop + logoHeight + 104, 20, '#8f8f8f', 'JETTYRADIO.COM', 4)}
</svg>`

await sharp({
  create: {
    width: WIDTH,
    height: HEIGHT,
    channels: 4,
    background: '#0e0e0e',
  },
})
  // Same film-grain texture the site uses behind everything.
  .composite([
    { input: texturePath, tile: true },
    { input: logo, top: logoTop, left: Math.round((WIDTH - logoWidth) / 2) },
    { input: Buffer.from(text), top: 0, left: 0 },
  ])
  // JPEG: the grain texture makes PNG balloon past 700 KB; this lands near 100 KB.
  .jpeg({ quality: 84, mozjpeg: true })
  .toFile(outputPath)

console.log(`Wrote ${outputPath} (${WIDTH}×${HEIGHT})`)
