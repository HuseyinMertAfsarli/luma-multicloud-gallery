import type { AnalyticsService } from './events'

// Demo events are intentionally discarded. The production adapter can forward
// the allowlisted event names and categories to GA4.
export const demoAnalytics: AnalyticsService = {
  track() {},
}
