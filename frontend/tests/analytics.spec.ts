import { expect, test } from '@playwright/test'
import { CONSENT_STORAGE_KEY, createGa4Analytics, sanitizedPage } from '../src/analytics/ga4'
import type { AnalyticsEnvironment } from '../src/analytics/ga4'

const ID = 'G-5FKJ9JLSWV'

function fakeEnvironment(overrides: Partial<AnalyticsEnvironment> = {}, store: Record<string, string> = {}) {
  const scripts: string[] = []
  let clock = 1_000
  const env: AnalyticsEnvironment & { advance(ms: number): void } = {
    storage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } },
    location: { origin: 'https://luma.example', pathname: '/explore' },
    signals: {},
    target: {},
    loadScript: (src) => { scripts.push(src) },
    now: () => clock,
    advance: (ms) => { clock += ms },
    ...overrides,
  }
  return { env, scripts, store, layer: () => ((env.target.dataLayer ?? []) as ArrayLike<unknown>[]).map((entry) => Array.from(entry)) }
}

test('a missing or invalid measurement ID disables analytics and shows no controls', () => {
  for (const id of [undefined, '', 'UA-123', 'G-', 'G-lowercase1', 'G-TEST123456; alert(1)']) {
    const { env, scripts, layer } = fakeEnvironment()
    const analytics = createGa4Analytics(id, env)
    expect(analytics.consent.getState().available).toBe(false)
    analytics.consent.set('granted')
    analytics.track({ name: 'photo_like' })
    expect(scripts).toEqual([])
    expect(layer()).toEqual([])
  }
})

test('nothing is loaded or sent before the visitor accepts', () => {
  const { env, scripts, layer } = fakeEnvironment()
  const analytics = createGa4Analytics(ID, env)
  analytics.track({ name: 'photo_view' })
  analytics.track({ name: 'category_filter', category: 'Nature' })
  expect(analytics.consent.getState()).toEqual({ available: true, choice: 'unset', browserOptOut: false })
  expect(scripts).toEqual([])
  expect(layer()).toEqual([])
})

test('accepting configures GA4 with consent defaults denied first, no automatic page view and no ad signals', () => {
  const { env, scripts, layer, store } = fakeEnvironment()
  const analytics = createGa4Analytics(ID, env)
  analytics.consent.set('granted')
  analytics.consent.set('granted')
  expect(scripts).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`])
  expect(store[CONSENT_STORAGE_KEY]).toBe('granted')
  const calls = layer()
  expect(calls[0].slice(0, 3)).toEqual(['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }])
  const config = calls.find((call) => call[0] === 'config')
  expect(config?.[1]).toBe(ID)
  expect(config?.[2]).toEqual({ send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  expect(calls.findIndex((call) => call[0] === 'consent' && call[1] === 'default')).toBeLessThan(calls.findIndex((call) => call[0] === 'config'))
})

test('only the five allowlisted events are sent, with a validated category as the only parameter', () => {
  const { env, layer } = fakeEnvironment()
  const analytics = createGa4Analytics(ID, env)
  analytics.consent.set('granted')
  const sent = (name: string) => layer().filter((call) => call[0] === 'event' && call[1] === name)
  for (const name of ['photo_upload_completed', 'photo_like', 'photo_unlike', 'photo_view'] as const) {
    analytics.track({ name })
    env.advance(1_000)
  }
  analytics.track({ name: 'category_filter', category: 'Nature' })
  env.advance(1_000)
  analytics.track({ name: 'category_filter', category: 'All' })
  env.advance(1_000)
  analytics.track({ name: 'category_filter', category: 'Secret Place' as never })
  analytics.track({ name: 'user_signed_in' } as never)
  analytics.track({ name: 'photo_view', photoId: 'abc' } as never)
  expect(sent('photo_upload_completed')).toHaveLength(1)
  expect(sent('photo_like')).toHaveLength(1)
  expect(sent('photo_unlike')).toHaveLength(1)
  expect(sent('photo_view')).toHaveLength(2)
  expect(sent('category_filter').map((call) => (call[2] as Record<string, string>).category)).toEqual(['Nature', 'All'])
  expect(sent('user_signed_in')).toHaveLength(0)
  for (const call of layer().filter((entry) => entry[0] === 'event')) {
    expect(Object.keys(call[2] as object).sort().filter((key) => !['category', 'page_location', 'page_referrer', 'page_title'].includes(key))).toEqual([])
  }
})

test('page locations, titles and referrers never carry identifiers, queries, hashes or callback data', () => {
  const { env, layer } = fakeEnvironment()
  const analytics = createGa4Analytics(ID, env)
  analytics.consent.set('granted')
  const paths = ['/photos/899546f599e64dc3ad63f3f8439fead2', '/redirect.html', '/explore', '/profile/extra', '/']
  for (const pathname of paths) {
    env.location = { origin: 'https://luma.example', pathname }
    analytics.track({ name: 'photo_view' })
    env.advance(1_000)
  }
  const events = layer().filter((call) => call[0] === 'event').map((call) => call[2] as Record<string, string>)
  expect(events.map((event) => event.page_location)).toEqual([
    'https://luma.example/photos/:id', 'https://luma.example/other', 'https://luma.example/explore', 'https://luma.example/other', 'https://luma.example/',
  ])
  expect(events.every((event) => event.page_referrer === '')).toBe(true)
  const serialized = JSON.stringify(layer())
  expect(serialized).not.toMatch(/899546f5|access_token|id_token|code=|X-Amz|Bearer|eyJ|@|redirect\.html/i)
  expect(sanitizedPage('/photos/abc/extra').path).toBe('/other')
})

test('rerenders and polling cannot send duplicates inside the duplicate window', () => {
  const { env, layer } = fakeEnvironment()
  const analytics = createGa4Analytics(ID, env)
  analytics.consent.set('granted')
  const count = () => layer().filter((call) => call[0] === 'event').length
  analytics.track({ name: 'photo_upload_completed' })
  analytics.track({ name: 'photo_upload_completed' })
  analytics.track({ name: 'photo_upload_completed' })
  expect(count()).toBe(1)
  analytics.track({ name: 'photo_like' })
  expect(count()).toBe(2)
  analytics.track({ name: 'category_filter', category: 'Nature' })
  analytics.track({ name: 'category_filter', category: 'Travel' })
  expect(count()).toBe(4)
  env.advance(2_000)
  analytics.track({ name: 'photo_upload_completed' })
  expect(count()).toBe(5)
})

test('declining or withdrawing consent stops collection and sets the GA disable flag', () => {
  const { env, layer, store } = fakeEnvironment()
  const analytics = createGa4Analytics(ID, env)
  analytics.consent.set('granted')
  expect(env.target[`ga-disable-${ID}`]).toBe(false)
  analytics.consent.set('denied')
  expect(store[CONSENT_STORAGE_KEY]).toBe('denied')
  expect(env.target[`ga-disable-${ID}`]).toBe(true)
  const before = layer().length
  analytics.track({ name: 'photo_like' })
  expect(layer().slice(before - 1).some((call) => call[0] === 'event')).toBe(false)
  expect(layer().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }])
})

test('Do Not Track and Global Privacy Control keep analytics off and cannot be overridden', () => {
  for (const signals of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
    const { env, scripts, layer } = fakeEnvironment({ signals }, { [CONSENT_STORAGE_KEY]: 'granted' })
    const analytics = createGa4Analytics(ID, env)
    expect(analytics.consent.getState()).toEqual({ available: true, choice: 'denied', browserOptOut: true })
    analytics.consent.set('granted')
    analytics.track({ name: 'photo_view' })
    expect(scripts).toEqual([])
    expect(layer()).toEqual([])
  }
})

test('a stored acceptance is restored, a stored refusal is respected and bad stored values are ignored', () => {
  const accepted = fakeEnvironment({}, { [CONSENT_STORAGE_KEY]: 'granted' })
  createGa4Analytics(ID, accepted.env)
  expect(accepted.scripts).toHaveLength(1)
  const refused = fakeEnvironment({}, { [CONSENT_STORAGE_KEY]: 'denied' })
  createGa4Analytics(ID, refused.env)
  expect(refused.scripts).toHaveLength(0)
  const junk = fakeEnvironment({}, { [CONSENT_STORAGE_KEY]: '<script>' })
  expect(createGa4Analytics(ID, junk.env).consent.getState().choice).toBe('unset')
})

test('blocked storage, a throwing loader and a throwing layer never break the application', () => {
  const broken = fakeEnvironment({
    storage: { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } },
    loadScript: () => { throw new Error('script blocked') },
  })
  const analytics = createGa4Analytics(ID, broken.env)
  expect(() => analytics.consent.set('granted')).not.toThrow()
  expect(() => analytics.track({ name: 'photo_like' })).not.toThrow()
  const resilient = fakeEnvironment({ storage: { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } } })
  const safe = createGa4Analytics(ID, resilient.env)
  expect(() => safe.consent.set('granted')).not.toThrow()
  Object.defineProperty(resilient.env.target, 'dataLayer', { get() { throw new Error('layer') }, configurable: true })
  expect(() => safe.track({ name: 'photo_like' })).not.toThrow()
})

test('the local demo has no analytics controls and sends nothing to Google', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => { if (/googletagmanager|google-analytics/.test(request.url())) requests.push(request.url()) })
  await page.goto('/explore')
  await expect(page.getByRole('button', { name: 'Analytics preferences' })).toHaveCount(0)
  expect(requests).toEqual([])
})

test('production without a measurement ID has no analytics controls and sends nothing', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => { if (/googletagmanager|google-analytics/.test(request.url())) requests.push(request.url()) })
  await page.goto('http://127.0.0.1:4179/')
  await expect(page.getByRole('link', { name: 'Explore photography' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Analytics preferences' })).toHaveCount(0)
  expect(requests).toEqual([])
})

test('production with a measurement ID asks first, loads gtag only after acceptance and survives a blocked script', async ({ page }) => {
  const scriptRequests: string[] = []
  await page.route(/googletagmanager\.com|google-analytics\.com/, async (route) => {
    scriptRequests.push(route.request().url())
    await route.abort()
  })
  await page.goto('http://127.0.0.1:4180/')
  const banner = page.getByRole('region', { name: 'Analytics preferences' })
  await expect(banner).toBeVisible()
  expect(scriptRequests).toEqual([])
  await banner.getByRole('button', { name: 'Accept analytics' }).click()
  await expect.poll(() => scriptRequests.length).toBe(1)
  expect(scriptRequests[0]).toBe(`https://www.googletagmanager.com/gtag/js?id=${ID}`)
  await expect(banner).toBeHidden()
  await expect(page.getByRole('link', { name: 'Explore photography' })).toBeVisible()
  await page.getByRole('button', { name: 'Analytics preferences' }).click()
  await banner.getByRole('button', { name: 'Decline' }).click()
  await expect(banner).toBeHidden()
  expect(await page.evaluate(() => (window as unknown as Record<string, unknown>)[`ga-disable-${'G-5FKJ9JLSWV'}`])).toBe(true)
})
