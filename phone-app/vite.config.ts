import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
// One self-contained index.html: it opens from any host, or straight from a USB stick.
// `--mode connected` swaps the scripted backend for the real one (src/backend/server.ts).
export default defineConfig(({ mode }) => ({
  base: './', plugins: [react(), viteSingleFile()], build: { chunkSizeWarningLimit: 4000, outDir: mode === 'connected' ? 'dist-connected' : 'dist' },
  resolve: { alias: mode === 'connected' ? [{ find: /^.*\/backend\/mock$/, replacement: fileURLToPath(new URL('./src/backend/server.ts', import.meta.url)) }] : [] },
}))
