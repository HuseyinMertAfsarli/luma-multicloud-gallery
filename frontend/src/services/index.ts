import { demoAnalytics } from '../analytics/demoAnalytics'
import { clearDemoActivity, demoAuth, demoLikes, demoPhotos, demoUploadAuthorization, demoUsers } from './demo/gallery'
import { subscribeToDemo } from './demo/store'

export const services = {
  auth: demoAuth,
  photos: demoPhotos,
  likes: demoLikes,
  users: demoUsers,
  uploadAuthorization: demoUploadAuthorization,
  analytics: demoAnalytics,
  subscribe: subscribeToDemo,
  clearLocalActivity: clearDemoActivity,
}
