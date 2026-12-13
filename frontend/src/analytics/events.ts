import type { Category } from '../types/gallery'

/** The only events Luma sends. Event parameters are limited to a fixed category label. */
export type AnalyticsEvent =
  | { name: 'photo_upload_completed' | 'photo_like' | 'photo_unlike' | 'photo_view' }
  | { name: 'category_filter'; category: Category | 'All' }

export type ConsentChoice = 'granted' | 'denied'

export interface ConsentState {
  /** False when no valid GA4 measurement ID is configured. Nothing is shown or sent. */
  available: boolean
  choice: ConsentChoice | 'unset'
  /** True when the browser sends Do Not Track or Global Privacy Control. Analytics stay off. */
  browserOptOut: boolean
}

export interface AnalyticsConsent {
  getState(): ConsentState
  subscribe(listener: () => void): () => void
  set(choice: ConsentChoice): void
}

export interface AnalyticsService {
  track(event: AnalyticsEvent): void
  consent?: AnalyticsConsent
}
