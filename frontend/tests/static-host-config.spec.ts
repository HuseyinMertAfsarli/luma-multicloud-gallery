import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// The production artifact is served from private S3 behind CloudFront. SPA routing is done by the
// CloudFront Function in infra/frontend, which rewrites only extensionless paths, so the build output
// needs both HTML entry points and nothing host-specific or demo-related.
test('the production artifact has the CloudFront-hosted entry points and no legacy or demo files', () => {
  expect(existsSync('dist/index.html')).toBe(true)
  expect(readFileSync('dist/redirect.html', 'utf8')).toContain('Completing Microsoft sign-in')
  expect(existsSync('dist/staticwebapp.config.json')).toBe(false)
  expect(existsSync('dist/photos')).toBe(false)
  expect(existsSync('dist/luma.svg')).toBe(true)
})

test('the CloudFront SPA rewrite leaves files with extensions untouched', () => {
  const source = readFileSync('../infra/frontend/functions/spa-rewrite.js', 'utf8')
  const handler = new Function(`${source}; return handler`)() as (e: { request: { uri: string } }) => { uri: string }
  const rewrite = (uri: string) => handler({ request: { uri } }).uri
  expect(rewrite('/explore')).toBe('/index.html')
  expect(rewrite('/photos/abc123')).toBe('/index.html')
  expect(rewrite('/redirect.html')).toBe('/redirect.html')
  expect(rewrite('/assets/main-abc.js')).toBe('/assets/main-abc.js')
  expect(rewrite('/assets/missing.css')).toBe('/assets/missing.css')
})
