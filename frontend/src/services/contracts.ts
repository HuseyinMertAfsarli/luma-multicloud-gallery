import type { Photo, PhotoDraft, PhotoQuery, UploadStage, User } from '../types/gallery'
import type { PreparedPhoto } from './imageFiles'
import type { AnalyticsService } from '../analytics/events'

export interface PhotosService {
  list(query?: PhotoQuery): Promise<Photo[]>
  remove(photoId: string): Promise<void>
}

export interface GalleryPhotosService extends PhotosService {
  publish(draft: PhotoDraft, photo: PreparedPhoto, onStage: (stage: UploadStage) => void, signal?: AbortSignal): Promise<string>
}

export type DemoPhotosService = GalleryPhotosService

export type Collection = 'gallery' | 'mine' | 'liked'

export interface PhotoPage {
  photos: Photo[]
  nextCursor: string | null
}

export interface RemotePhotos {
  page(collection: Collection, query: PhotoQuery, cursor: string | null, signal: AbortSignal): Promise<PhotoPage>
  detail(photoId: string, signal: AbortSignal): Promise<Photo | null>
}

export interface GalleryServices {
  auth: AuthenticationService
  photos: GalleryPhotosService
  users: UsersService
  likes: LikesService
  analytics: AnalyticsService
  subscribe?: (changed: () => void) => () => void
  clearLocalActivity?: () => Promise<void>
  remote?: RemotePhotos
  featured?: {
    ids: readonly string[]
    story: { id: string; image: string; title: string; alt: string; photographer: string; location: string }
  }
}

export interface UsersService {
  get(userId: string): Promise<User | null>
}

export interface LikesService {
  set(photoId: string, liked: boolean): Promise<boolean>
}

export interface Session {
  userId: string
}

export interface AuthenticationService {
  currentSession(): Promise<Session | null>
  signIn(): Promise<Session>
  signOut(): Promise<void>
}

export interface UploadRequest {
  draft: PhotoDraft
  contentType: string
  size: number
}

export type UploadAuthorization =
  | { kind: 'local'; photoId: string; ownerId: string }
  | { kind: 'presigned'; photoId: string; url: string; method: 'PUT'; headers: Readonly<Record<string, string>>; expiresAt: string }
  | { kind: 'presigned'; photoId: string; url: string; method: 'POST'; fields: Readonly<Record<string, string>>; expiresAt: string }

export interface UploadAuthorizationService {
  authorize(request: UploadRequest): Promise<UploadAuthorization>
}
