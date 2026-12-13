import { demoAnalytics } from '../analytics/demoAnalytics'
import { clearDemoActivity, demoAuth, demoLikes, demoPhotos, demoUsers } from './demo/gallery'
import { subscribeToDemo } from './demo/store'
import { featuredIds, featuredStory } from '../data/samplePhotos'
import type { GalleryServices } from './contracts'

export const services: GalleryServices = {
  auth: demoAuth,
  photos: demoPhotos,
  likes: demoLikes,
  users: demoUsers,
  analytics: demoAnalytics,
  subscribe: subscribeToDemo,
  clearLocalActivity: clearDemoActivity,
  featured: { ids: featuredIds, story: featuredStory },
}
