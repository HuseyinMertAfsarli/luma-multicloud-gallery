import { MEASUREMENT_ID_PATTERN, parseFrameMessage } from './protocol'

export interface FrameEnvironment {
  /** The frame window: holds dataLayer and the ga-disable flag. */
  target: Record<string, unknown>
  loadScript(src: string): void
  now(): number
}

/**
 * Runs inside the isolated analytics frame. The frame has a fixed URL and title and no referrer, so Google's own
 * automatic hits (which read the document URL and title) cannot contain application identifiers.
 */
export function createFrameHandler(measurementId: string | undefined, env: FrameEnvironment): (data: unknown) => void {
  const valid = typeof measurementId === 'string' && MEASUREMENT_ID_PATTERN.test(measurementId)
  const initKey = `luma-ga4-initialized-${measurementId}`
  const disableKey = `ga-disable-${measurementId}`

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function gtag(..._args: unknown[]) {
    const layer = (env.target.dataLayer ??= []) as unknown[]
    // gtag.js requires the arguments object itself, not an array of the values.
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments)
  }
  const initialized = () => env.target[initKey] === true

  return (data) => {
    try {
      const message = parseFrameMessage(data)
      if (!valid || !message) return
      if (message.type === 'start') {
        if (initialized()) return
        env.target[initKey] = true
        env.target[disableKey] = false
        gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
        gtag('js', new Date(env.now()))
        gtag('consent', 'update', { analytics_storage: 'granted' })
        gtag('config', measurementId, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
        env.loadScript(`https://www.googletagmanager.com/gtag/js?id=${measurementId}`)
      } else if (message.type === 'consent') {
        if (!initialized()) return
        env.target[disableKey] = !message.granted
        gtag('consent', 'update', { analytics_storage: message.granted ? 'granted' : 'denied' })
      } else if (message.type === 'event') {
        if (!initialized() || env.target[disableKey] === true) return
        gtag('event', message.name, message.category === undefined ? {} : { category: message.category })
      }
    } catch { /* Analytics must never break anything. */ }
  }
}
