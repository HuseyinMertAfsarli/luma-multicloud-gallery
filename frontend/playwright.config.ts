import process from 'node:process'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4177',
    channel: process.env.LUMA_BROWSER_CHANNEL || undefined,
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  webServer: [{
    command: 'npm run dev -- --host 127.0.0.1 --port 4177 --strictPort',
    url: 'http://127.0.0.1:4177',
    reuseExistingServer: false,
    env: { VITE_LUMA_MODE: 'demo' },
  }, {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178',
    env: {
      VITE_LUMA_MODE: 'production', VITE_LUMA_API_ORIGIN: '', VITE_LUMA_ENTRA_TENANT_ID: '',
      VITE_LUMA_ENTRA_CLIENT_ID: '', VITE_LUMA_API_SCOPE: '',
    },
  }, {
    command: 'npm run dev -- --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179',
    env: {
      VITE_LUMA_MODE: 'production', VITE_LUMA_API_ORIGIN: 'https://api.example.invalid',
      VITE_LUMA_ENTRA_TENANT_ID: '10000000-0000-4000-8000-000000000000',
      VITE_LUMA_ENTRA_CLIENT_ID: '20000000-0000-4000-8000-000000000000',
      VITE_LUMA_API_SCOPE: 'api://30000000-0000-4000-8000-000000000000/Gallery.Access',
      VITE_LUMA_S3_ORIGIN: 'https://mock-gallery.s3.eu-north-1.amazonaws.com',
    },
  }, {
    command: 'npm run dev -- --host 127.0.0.1 --port 4180 --strictPort',
    url: 'http://127.0.0.1:4180',
    env: {
      VITE_LUMA_MODE: 'production', VITE_LUMA_API_ORIGIN: 'https://api.example.invalid',
      VITE_LUMA_ENTRA_TENANT_ID: '10000000-0000-4000-8000-000000000000',
      VITE_LUMA_ENTRA_CLIENT_ID: '20000000-0000-4000-8000-000000000000',
      VITE_LUMA_API_SCOPE: 'api://30000000-0000-4000-8000-000000000000/Gallery.Access',
      VITE_LUMA_S3_ORIGIN: 'https://mock-gallery.s3.eu-north-1.amazonaws.com',
      VITE_LUMA_GA_MEASUREMENT_ID: 'G-5FKJ9JLSWV',
    },
  }],
})
