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
    remotePatterns: [{ protocol: 'https', hostname: 'stream.jettyradio.com' }],
  },
  integrations: [icon(), clerk()],
  vite: {
    plugins: [tailwindcss()]
  }
});