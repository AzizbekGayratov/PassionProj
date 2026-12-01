import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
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
  ],
  // Read .env from the repo root so the web app and backend share one .env file.
  envDir: repoRoot,
  server: {
    // Allow the dev server to read files from the repo root (brand config + /data).
    fs: { allow: [repoRoot] },
  },
})
