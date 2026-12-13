import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('the production artifact ships the Azure SPA fallback and preserves asset 404s', () => {
  const config = JSON.parse(readFileSync('dist/staticwebapp.config.json', 'utf8'))

  expect(config.navigationFallback).toEqual({
    rewrite: '/index.html',
    exclude: ['/assets/*', '/photos/*.{jpg,jpeg,png,webp}', '/api/*', '/luma.svg', '/redirect.html'],
  })
  expect(config.globalHeaders?.['Cross-Origin-Opener-Policy']).toBeUndefined()
  expect(readFileSync('dist/redirect.html', 'utf8')).toContain('Completing Microsoft sign-in')
})
