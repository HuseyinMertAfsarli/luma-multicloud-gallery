import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import process from 'node:process'

const pages = [
  { path: '/', name: 'landing' },
  { path: '/explore', name: 'explore' },
  { path: '/photos/braies', name: 'detail' },
  { path: '/upload', name: 'upload' },
  { path: '/profile', name: 'profile' },
  { path: '/liked', name: 'liked' },
  { path: '/not-found-example', name: 'not-found' },
]

for (const [width, height] of [[375, 812], [768, 1024], [1440, 1000]]) {
  test(`all seven pages fit at ${width}px and load their local images`, async ({ page }) => {
    await page.setViewportSize({ width, height })

    for (const route of pages) {
      await page.goto(route.path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      if (route.name === 'landing' || route.name === 'explore') await expect(page.locator('.photo-grid')).toBeVisible()
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(Array.from(document.images, (image) => {
          image.loading = 'eager'
          return image.decode()
        }))
      })
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route.name).toBe(width)
      const capture = ['landing', 'explore'].includes(route.name) ||
        (route.name === 'detail' && width === 1440) || (route.name === 'upload' && width === 375)
      if (process.env.LUMA_CAPTURE === '1' && capture) {
        const directory = resolve('../docs/evidence/frontend')
        await mkdir(directory, { recursive: true })
        await page.screenshot({ path: resolve(directory, `${route.name}-${width}.jpg`), quality: 88, fullPage: true })
      }
      if (route.name === 'landing') {
        await page.getByRole('button', { name: 'Open local demo' }).click()
        await page.getByRole('button', { name: 'Enter local demo' }).click()
        await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth), 'signed-in navigation').toBe(width)
      }
    }
  })
}
