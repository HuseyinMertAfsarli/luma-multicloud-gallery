import { expect, test } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { fileURLToPath } from 'node:url'

const photoPath = fileURLToPath(new URL('../public/photos/fox.jpg', import.meta.url))

test.beforeEach(async ({ page }) => {
  await page.goto('/upload')
  await expect(page.getByRole('heading', { name: 'Upload a photograph' })).toBeVisible()
})

test('rejects unsupported file types', async ({ page }) => {
  await page.getByLabel('Browse files').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a photograph'),
  })
  await expect(page.getByRole('alert')).toHaveText('Choose a JPEG, PNG, or WebP photograph.')
  await expect(page.getByRole('img', { name: 'Selected photograph preview' })).toHaveCount(0)
})

test('rejects oversized files', async ({ page }) => {
  await page.getByLabel('Browse files').setInputFiles({
    name: 'large.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
  })
  await expect(page.getByRole('alert')).toHaveText('Choose a photograph that is 5 MiB or smaller.')
})

test('rejects image extensions and MIME types that disagree with file contents', async ({ page }) => {
  await page.getByLabel('Browse files').setInputFiles({
    name: 'pretend.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('Not a photograph'),
  })
  await expect(page.getByRole('alert')).toHaveText('The file contents do not match its image type. Choose another photograph.')
})

test('shows a decoded preview and removes it on request', async ({ page }) => {
  await page.getByLabel('Browse files').setInputFiles(photoPath)
  const preview = page.getByRole('img', { name: 'Selected photograph preview' })
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Remove selected photograph' }).click()
  await expect(preview).toHaveCount(0)
})

test('previews a dropped WebP', async ({ page }) => {
  const dataTransfer = await page.evaluateHandle(async () => {
    const canvas = document.createElement('canvas')
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((file) => {
      if (file) resolve(file)
      else reject(new Error('Could not create test image'))
    }, 'image/webp'))
    const data = new DataTransfer()
    data.items.add(new File([blob], 'drop.webp', { type: 'image/webp' }))
    return data
  })
  await page.locator('.file-drop').dispatchEvent('drop', { dataTransfer })
  await expect(page.getByRole('img', { name: 'Selected photograph preview' })).toBeVisible()
  await expect(page.getByText('drop.webp')).toBeVisible()
})

test('publishes a local image, updates profile totals, and confirms deletion', async ({ page }) => {
  await page.getByRole('button', { name: 'Enter demo to publish' }).click()
  await page.getByRole('button', { name: 'Enter local demo' }).click()
  await page.getByLabel('Browse files').setInputFiles(photoPath)
  await expect(page.getByRole('img', { name: 'Selected photograph preview' })).toBeVisible()
  await page.getByLabel('Title', { exact: true }).fill('Fox in the grass')
  await page.getByLabel('Description', { exact: true }).fill('A red fox asleep in the grass.')
  await page.getByLabel('Alt text').fill('Sleeping red fox')
  await page.getByLabel('Category', { exact: true }).selectOption('Animals')
  await page.getByRole('button', { name: 'Publish locally' }).click()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '100')
  await expect(page.getByRole('link', { name: 'View photograph' })).toBeFocused()
  await page.getByRole('link', { name: 'View photograph' }).click()
  await expect(page.getByRole('heading', { name: 'Fox in the grass' })).toBeVisible()
  await page.getByRole('button', { name: 'Like Fox in the grass', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Like Fox in the grass', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.reload()
  await expect(page.locator('.profile-stats dd')).toHaveText(['1', '1'])
  await expect(page.getByRole('img', { name: 'Sleeping red fox' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete Fox in the grass' }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Delete Fox in the grass' })).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Fox in the grass' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete Fox in the grass' }).click()
  await page.getByRole('button', { name: 'Delete photograph', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'No photographs yet' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your photographs' })).toBeFocused()
  await expect(page.locator('.profile-stats dd')).toHaveText(['0', '0'])
})

test('demo service refuses deletion of sample photos', async ({ page }) => {
  await page.getByRole('button', { name: 'Open local demo' }).click()
  await page.getByRole('button', { name: 'Enter local demo' }).click()
  await expect(page.getByRole('banner').getByRole('link', { name: 'Profile' })).toBeVisible()
  const deletionError = await page.evaluate(async () => {
    const moduleUrl = '/src/services/index.ts'
    const { services } = await import(moduleUrl)
    try {
      await services.photos.remove('braies')
      return ''
    } catch (error) {
      return (error as Error).message
    }
  })
  expect(deletionError).toContain('only delete your own photographs')
})
