import type { Photo, PhotoDraft, PhotoQuery, UploadStage, User } from '../types/gallery'
import type { PreparedPhoto } from './imageFiles'

export interface PhotosService {
  list(query?: PhotoQuery): Promise<Photo[]>
  remove(photoId: string): Promise<void>
}

export interface DemoPhotosService extends PhotosService {
  publish(draft: PhotoDraft, photo: PreparedPhoto, onStage: (stage: UploadStage) => void): Promise<string>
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
