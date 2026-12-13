import { categories } from '../types/gallery'
import type { AnalyticsConsent, AnalyticsEvent, AnalyticsService, ConsentChoice, ConsentState } from './events'

export const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{6,12}$/
export const CONSENT_STORAGE_KEY = 'luma.analytics.consent'
const DUPLICATE_WINDOW_MS = 750
const EVENT_NAMES = new Set(['photo_upload_completed', 'photo_like', 'photo_unlike', 'photo_view', 'category_filter'])
const PAGES: Record<string, string> = {
  '/': 'Home', '/explore': 'Explore', '/upload': 'Upload', '/profile': 'Profile', '/liked': 'Liked', '/photos/:id': 'Photo',
}

export interface AnalyticsEnvironment {
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  location: { origin: string; pathname: string }
  signals: { doNotTrack?: string | null; globalPrivacyControl?: boolean }
  /** The window-like object that holds dataLayer and the ga-disable flag. */
  target: Record<string, unknown>
  loadScript(src: string): void
  now(): number
}

/** Route template only: no query string, hash, photo identifier or authentication callback data. */
export function sanitizedPage(pathname: string): { path: string; title: string } {
  const trimmed = pathname.replace(/\/+$/, '') || '/'
  const path = /^\/photos\/[^/]+$/.test(trimmed) ? '/photos/:id' : trimmed
  return path in PAGES ? { path, title: PAGES[path] } : { path: '/other', title: 'Other' }
}

export function browserEnvironment(): AnalyticsEnvironment {
  let storage: Storage | undefined
  try { storage = window.localStorage } catch { storage = undefined }
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  return {
    storage,
    location: window.location,
    signals: { doNotTrack: nav.doNotTrack, globalPrivacyControl: nav.globalPrivacyControl },
    target: window as unknown as Record<string, unknown>,
    loadScript(src) {
      const script = document.createElement('script')
      script.async = true
      script.src = src
      script.onerror = () => { /* A blocked script must never affect the application. */ }
      document.head.appendChild(script)
    },
    now: () => Date.now(),
  }
}

/**
 * Consent-gated, allowlisted GA4 adapter. Nothing is loaded or sent before the visitor accepts, a missing or
 * invalid measurement ID disables everything, and every failure is swallowed.
 */
export function createGa4Analytics(measurementId: string | undefined, env: AnalyticsEnvironment = browserEnvironment()): AnalyticsService & { consent: AnalyticsConsent } {
  const available = typeof measurementId === 'string' && MEASUREMENT_ID_PATTERN.test(measurementId)
  const browserOptOut = env.signals.doNotTrack === '1' || env.signals.globalPrivacyControl === true
  const listeners = new Set<() => void>()
  let started = false
  let lastKey = ''
  let lastAt = -Infinity

  function stored(): ConsentChoice | undefined {
    try {
      const value = env.storage?.getItem(CONSENT_STORAGE_KEY)
      return value === 'granted' || value === 'denied' ? value : undefined
    } catch { return undefined }
  }
  let choice: ConsentChoice | 'unset' = browserOptOut ? 'denied' : stored() ?? 'unset'
  let state: ConsentState = { available, choice, browserOptOut }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function gtag(..._args: unknown[]) {
    const layer = (env.target.dataLayer ??= []) as unknown[]
    // gtag.js requires the arguments object itself, not an array of the values.
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments)
  }

  function start() {
    if (started || !available || browserOptOut) return
    started = true
    env.target[`ga-disable-${measurementId}`] = false
    gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
    gtag('js', new Date(env.now()))
    gtag('consent', 'update', { analytics_storage: 'granted' })
    gtag('config', measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    })
    env.loadScript(`https://www.googletagmanager.com/gtag/js?id=${measurementId}`)
  }

  function stop() {
    if (!available) return
    env.target[`ga-disable-${measurementId}`] = true
    if (started) gtag('consent', 'update', { analytics_storage: 'denied' })
  }

  function publish() {
    state = { available, choice, browserOptOut }
    listeners.forEach((listener) => listener())
  }

  if (choice === 'granted') { try { start() } catch { /* Ignore tag failures. */ } }

  return {
    track(event: AnalyticsEvent) {
      try {
        if (!available || choice !== 'granted' || !started || !EVENT_NAMES.has(event.name)) return
        const params: Record<string, string> = {}
        if (event.name === 'category_filter') {
          if (event.category !== 'All' && !(categories as readonly string[]).includes(event.category)) return
          params.category = event.category
        }
        const key = `${event.name}:${params.category ?? ''}`
        const at = env.now()
        if (key === lastKey && at - lastAt < DUPLICATE_WINDOW_MS) return
        lastKey = key
        lastAt = at
        const page = sanitizedPage(env.location.pathname)
        gtag('event', event.name, {
          ...params,
          page_location: `${env.location.origin}${page.path}`,
          page_title: page.title,
          page_referrer: '',
        })
      } catch { /* Analytics must never affect the application. */ }
    },
    consent: {
      getState: () => state,
      subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
      set(next) {
        if (!available || browserOptOut) return
        choice = next
        try { env.storage?.setItem(CONSENT_STORAGE_KEY, next) } catch { /* Choice applies for this page view only. */ }
        try { if (next === 'granted') start(); else stop() } catch { /* A blocked or failing Google tag must not break Luma. */ }
        publish()
      },
    },
  }
}
