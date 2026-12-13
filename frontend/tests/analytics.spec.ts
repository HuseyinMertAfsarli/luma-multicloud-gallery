import { expect, test } from '@playwright/test'
import { CONSENT_STORAGE_KEY, createGa4Analytics } from '../src/analytics/ga4'
import type { AnalyticsEnvironment } from '../src/analytics/ga4'
import { createFrameHandler } from '../src/analytics/frameCore'
import type { FrameEnvironment } from '../src/analytics/frameCore'
import { parseFrameMessage } from '../src/analytics/protocol'
import type { FrameMessage } from '../src/analytics/protocol'

// Isolated, non-production measurement ID. The genuine ID is only in the production build configuration.
const ID = 'G-TESTAB1234'

/** Parent page wired in memory to the analytics-frame handler, as the browser wires them with postMessage. */
function harness(options: { signals?: AnalyticsEnvironment['signals']; store?: Record<string, string>; storage?: AnalyticsEnvironment['storage']; target?: Record<string, unknown> } = {}) {
  const store = options.store ?? {}
  const sent: FrameMessage[] = []
  const scripts: string[] = []
  const frame: FrameEnvironment & { advance(ms: number): void } = {
    target: options.target ?? {},
    loadScript: (src) => { scripts.push(src) },
    now: () => 1_000,
    advance: () => {},
  }
  const handle = createFrameHandler(ID, frame)
  let clock = 1_000
  const counters = { mounts: 0 }
  const env: AnalyticsEnvironment & { advance(ms: number): void } = {
    storage: options.storage ?? { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } },
    signals: options.signals ?? {},
    mountFrame: () => { counters.mounts += 1 },
    post: (message) => { sent.push(message); handle(message) },
    now: () => clock,
    advance: (ms) => { clock += ms },
  }
  return { env, sent, scripts, store, counters, frame, layer: () => ((frame.target.dataLayer ?? []) as ArrayLike<unknown>[]).map((entry) => Array.from(entry)) }
}
const events = (layer: unknown[][]) => layer.filter((call) => call[0] === 'event')

test('a missing or invalid measurement ID disables analytics and shows no controls', () => {
  for (const id of [undefined, '', 'UA-123', 'G-', 'G-lowercase1', 'G-TESTAB1234; alert(1)']) {
    const h = harness()
    const analytics = createGa4Analytics(id, h.env)
    expect(analytics.consent.getState().available).toBe(false)
    analytics.consent.set('granted')
    analytics.track({ name: 'photo_like' })
    expect(h.sent).toEqual([])
    expect(h.counters.mounts).toBe(0)
  }
})

test('nothing is mounted, loaded or sent before the visitor accepts', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.track({ name: 'photo_view' })
  analytics.track({ name: 'category_filter', category: 'Nature' })
  expect(analytics.consent.getState()).toEqual({ available: true, choice: 'unset', browserOptOut: false })
  expect(h.counters.mounts).toBe(0)
  expect(h.sent).toEqual([])
  expect(h.scripts).toEqual([])
  expect(h.layer()).toEqual([])
})

test('accepting configures GA4 with consent defaults denied first, no automatic page view and no ad signals', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.consent.set('granted')
  expect(h.counters.mounts).toBe(1)
  expect(h.scripts).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`])
  expect(h.store[CONSENT_STORAGE_KEY]).toBe('granted')
  const calls = h.layer()
  expect(calls[0]).toEqual(['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }])
  expect(calls.find((call) => call[0] === 'config')).toEqual(['config', ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false }])
  expect(calls.findIndex((call) => call[0] === 'consent' && call[1] === 'default')).toBeLessThan(calls.findIndex((call) => call[0] === 'config'))
})

test('only the five allowlisted events are sent, with a validated category as the only parameter', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.consent.set('granted')
  for (const name of ['photo_upload_completed', 'photo_like', 'photo_unlike', 'photo_view'] as const) {
    analytics.track({ name })
    h.env.advance(1_000)
  }
  analytics.track({ name: 'category_filter', category: 'Nature' })
  h.env.advance(1_000)
  analytics.track({ name: 'category_filter', category: 'All' })
  h.env.advance(1_000)
  analytics.track({ name: 'category_filter', category: 'Secret Place' as never })
  analytics.track({ name: 'user_signed_in' } as never)
  analytics.track({ name: 'photo_view', photoId: 'abc' } as never)
  const sent = events(h.layer())
  // The unknown event and the invalid category are dropped. Extra properties such as photoId are never forwarded, so the final photo_view carries none.
  expect(sent.map((call) => call[1])).toEqual(['photo_upload_completed', 'photo_like', 'photo_unlike', 'photo_view', 'category_filter', 'category_filter', 'photo_view'])
  expect(sent.map((call) => call[2])).toEqual([{}, {}, {}, {}, { category: 'Nature' }, { category: 'All' }, {}])
  expect(JSON.stringify(h.layer())).not.toContain('abc')
  const messages = h.sent.filter((message) => message.type === 'event')
  expect(messages.every((message) => parseFrameMessage(message) !== undefined)).toBe(true)
})

test('the frame rejects any message that is not exactly an allowlisted shape', () => {
  const h = harness()
  createGa4Analytics(ID, h.env).consent.set('granted')
  const before = events(h.layer()).length
  const handler = createFrameHandler(ID, h.frame)
  for (const bad of [
    null, 'photo_like', { type: 'event', name: 'photo_like' }, { luma: 'ga4', type: 'event', name: 'user_signed_in' },
    { luma: 'ga4', type: 'event', name: 'photo_like', photoId: '899546f599e64dc3ad63f3f8439fead2' },
    { luma: 'ga4', type: 'event', name: 'photo_view', page_location: 'https://x/photos/1' },
    { luma: 'ga4', type: 'event', name: 'category_filter', category: 'Secret' },
    { luma: 'ga4', type: 'event', name: 'category_filter' },
    { luma: 'ga4', type: 'consent', granted: 'yes' },
  ]) handler(bad)
  expect(events(h.layer()).length).toBe(before)
})

test('Google only ever sees allowlisted event data: no page URL, title, referrer or identifier is passed to it', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.consent.set('granted')
  analytics.track({ name: 'photo_view' })
  h.env.advance(1_000)
  analytics.track({ name: 'category_filter', category: 'Travel' })
  const serialized = JSON.stringify(h.layer())
  expect(serialized).not.toMatch(/page_location|page_title|page_referrer|899546f5|access_token|code=|X-Amz|Bearer|eyJ|@|redirect\.html|https?:\/\/luma/i)
  expect(JSON.stringify(h.sent)).not.toMatch(/page_|title|referrer|url|photoId|userId|token/i)
})

test('rerenders and polling cannot send duplicates inside the duplicate window', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.consent.set('granted')
  const count = () => events(h.layer()).length
  analytics.track({ name: 'photo_upload_completed' })
  analytics.track({ name: 'photo_upload_completed' })
  analytics.track({ name: 'photo_upload_completed' })
  expect(count()).toBe(1)
  analytics.track({ name: 'photo_like' })
  expect(count()).toBe(2)
  analytics.track({ name: 'category_filter', category: 'Nature' })
  analytics.track({ name: 'category_filter', category: 'Travel' })
  expect(count()).toBe(4)
  h.env.advance(2_000)
  analytics.track({ name: 'photo_upload_completed' })
  expect(count()).toBe(5)
})

test('declining or withdrawing consent stops collection and sets the GA disable flag', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.consent.set('granted')
  expect(h.frame.target[`ga-disable-${ID}`]).toBe(false)
  analytics.consent.set('denied')
  expect(h.store[CONSENT_STORAGE_KEY]).toBe('denied')
  expect(h.frame.target[`ga-disable-${ID}`]).toBe(true)
  const before = events(h.layer()).length
  analytics.track({ name: 'photo_like' })
  expect(events(h.layer()).length).toBe(before)
  expect(h.layer().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }])
})

test('accepting again after withdrawing clears the disable flag and restores consent without reloading the tag', () => {
  const h = harness()
  const analytics = createGa4Analytics(ID, h.env)
  analytics.consent.set('granted')
  analytics.consent.set('denied')
  analytics.track({ name: 'photo_like' })
  expect(events(h.layer())).toHaveLength(0)
  h.env.advance(2_000)
  analytics.consent.set('granted')
  expect(h.frame.target[`ga-disable-${ID}`]).toBe(false)
  expect(h.layer().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'granted' }])
  analytics.track({ name: 'photo_like' })
  expect(events(h.layer())).toHaveLength(1)
  expect(h.scripts).toHaveLength(1)
  expect(h.layer().filter((call) => call[0] === 'config')).toHaveLength(1)
  expect(h.counters.mounts).toBe(2) // mountFrame itself is idempotent in the browser; the config and script above are not repeated.
})

test('two instances, as React StrictMode creates, load and configure Google only once', () => {
  const store = { [CONSENT_STORAGE_KEY]: 'granted' }
  const first = harness({ store })
  createGa4Analytics(ID, first.env)
  const second = harness({ store, target: first.frame.target })
  second.frame.loadScript = (src) => { first.scripts.push(src) }
  const again = createGa4Analytics(ID, second.env)
  expect(first.scripts).toHaveLength(1)
  expect(first.layer().filter((call) => call[0] === 'config')).toHaveLength(1)
  expect(first.layer().filter((call) => call[0] === 'consent' && call[1] === 'default')).toHaveLength(1)
  again.track({ name: 'photo_view' })
  expect(events(first.layer())).toHaveLength(1)
})

test('Do Not Track and Global Privacy Control keep analytics off and cannot be overridden', () => {
  for (const signals of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
    const h = harness({ signals, store: { [CONSENT_STORAGE_KEY]: 'granted' } })
    const analytics = createGa4Analytics(ID, h.env)
    expect(analytics.consent.getState()).toEqual({ available: true, choice: 'denied', browserOptOut: true })
    analytics.consent.set('granted')
    analytics.track({ name: 'photo_view' })
    expect(h.sent).toEqual([])
    expect(h.counters.mounts).toBe(0)
  }
})

test('a stored acceptance is restored, a stored refusal is respected and bad stored values are ignored', () => {
  const accepted = harness({ store: { [CONSENT_STORAGE_KEY]: 'granted' } })
  createGa4Analytics(ID, accepted.env)
  expect(accepted.scripts).toHaveLength(1)
  const refused = harness({ store: { [CONSENT_STORAGE_KEY]: 'denied' } })
  createGa4Analytics(ID, refused.env)
  expect(refused.scripts).toHaveLength(0)
  const junk = harness({ store: { [CONSENT_STORAGE_KEY]: '<script>' } })
  expect(createGa4Analytics(ID, junk.env).consent.getState().choice).toBe('unset')
})

test('blocked storage, a failing frame and a throwing data layer never break the application', () => {
  const h = harness({ storage: { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } } })
  h.env.mountFrame = () => { throw new Error('frame blocked') }
  const analytics = createGa4Analytics(ID, h.env)
  expect(() => analytics.consent.set('granted')).not.toThrow()
  expect(() => analytics.track({ name: 'photo_like' })).not.toThrow()
  const t = harness()
  const safe = createGa4Analytics(ID, t.env)
  safe.consent.set('granted')
  Object.defineProperty(t.frame.target, 'dataLayer', { get() { throw new Error('layer') }, configurable: true })
  expect(() => safe.track({ name: 'photo_like' })).not.toThrow()
})

test('the local demo has no analytics controls and sends nothing to Google', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => { if (/googletagmanager|google-analytics/.test(request.url())) requests.push(request.url()) })
  await page.goto('/explore')
  await expect(page.getByRole('button', { name: 'Analytics preferences' })).toHaveCount(0)
  await expect(page.locator('#luma-analytics-frame')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('production without a measurement ID has no analytics controls and sends nothing', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => { if (/googletagmanager|google-analytics/.test(request.url())) requests.push(request.url()) })
  await page.goto('http://127.0.0.1:4179/')
  await expect(page.getByRole('link', { name: 'Explore photography' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Analytics preferences' })).toHaveCount(0)
  await expect(page.locator('#luma-analytics-frame')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('the consent text does not describe Google Analytics as anonymous', async ({ page }) => {
  await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort())
  await page.goto('http://127.0.0.1:4180/')
  const text = (await page.getByRole('region', { name: 'Analytics preferences' }).innerText()).toLowerCase()
  expect(text).not.toContain('anonymous')
  expect(text).toContain('ip address')
})

test('production asks first, then loads gtag only inside the isolated frame, once, and stops on decline', async ({ page }) => {
  const google: { url: string; frame: string }[] = []
  await page.route(/googletagmanager\.com|google-analytics\.com/, async (route) => {
    google.push({ url: route.request().url(), frame: route.request().frame().url() })
    await route.abort()
  })
  await page.goto('http://127.0.0.1:4180/explore')
  const banner = page.getByRole('region', { name: 'Analytics preferences' })
  await expect(banner).toBeVisible()
  await expect(page.locator('#luma-analytics-frame')).toHaveCount(0)
  expect(google).toEqual([])
  await banner.getByRole('button', { name: 'Accept analytics' }).click()
  await expect.poll(() => google.length).toBe(1)
  expect(google[0].url).toBe(`https://www.googletagmanager.com/gtag/js?id=${ID}`)
  expect(new URL(google[0].frame).pathname).toBe('/analytics.html')
  await expect(page.locator('#luma-analytics-frame')).toHaveCount(1)
  await expect(page.locator('#luma-analytics-frame')).toHaveAttribute('referrerpolicy', 'no-referrer')
  await expect(banner).toBeHidden()
  await expect(page.getByRole('link', { name: 'Explore photography' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Analytics preferences' }).click()
  await banner.getByRole('button', { name: 'Decline' }).click()
  await expect(banner).toBeHidden()
  const flag = await page.frame({ url: /analytics\.html/ })?.evaluate((id) => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], ID)
  expect(flag).toBe(true)
})

test('stored consent under StrictMode requests the Google tag exactly once and mounts one frame', async ({ page }) => {
  const tags: string[] = []
  await page.route(/googletagmanager\.com|google-analytics\.com/, async (route) => {
    tags.push(route.request().url())
    await route.abort()
  })
  await page.addInitScript((key) => window.localStorage.setItem(key, 'granted'), CONSENT_STORAGE_KEY)
  await page.goto('http://127.0.0.1:4180/')
  await expect(page.getByRole('button', { name: 'Analytics preferences' })).toBeVisible()
  await expect.poll(() => tags.length).toBeGreaterThan(0)
  await page.waitForTimeout(500)
  expect(tags.filter((url) => url.includes('/gtag/js'))).toHaveLength(1)
  await expect(page.locator('#luma-analytics-frame')).toHaveCount(1)
})
