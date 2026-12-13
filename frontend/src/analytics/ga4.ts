import type { AnalyticsConsent, AnalyticsEvent, AnalyticsService, ConsentChoice, ConsentState } from './events'
import { FRAME_ID, FRAME_PATH, MEASUREMENT_ID_PATTERN, parseFrameMessage } from './protocol'
import type { FrameMessage } from './protocol'

export { MEASUREMENT_ID_PATTERN }
export const CONSENT_STORAGE_KEY = 'luma.analytics.consent'
const DUPLICATE_WINDOW_MS = 750

export interface AnalyticsEnvironment {
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  signals: { doNotTrack?: string | null; globalPrivacyControl?: boolean }
  /** Creates the isolated analytics frame once. Must be idempotent. */
  mountFrame(): void
  /** Sends a message to the analytics frame, queued until the frame reports ready. */
  post(message: FrameMessage): void
  now(): number
}

export function browserEnvironment(): AnalyticsEnvironment {
  let storage: Storage | undefined
  try { storage = window.localStorage } catch { storage = undefined }
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  let ready = false
  const queue: FrameMessage[] = []
  const frame = () => document.getElementById(FRAME_ID) as HTMLIFrameElement | null
  const flush = () => {
    const target = frame()?.contentWindow
    while (ready && target && queue.length) target.postMessage(queue.shift(), window.location.origin)
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin || event.source !== frame()?.contentWindow) return
    if (parseFrameMessage(event.data)?.type === 'ready') { ready = true; flush() }
  })
  return {
    storage,
    signals: { doNotTrack: nav.doNotTrack, globalPrivacyControl: nav.globalPrivacyControl },
    mountFrame() {
      if (frame()) return
      const element = document.createElement('iframe')
      element.id = FRAME_ID
      element.src = FRAME_PATH
      element.title = 'Analytics'
      element.hidden = true
      element.tabIndex = -1
      element.setAttribute('aria-hidden', 'true')
      // The frame must not learn the application's URL (which can contain a photo identifier) from document.referrer.
      element.referrerPolicy = 'no-referrer'
      document.body.appendChild(element)
    },
    post(message) { queue.push(message); flush() },
    now: () => Date.now(),
  }
}

/**
 * Consent-gated, allowlisted GA4 adapter. Google's tag runs only inside a fixed-URL frame, nothing is loaded or sent
 * before the visitor accepts, a missing or invalid measurement ID disables everything, and every failure is swallowed.
 * This is pseudonymous usage measurement, not anonymous: Google receives the visitor's IP address and browser details.
 */
export function createGa4Analytics(measurementId: string | undefined, env: AnalyticsEnvironment = browserEnvironment()): AnalyticsService & { consent: AnalyticsConsent } {
  const available = typeof measurementId === 'string' && MEASUREMENT_ID_PATTERN.test(measurementId)
  const browserOptOut = env.signals.doNotTrack === '1' || env.signals.globalPrivacyControl === true
  const listeners = new Set<() => void>()
  let active = false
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

  function start() {
    if (!available || browserOptOut) return
    env.mountFrame()
    env.post({ luma: 'ga4', type: 'start' })
    env.post({ luma: 'ga4', type: 'consent', granted: true })
    active = true
  }

  function stop() {
    if (!available || !active) return
    env.post({ luma: 'ga4', type: 'consent', granted: false })
  }

  function publish() {
    state = { available, choice, browserOptOut }
    listeners.forEach((listener) => listener())
  }

  if (choice === 'granted') { try { start() } catch { /* Ignore. */ } }

  return {
    track(event: AnalyticsEvent) {
      try {
        if (!available || choice !== 'granted' || !active) return
        const message: Record<string, unknown> = { luma: 'ga4', type: 'event', name: event.name }
        if (event.name === 'category_filter') message.category = event.category
        const parsed = parseFrameMessage(message)
        if (!parsed) return
        const key = `${event.name}:${event.name === 'category_filter' ? event.category : ''}`
        const at = env.now()
        if (key === lastKey && at - lastAt < DUPLICATE_WINDOW_MS) return
        lastKey = key
        lastAt = at
        env.post(parsed)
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
        try { if (next === 'granted') start(); else stop() } catch { /* A failing frame must not break Luma. */ }
        publish()
      },
    },
  }
}
