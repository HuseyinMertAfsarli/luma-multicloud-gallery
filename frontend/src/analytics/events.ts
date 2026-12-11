import type { Category } from '../types/gallery'

export type AnalyticsEvent =
  | { name: 'photo_upload' | 'photo_like' | 'photo_unlike' | 'photo_view' }
  | { name: 'category_filter'; category: Category | 'All' }

export interface AnalyticsService {
  track(event: AnalyticsEvent): void
}
