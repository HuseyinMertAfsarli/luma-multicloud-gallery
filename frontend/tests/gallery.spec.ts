import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const lakeTitle = 'Stillness in the Dolomites'
const foxTitle = 'A Fox at Rest'
const cards = (page: Page) => page.locator('main .photo-card')

async function signIn(page: Page) {
  await page.getByRole('button', { name: 'Open local demo' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Planned')).toBeVisible()
  await dialog.getByRole('button', { name: 'Enter local demo' }).click()
  await expect(page.getByRole('link', { name: 'Profile' })).toBeFocused()
}

test('filters by category and restores all photographs', async ({ page }) => {
  await page.goto('/explore')
  await expect(cards(page)).toHaveCount(8)
  await page.getByRole('button', { name: 'Nature', exact: true }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'White Water' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nature', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'All photographs' }).click()
  await expect(cards(page)).toHaveCount(8)
})

test('searches by title and category without matching case', async ({ page }) => {
  await page.goto('/explore')
  const search = page.getByRole('searchbox')
  await search.fill('  DOLOMITES  ')
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByRole('heading', { name: lakeTitle })).toBeVisible()
  await search.fill('archITECTURE')
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'A Doorway in Tomar' })).toBeVisible()
})

test('shows the search empty state and clears the filters', async ({ page }) => {
  await page.goto('/explore?category=Portrait&q=volcano')
  await expect(page.getByRole('heading', { name: 'No photographs found' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('searchbox')).toBeFocused()
  await expect(cards(page)).toHaveCount(8)
})

test('likes from a card, persists on reload, and unlikes from the liked gallery', async ({ page }) => {
  await page.goto('/explore')
  await signIn(page)
  await page.getByRole('button', { name: `Like ${lakeTitle}`, exact: true }).click()
  const liked = page.getByRole('button', { name: `Like ${lakeTitle}`, exact: true })
  await expect(liked).toHaveText('1')
  await page.reload()
  await expect(liked).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Liked' }).click()
  await expect(cards(page)).toHaveCount(1)
  await liked.click()
  await expect(page.getByRole('heading', { name: 'No liked photographs yet' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Explore photographs', exact: true })).toBeFocused()
})

test('latest and most liked sort by their respective values', async ({ page }) => {
  await page.goto('/explore')
  await signIn(page)
  await expect(cards(page).first().getByRole('heading')).toHaveText(lakeTitle)
  await page.getByRole('button', { name: `Like ${foxTitle}`, exact: true }).click()
  await page.getByRole('combobox', { name: 'Sort photographs' }).selectOption('most-liked')
  await expect(cards(page).first().getByRole('heading')).toHaveText(foxTitle)
  await page.getByRole('combobox', { name: 'Sort photographs' }).selectOption('latest')
  await expect(cards(page).first().getByRole('heading')).toHaveText(lakeTitle)
})

test('concurrent likes for the same viewer and photo are idempotent', async ({ page }) => {
  await page.goto('/explore')
  await signIn(page)
  const result = await page.evaluate(async () => {
    const moduleUrl = '/src/services/index.ts'
    const { services } = await import(moduleUrl)
    return Promise.all([services.likes.set('braies', true), services.likes.set('braies', true)])
  })
  expect(result).toEqual([true, false])
  await expect(page.getByRole('button', { name: `Like ${lakeTitle}` })).toHaveText('1')
})

test('navigates from landing to Explore, detail, back to filters, and recovery from a missing route', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Every moment has a story.' })).toBeVisible()
  await page.getByRole('link', { name: 'Explore photography', exact: true }).click()
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page).toHaveTitle('Explore photographs | Luma')
  await page.getByRole('button', { name: 'Nature', exact: true }).click()
  await page.getByRole('link', { name: `View ${lakeTitle}` }).click()
  await expect(page.getByRole('heading', { name: lakeTitle })).toBeVisible()
  await expect(page).toHaveTitle(`${lakeTitle} | Luma`)
  await expect(page.getByText('David Stewart')).toBeVisible()
  await expect(page.getByText('Demo publication date')).toBeVisible()
  await page.getByRole('link', { name: 'Back to Explore' }).click()
  await expect(page).toHaveURL(/explore\?category=Nature/)
  await expect(cards(page)).toHaveCount(2)
  await page.goto('/missing-page')
  await expect(page.getByRole('heading', { name: 'This page is out of frame.' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Explore' }).click()
  await expect(page).toHaveURL(/\/explore$/)
})

test('shows a guest sign-in prompt and a signed-in empty profile', async ({ page }) => {
  await page.goto('/profile')
  await expect(page.getByRole('heading', { name: 'Open your local profile' })).toBeVisible()
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'No photographs yet' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out of local demo' }).click()
  await expect(page.getByRole('heading', { name: 'Open your local profile' })).toBeVisible()
})

test('keeps keyboard focus in the sign-in dialog and restores it on Escape', async ({ page }) => {
  await page.goto('/')
  const signInButton = page.getByRole('button', { name: 'Open local demo' })
  await signInButton.focus()
  await page.keyboard.press('Enter')
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Close dialog' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(modal.getByRole('button', { name: 'Enter local demo' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(modal.getByRole('button', { name: 'Close dialog' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(modal.getByRole('button', { name: 'Enter local demo' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(signInButton).toBeFocused()
})

test('shows a recoverable gallery error when IndexedDB is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    const storage = window.indexedDB
    Object.defineProperty(window, 'indexedDB', { get() {
      if (!sessionStorage.getItem('allow-indexeddb')) throw new Error('Test storage error')
      return storage
    } })
  })
  await page.goto('/explore')
  await expect(page.getByRole('alert')).toContainText('couldn’t read your local gallery')
  await page.evaluate(() => sessionStorage.setItem('allow-indexeddb', 'true'))
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(cards(page)).toHaveCount(8)
})
