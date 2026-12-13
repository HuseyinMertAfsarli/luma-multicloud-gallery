import { SignInRequired } from '../auth/entra'
import type { AnalyticsService } from '../analytics/events'
import type { PublicProductionConfig } from '../config/appConfig'
import type { Photo, User } from '../types/gallery'
import type { GalleryServices, RemotePhotos, UploadAuthorization } from './contracts'

type Asset = { url: string; expiresAt: string }
type ApiPhoto = Omit<Photo, 'image' | 'thumbnail'> & { media?: { display: Asset; thumbnail: Asset } }
type ApiPage = { items: ApiPhoto[]; nextCursor: string | null }
type ProcessingStatus = { photoId: string; status: string }
type Form = Extract<UploadAuthorization, { method: 'POST' }>
type Auth = GalleryServices['auth'] & { getAccessToken(required: boolean, forceRefresh?: boolean): Promise<string | undefined> }

class ApiError extends Error {
  readonly status: number
  readonly retryAfter: number
  constructor(status: number, retryAfter: string | null) {
    super(
      status === 503 ? 'The gallery service is temporarily unavailable.' :
      status === 403 ? 'Your account is not allowed to perform this action.' :
      status === 429 ? 'Too many requests. Please wait a moment and try again.' :
      'The gallery could not complete this request.',
    )
    this.status = status
    const ms = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '') - Date.now()
    this.retryAfter = Number.isFinite(ms) && ms > 0 ? ms : 0
  }
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const abort = () => { clearTimeout(timer); reject(signal.reason) }
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}

export function createApiGallery(settings: PublicProductionConfig, auth: Auth, analytics: AnalyticsService = { track: () => {} }): GalleryServices {
  async function api<T>(path: string, required: boolean, init: RequestInit = {}): Promise<T> {
    const target = new URL(path, settings.apiOrigin)
    if (target.origin !== settings.apiOrigin || !target.pathname.startsWith('/v1/')) throw new Error('Invalid gallery request.')
    const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000)
    const send = (token?: string) => {
      signal.throwIfAborted()
      const headers = new Headers(init.headers)
      if (token) headers.set('Authorization', `Bearer ${token}`)
      return fetch(target, { ...init, headers, credentials: 'omit', redirect: 'error', cache: 'no-store', signal })
    }
    signal.throwIfAborted()
    const token = await auth.getAccessToken(required)
    if (required && !token) throw new SignInRequired()
    let response = await send(token)
    if (response.status === 401 && token && (!init.method || init.method === 'GET')) {
      const renewed = await auth.getAccessToken(true, true)
      if (!renewed) throw new SignInRequired()
      response = await send(renewed)
    }
    if (response.status === 401) throw new SignInRequired()
    if (!response.ok) throw new ApiError(response.status, response.headers.get('Retry-After'))
    return response.status === 204 ? undefined as T : await response.json() as T
  }

  function derivative(asset: Asset, prefix: string) {
    const url = new URL(asset.url)
    if (url.origin !== settings.mediaOrigin || url.username || url.password || url.hash ||
        !url.pathname.startsWith(prefix) || !Number.isFinite(Date.parse(asset.expiresAt))) {
      throw new Error('The gallery returned an invalid photograph URL.')
    }
    return url.href
  }

  function photo(row: ApiPhoto): Photo {
    const { media, ...fields } = row
    if (fields.status !== 'ready') return { ...fields, image: '' }
    if (!media) throw new Error('The photograph has no available derivatives.')
    return { ...fields, image: derivative(media.display, '/display/'), thumbnail: derivative(media.thumbnail, '/thumbnails/') }
  }

  const remote: RemotePhotos = {
    async page(collection, query, cursor, signal) {
      const path = { gallery: '/v1/photos', mine: '/v1/me/photos', liked: '/v1/me/likes' }[collection]
      const params = new URLSearchParams()
      if (query.text?.trim()) params.set('q', query.text.trim())
      if (query.category) params.set('category', query.category)
      if (query.sort) params.set('sort', query.sort)
      if (cursor) params.set('cursor', cursor)
      const result = await api<ApiPage>(`${path}?${params}`, collection !== 'gallery', { signal })
      return { photos: result.items.map(photo), nextCursor: result.nextCursor }
    },
    async detail(id, signal) {
      try {
        return photo(await api<ApiPhoto>(`/v1/photos/${encodeURIComponent(id)}`, false, { signal }))
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
  }

  const requests = new WeakMap<File, { key: string; draft: string; uploaded?: string }>()
  return {
    auth,
    remote,
    analytics,
    users: { get: () => api<User>('/v1/me', true) },
    likes: {
      async set(id, liked) {
        const result = await api<{ liked: boolean }>(`/v1/photos/${encodeURIComponent(id)}/like`, true, { method: liked ? 'PUT' : 'DELETE' })
        return result.liked === liked
      },
    },
    photos: {
      async list(query) { return (await remote.page('gallery', query ?? {}, null, AbortSignal.timeout(15_000))).photos },
      remove: (id) => api<void>(`/v1/photos/${encodeURIComponent(id)}`, true, { method: 'DELETE' }),
      async publish(draft, file, onStage, signal = new AbortController().signal) {
        if (!file.original) throw new Error('Choose the original photograph again.')
        const body = JSON.stringify({ ...draft, contentType: file.contentType, size: file.size })
        const previous = requests.get(file.original)
        const reservation = previous?.draft === body ? previous : { key: crypto.randomUUID(), draft: body }
        requests.set(file.original, reservation)
        let photoId = reservation.uploaded
        if (!photoId) {
          onStage('authorizing')
          let form = await api<Form>('/v1/uploads', true, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': reservation.key }, body, signal,
          })
          photoId = form.photoId
          if (Date.parse(form.expiresAt) <= Date.now() + 15_000) {
            form = await api<Form>(`/v1/uploads/${encodeURIComponent(photoId)}/renew`, true, { method: 'POST', signal })
          }
          const target = new URL(form.url)
          if (form.kind !== 'presigned' || form.method !== 'POST' || form.photoId !== photoId ||
              target.origin !== settings.mediaOrigin || target.pathname !== '/' || target.search || target.hash ||
              target.username || target.password || !(Date.parse(form.expiresAt) > Date.now()) ||
              form.fields['Content-Type'] !== file.contentType || !form.fields.key?.startsWith('original/') ||
              Object.keys(form.fields).some((field) => field.toLowerCase() === 'file')) {
            throw new Error('The upload authorization is invalid or expired.')
          }
          const fields = new FormData()
          for (const [name, value] of Object.entries(form.fields)) fields.append(name, value)
          fields.append('file', file.original, 'photo')
          onStage('saving')
          const upload = await fetch(target, {
            method: 'POST', body: fields, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
            signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
          })
          if (!upload.ok) throw new Error('Storage could not accept this upload. Please try again.')
          reservation.uploaded = photoId
        }
        onStage('processing')
        const tracking = AbortSignal.any([signal, AbortSignal.timeout(120_000)])
        let delay = 2000
        try {
          while (!tracking.aborted) {
            let retryAfter = 0
            try {
              const result: ProcessingStatus = await api<ProcessingStatus>(`/v1/photos/${encodeURIComponent(photoId)}/status`, true, { signal: tracking })
              if (result.photoId !== photoId) throw new Error('Unexpected upload status.')
              if (result.status === 'ready') {
                requests.delete(file.original)
                onStage('complete')
                return photoId
              }
              if (!['pending', 'processing'].includes(result.status)) {
                requests.delete(file.original)
                throw new Error('The photograph could not be processed. Check your profile for its status.')
              }
            } catch (error) {
              if (!(error instanceof ApiError) || ![429, 503].includes(error.status)) throw error
              retryAfter = error.retryAfter
            }
            await sleep(Math.max(delay, retryAfter), tracking)
            delay = Math.min(15_000, delay * 2)
          }
        } catch (error) {
          if (!tracking.aborted) throw error
        }
        throw new Error('The upload was accepted. Check your profile for processing progress.')
      },
    },
  }
}
