import { createContext } from 'react'
import type { Photo, User } from '../types/gallery'
import type { GalleryServices } from '../services/contracts'

export interface GalleryState {
  services: GalleryServices
  revision: number
  photoList: Photo[]
  user: User | null
  loading: boolean
  error: string
  reload(): Promise<void>
  requestSignIn(): void
}

export const GalleryContext = createContext<GalleryState | null>(null)
