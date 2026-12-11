import { createContext } from 'react'
import type { Photo, User } from '../types/gallery'

export interface GalleryState {
  photoList: Photo[]
  user: User | null
  loading: boolean
  error: string
  reload(): Promise<void>
  requestSignIn(): void
}

export const GalleryContext = createContext<GalleryState | null>(null)
