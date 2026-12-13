import { expect, test } from '@playwright/test'
import { resolveAppConfig } from '../src/config/appConfig'
import { createApiGallery } from '../src/services/apiGallery'
import type { PreparedPhoto } from '../src/services/imageFiles'

const tenantId = '10000000-0000-4000-8000-000000000000'
const clientId = '20000000-0000-4000-8000-000000000000'
const apiScope = 'api://30000000-0000-4000-8000-000000000000/Gallery.Access'
const apiOrigin = 'https://api.example.invalid'
const mediaOrigin = 'https://mock-gallery.s3.eu-north-1.amazonaws.com'
const settings = { tenantId, clientId, apiScope, apiOrigin, mediaOrigin }
const origin = 'http://127.0.0.1:4179'

test('production config pins distinct registration IDs, exact delegated scope and the regional media origin', () => {
  const env = {
    VITE_LUMA_MODE: 'production', VITE_LUMA_API_ORIGIN: apiOrigin,
    VITE_LUMA_ENTRA_TENANT_ID: tenantId, VITE_LUMA_ENTRA_CLIENT_ID: clientId,
    VITE_LUMA_API_SCOPE: apiScope, VITE_LUMA_S3_ORIGIN: mediaOrigin,
  }
  expect(resolveAppConfig(env, false)).toEqual({ mode: 'production', availability: 'configured', settings })
  for (const override of [
    { VITE_LUMA_API_SCOPE: `api://${clientId}/Gallery.Access` },
    { VITE_LUMA_API_SCOPE: apiScope.replace('Gallery.Access', 'User.Read') },
    { VITE_LUMA_S3_ORIGIN: 'https://example.invalid' },
    { VITE_LUMA_API_ORIGIN: 'https://api.example.invalid/path' },
  ]) {
    expect(resolveAppConfig({ ...env, ...override }, false)).toEqual({ mode: 'production', availability: 'missing-configuration' })
  }
})

test('configured production reads the real gallery adapter and keeps signed-out profile requests closed', async ({ page }) => {
  const paths: string[] = []
  await page.route(`${apiOrigin}/**`, async (route) => {
    const request = route.request()
    paths.push(new URL(request.url()).pathname)
    expect(request.headers().authorization).toBeUndefined()
    await route.fulfill({ json: { items: [], nextCursor: null }, headers: { 'access-control-allow-origin': origin } })
  })
  await page.goto(`${origin}/profile`)
  await expect(page.getByRole('heading', { name: 'Open your profile' })).toBeVisible()
  await expect(page.getByText(/local demo|sample photography/i)).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Sign in with Microsoft' })).toBeVisible()
  expect(paths.length).toBeGreaterThan(0)
  expect(new Set(paths)).toEqual(new Set(['/v1/photos']))
})

test('production sign-in builds a tenant-pinned PKCE request with the dedicated redirect bridge', async ({ context, page }) => {
  const authority = 'https://login.microsoftonline.com'
  const discovery = `${authority}/${tenantId}/v2.0/.well-known/openid-configuration`
  const authUrl = `${authority}/${tenantId}/oauth2/v2.0/authorize`
  await context.route(`${apiOrigin}/**`, (route) =>
    route.fulfill({ json: { items: [], nextCursor: null }, headers: { 'access-control-allow-origin': origin } }))
  await context.route(`${authority}/**`, async (route) => {
    const url = new URL(route.request().url())
    const headers = { 'access-control-allow-origin': origin }
    if (url.pathname === '/common/discovery/instance') {
      await route.fulfill({ headers, json: {
        tenant_discovery_endpoint: discovery,
        metadata: [{ preferred_network: 'login.microsoftonline.com', preferred_cache: 'login.microsoftonline.com', aliases: ['login.microsoftonline.com'] }],
      } })
    } else if (url.href === discovery) {
      await route.fulfill({ headers, json: {
        issuer: `${authority}/${tenantId}/v2.0`,
        authorization_endpoint: authUrl,
        token_endpoint: `${authority}/${tenantId}/oauth2/v2.0/token`,
        end_session_endpoint: `${authority}/${tenantId}/oauth2/v2.0/logout`,
      } })
    } else {
      await route.fulfill({ headers, body: 'Mock sign-in' })
    }
  })
  await page.goto(`${origin}/profile`)
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click()
  const authRequest = context.waitForEvent('request', { predicate: (request) => request.url().startsWith(`${authUrl}?`) })
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in with Microsoft' }).click()
  const url = new URL((await authRequest).url())
  expect(url.searchParams.get('client_id')).toBe(clientId)
  expect(url.searchParams.get('response_type')).toBe('code')
  expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(url.searchParams.get('redirect_uri')).toBe(`${origin}/redirect.html`)
  expect(url.searchParams.get('scope')?.split(' ')).toContain(apiScope)
  expect(url.searchParams.has('client_secret')).toBe(false)
})

const auth = {
  currentSession: async () => ({ userId: 'browser-account' }),
  signIn: async () => ({ userId: 'browser-account' }),
  signOut: async () => {},
  getAccessToken: async () => 'synthetic-api-access-token',
}
const original = new File(['abc'], 'original.jpg', { type: 'image/jpeg' })
const prepared: PreparedPhoto = {
  name: original.name, original, size: original.size, contentType: original.type, display: original, thumbnail: original,
}
const draft = { title: 'Fixture', description: 'Synthetic photograph', alt: '', category: 'Nature' as const }

test('sends the delegated token only to the API and polls status after an original-file S3 form upload', async () => {
  const prev = globalThis.fetch
  const requests: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init })
    if (String(url) === `${apiOrigin}/v1/uploads`) return Response.json({
      kind: 'presigned', photoId: 'test-id', method: 'POST', url: mediaOrigin,
      expiresAt: new Date(Date.now() + 60_000).toISOString(), fields: { key: 'original/test-id', 'Content-Type': original.type },
    }, { status: 201 })
    if (String(url) === `${mediaOrigin}/`) return new Response(null, { status: 204 })
    return Response.json({ photoId: 'test-id', status: 'ready' })
  }
  try {
    const steps: string[] = []
    const gallery = createApiGallery(settings, auth)
    expect(await gallery.photos.publish(draft, prepared, (step) => steps.push(step))).toBe('test-id')
    expect(steps).toEqual(['authorizing', 'saving', 'processing', 'complete'])
    expect(requests.map(({ url }) => url)).toEqual([
      `${apiOrigin}/v1/uploads`, `${mediaOrigin}/`, `${apiOrigin}/v1/photos/test-id/status`,
    ])
    const reservations = new Headers(requests[0].init?.headers)
    expect(reservations.get('Authorization')).toBe('Bearer synthetic-api-access-token')
    expect(reservations.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/)
    const post = requests[1].init
    expect(new Headers(post?.headers).has('Authorization')).toBe(false)
    expect(post?.redirect).toBe('error')
    expect(post?.credentials).toBe('omit')
    expect(await ((post?.body as FormData).get('file') as Blob).text()).toBe('abc')
    expect(new Headers(requests[2].init?.headers).get('Authorization')).toBe('Bearer synthetic-api-access-token')
  } finally {
    globalThis.fetch = prev
  }
})

test('rejects an upload authorization outside the configured bucket without sending the file', async () => {
  const prev = globalThis.fetch
  const requests: string[] = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return Response.json({
      kind: 'presigned', photoId: 'test-id', method: 'POST', url: 'https://other.example.invalid',
      expiresAt: new Date(Date.now() + 60_000).toISOString(), fields: { key: 'original/test-id', 'Content-Type': original.type },
    })
  }
  try {
    await expect(createApiGallery(settings, auth).photos.publish(draft, prepared, () => {})).rejects.toThrow('invalid or expired')
    expect(requests).toEqual([`${apiOrigin}/v1/uploads`])
  } finally {
    globalThis.fetch = prev
  }
})

test('renews a rejected read once and uses protected profile and like endpoints', async () => {
  const prev = globalThis.fetch
  const records: { path: string; method: string; auth: string | null }[] = []
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url)).pathname
    records.push({ path, method: init?.method ?? 'GET', auth: new Headers(init?.headers).get('Authorization') })
    if (records.length === 1) return Response.json({ error: { message: 'sensitive fixture' } }, { status: 401 })
    return path === '/v1/me' ?
      Response.json({ id: 'verified-user', displayName: 'Photographer', createdAt: '2026-01-01T00:00:00Z', bio: '' }) :
      Response.json({ liked: init?.method === 'PUT', likeCount: 1 })
  }
  try {
    const gallery = createApiGallery(settings, {
      ...auth, getAccessToken: async (required, renew) => required ? (renew ? 'renewed-fixture' : 'cached-fixture') : undefined,
    })
    expect((await gallery.users.get('browser-account'))?.id).toBe('verified-user')
    expect(await gallery.likes.set('photo-1', true)).toBe(true)
    expect(await gallery.likes.set('photo-1', false)).toBe(true)
    expect(records).toEqual([
      { path: '/v1/me', method: 'GET', auth: 'Bearer cached-fixture' },
      { path: '/v1/me', method: 'GET', auth: 'Bearer renewed-fixture' },
      { path: '/v1/photos/photo-1/like', method: 'PUT', auth: 'Bearer cached-fixture' },
      { path: '/v1/photos/photo-1/like', method: 'DELETE', auth: 'Bearer cached-fixture' },
    ])
  } finally {
    globalThis.fetch = prev
  }
})
