import type { Photo } from '../types/gallery'
import { PhotoCard } from './PhotoCard'

interface PhotoGridProps {
  photos: Photo[]
  featured?: boolean
  headingLevel?: 2 | 3
  onDelete?: (photo: Photo) => void
}

export function PhotoGrid({ photos, featured = false, headingLevel = 2, onDelete }: PhotoGridProps) {
  return (
    <ul className={featured ? 'photo-grid featured-grid' : 'photo-grid masonry-grid'}>
      {photos.map((photo) => <li key={photo.id}>
        <PhotoCard photo={photo} headingLevel={headingLevel} onDelete={onDelete} />
      </li>)}
    </ul>
  )
}
