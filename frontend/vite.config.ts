import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    // The sample photographs in public/photos serve only the local demo dev server. The production
    // application never references them, so they are not shipped in the build output.
    name: 'luma-exclude-demo-photos',
    apply: 'build',
    closeBundle() { rmSync(resolve('dist', 'photos'), { recursive: true, force: true }) },
  }],
  build: { rollupOptions: { input: { main: 'index.html', redirect: 'redirect.html', analytics: 'analytics.html' } } },
})
