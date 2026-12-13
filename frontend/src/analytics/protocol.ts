import { categories } from '../types/gallery'

/** Fixed, identifier-free page that hosts Google's tag so Google never reads the application's real URL, title or referrer. */
export const FRAME_PATH = '/analytics.html'
export const FRAME_ID = 'luma-analytics-frame'
export const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{6,12}$/
export const EVENT_NAMES = ['photo_upload_completed', 'photo_like', 'photo_unlike', 'photo_view', 'category_filter'] as const
export type EventName = (typeof EVENT_NAMES)[number]

export type FrameMessage =
  | { luma: 'ga4'; type: 'start' }
  | { luma: 'ga4'; type: 'consent'; granted: boolean }
  | { luma: 'ga4'; type: 'event'; name: EventName; category?: string }
  | { luma: 'ga4'; type: 'ready' }

const categoryValues: readonly string[] = ['All', ...categories]

/** Strict allowlist validation. Anything that is not exactly one of the known shapes is dropped. */
export function parseFrameMessage(data: unknown): FrameMessage | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  const message = data as Record<string, unknown>
  if (message.luma !== 'ga4') return undefined
  const keys = Object.keys(message).sort().join(',')
  if (message.type === 'start' || message.type === 'ready') return keys === 'luma,type' ? { luma: 'ga4', type: message.type } : undefined
  if (message.type === 'consent') return keys === 'granted,luma,type' && typeof message.granted === 'boolean' ? { luma: 'ga4', type: 'consent', granted: message.granted } : undefined
  if (message.type === 'event' && typeof message.name === 'string' && (EVENT_NAMES as readonly string[]).includes(message.name)) {
    const name = message.name as EventName
    if (name === 'category_filter') {
      return keys === 'category,luma,name,type' && typeof message.category === 'string' && categoryValues.includes(message.category)
        ? { luma: 'ga4', type: 'event', name, category: message.category } : undefined
    }
    return keys === 'luma,name,type' ? { luma: 'ga4', type: 'event', name } : undefined
  }
  return undefined
}
