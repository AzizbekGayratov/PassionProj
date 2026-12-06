import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import brand from '../../brand.config.json' with { type: 'json' }

// The repo root holds brand.config.json and /data, which live outside this app folder.
const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      // Replaces %BRAND_NAME% in index.html so the project name lives only in brand.config.json.
      name: 'brand-name-in-html',
      transformIndexHtml: (html) => html.replaceAll('%BRAND_NAME%', brand.name),
    },
    // Installable app + offline support. Only active in builds (npm run build / preview).
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: brand.name,
        short_name: brand.shortName,
        description: 'Satellite and ground-sensor monitoring for farms around Shahrisabz.',
        lang: 'en',
        start_url: '/map',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0B1F2E',
        theme_color: '#0B1F2E',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell (HTML, JS incl. the bundled demo data, CSS, icons) is stored on install,
        // so the app opens with no network at all.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Any page URL (/map, /field/SHA-003…) is answered with the app shell when offline.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Report photos never change once uploaded: keep them.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/photos/'),
            handler: 'CacheFirst',
            options: { cacheName: 'report-photos', expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 3600 } },
          },
          {
            // API reads: try the network (fresh data), fall back to the last copy when offline.
            urlPattern: ({ url, request }) => request.method === 'GET' && url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-data',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 50, maxAgeSeconds: 14 * 24 * 3600 },
            },
          },
          {
            // Satellite tiles you have already looked at (no bulk download), like a browser cache.
            urlPattern: ({ url }) => url.hostname === 'server.arcgisonline.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 400, maxAgeSeconds: 7 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Modelled weather from Open-Meteo: fresh when online, last copy when offline.
            urlPattern: ({ url }) => url.hostname.endsWith('open-meteo.com'),
            handler: 'NetworkFirst',
            options: { cacheName: 'weather', networkTimeoutSeconds: 8, expiration: { maxEntries: 60, maxAgeSeconds: 7 * 24 * 3600 } },
          },
          {
            // The Poppins font from Google Fonts.
            urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 365 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  // Read .env from the repo root so the web app and backend share one .env file.
  envDir: repoRoot,
  server: {
    // Allow the dev server to read files from the repo root (brand config + /data).
    fs: { allow: [repoRoot] },
  },
})
