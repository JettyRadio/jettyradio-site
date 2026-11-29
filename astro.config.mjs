// @ts-check
import { defineConfig } from 'astro/config';
import clerk from '@clerk/astro';

import icon from 'astro-icon';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://jettyradio.com',
  image: {
    // Episode artwork is served by AzuraCast; `<Image>` fetches and resizes it at build time.
    //
    // Astro is pinned to 7.3.x in package.json on purpose. Astro 7.4 builds the image
    // service in its own build environment and loads "the" emitted entry chunk; because
    // Clerk injects a `before-hydration` script, that environment emits a second entry and
    // Astro imports it instead. The Clerk script then runs in Node and dies with
    // `ReferenceError: document is not defined`, surfacing as
    // `InvalidImageService: Could not load the image service astro/assets/services/sharp`.
    remotePatterns: [{ protocol: 'https', hostname: 'stream.jettyradio.com' }],
  },
  integrations: [icon(), clerk()],
  vite: {
    plugins: [tailwindcss()]
  }
});