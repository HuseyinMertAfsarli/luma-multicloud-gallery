import { useContext } from 'react'
import { GalleryContext } from './galleryContext'

export function useGallery() {
  const gallery = useContext(GalleryContext)
  if (!gallery) throw new Error('Gallery state is unavailable.')
  return gallery
}
