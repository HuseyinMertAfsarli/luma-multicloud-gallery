import { expect, test } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { resolveAppConfig } from '../src/config/appConfig'

test('demo requires an explicit opt-in on a development server', async ({ page }) => {
  expect(resolveAppConfig({}, true).mode).toBe('production')
  expect(resolveAppConfig({ VITE_LUMA_MODE: 'typo' }, true)).toEqual({ mode: 'production', availability: 'invalid-mode' })
  expect(resolveAppConfig({ VITE_LUMA_MODE: 'demo' }, false).mode).toBe('production')
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Open local demo' })).toBeVisible()
  await expect(page.getByRole('button', { name: /sign in with microsoft/i })).toHaveCount(0)
})

for (const [port, message] of [
  [4178, 'Production configuration is missing or invalid'],
  [4179, 'Production authentication and API adapters are awaiting integration'],
] as const) {
  test(`production on port ${port} never opens demo storage or protected routes`, async ({ page }) => {
    const outsideRequests: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== `http://127.0.0.1:${port}`) outsideRequests.push(request.url())
    })
    await page.addInitScript(() => {
      let reads = 0
      const storage = window.indexedDB
      Object.defineProperty(window, 'indexedDB', { get() { reads += 1; return storage } })
      Object.defineProperty(window, 'storageReads', { get() { return reads } })
    })
    for (const route of ['/profile', '/upload', '/liked']) {
      await page.goto(`http://127.0.0.1:${port}${route}`)
      await expect(page.getByRole('heading', { name: 'Configuration unavailable' })).toBeVisible()
      await expect(page.getByText(message, { exact: false })).toBeVisible()
      await expect(page.getByRole('button')).toHaveCount(0)
      expect(await page.evaluate(() => Reflect.get(window, 'storageReads'))).toBe(0)
    }
    expect(outsideRequests).toEqual([])
  })
}

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8aMAAAAASUVORK5CYII=', 'base64')

test('decodes and previews a valid PNG', async ({ page }) => {
  await page.goto('/upload')
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 20
    canvas.height = 10
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    return [...new Uint8Array(await blob!.arrayBuffer())]
  })
  await page.getByLabel('Browse files').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(bytes) })
  const image = page.getByRole('img', { name: 'Selected photograph preview' })
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(20)
})

for (const [width, height, message] of [
  [8193, 1, 'Each image dimension must be 8,192 pixels or smaller.'],
  [6000, 5000, 'Choose an image with 24 million pixels or fewer.'],
  [1, 1, 'This photograph could not be opened. Choose another file.'],
] as const) {
  test(`rejects unsafe or undecodable PNG with ${width} × ${height} header`, async ({ page }) => {
    await page.goto('/upload')
    const header = Buffer.from(png.subarray(0, 33))
    header.writeUInt32BE(width, 16)
    header.writeUInt32BE(height, 20)
    await page.getByLabel('Browse files').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: header })
    await expect(page.getByRole('alert')).toHaveText(message)
    await expect(page.getByRole('img', { name: 'Selected photograph preview' })).toHaveCount(0)
  })
}

test('uses metadata-safe display copies and confirms removal of local photos and likes', async ({ page }) => {
  await page.goto('/upload')
  await expect(page.getByText(/stay in this browser after sign-out/)).toBeVisible()
  await page.getByRole('button', { name: 'Open local demo' }).click()
  await page.getByRole('button', { name: 'Enter local demo' }).click()
  const source = readFileSync(new URL('../public/photos/fox.jpg', import.meta.url))
  const marker = 'LUMA_SYNTHETIC_METADATA'
  const description = Buffer.from(marker + '\0')
  const header = Buffer.alloc(26)
  header.write('II')
  header.writeUInt16LE(42, 2)
  header.writeUInt32LE(8, 4)
  header.writeUInt16LE(1, 8)
  header.writeUInt16LE(0x010e, 10)
  header.writeUInt16LE(2, 12)
  header.writeUInt32LE(description.length, 14)
  header.writeUInt32LE(header.length, 18)
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), header, description])
  const segment = Buffer.from([0xff, 0xe1, 0, exif.length + 2])
  const fixture = Buffer.concat([source.subarray(0, 2), segment, exif, source.subarray(2)], 5 * 1024 * 1024)
  await page.getByLabel('Browse files').setInputFiles({ name: 'metadata.jpg', mimeType: 'image/jpeg', buffer: fixture })
  await expect(page.getByRole('img', { name: 'Selected photograph preview' })).toBeVisible()
  await page.getByLabel('Title', { exact: true }).fill('Safe gallery copy')
  await page.getByLabel('Description', { exact: true }).fill('Synthetic fixture.')
  await page.getByLabel('Category', { exact: true }).selectOption('Other')
  await page.getByRole('button', { name: 'Publish locally' }).click()
  await page.getByRole('link', { name: 'View photograph' }).click()
  const url = await page.locator('.detail-image img').getAttribute('src')
  const display = await page.evaluate(async (url) => {
    const response = await fetch(url!)
    return { type: response.headers.get('content-type'), content: await response.text() }
  }, url)
  expect(display.type).toBe('image/webp')
  expect(display.content).not.toContain(marker)

  await page.getByRole('button', { name: 'Sign out of local demo' }).click()
  await expect(page.getByRole('heading', { name: 'Safe gallery copy' })).toBeVisible()
  await page.getByRole('button', { name: 'Open local demo' }).click()
  await page.getByRole('button', { name: 'Enter local demo' }).click()
  const galleryNav = page.getByRole('navigation', { name: 'Main' })
  await galleryNav.getByRole('link', { name: 'Explore' }).click()
  const like = page.getByRole('button', { name: 'Like Stillness in the Dolomites', exact: true })
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('banner').getByRole('link', { name: 'Profile' }).click()
  await expect(page).toHaveURL(/\/profile$/)
  const thumbnail = await page.getByRole('link', { name: 'View Safe gallery copy' }).locator('img').getAttribute('src')
  const cleanup = page.getByRole('button', { name: 'Clear local photos and likes' })
  await cleanup.click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(cleanup).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Safe gallery copy' })).toBeVisible()
  await cleanup.click()
  await page.getByRole('button', { name: 'Clear local data' }).click()
  await expect(page.getByRole('heading', { name: 'No photographs yet' })).toBeVisible()
  expect(await page.evaluate(url => fetch(url!).then(() => false, () => true), thumbnail)).toBe(true)
  await galleryNav.getByRole('link', { name: 'Liked' }).click()
  await expect(page.getByRole('heading', { name: 'No liked photographs yet' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'No liked photographs yet' })).toBeVisible()
})
