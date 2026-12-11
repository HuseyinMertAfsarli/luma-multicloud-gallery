import type { Photo, PhotoQuery } from '../types/gallery'

export function queryPhotos(photos: Photo[], query: PhotoQuery): Photo[] {
  const terms = query.text?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? []
  return photos.filter((photo) => {
    const searchable = `${photo.title} ${photo.category}`.toLowerCase()
    return (!query.category || photo.category === query.category) &&
      terms.every((term) => searchable.includes(term))
  }).sort((left, right) => {
    const newest = right.createdAt.localeCompare(left.createdAt)
    return query.sort === 'most-liked' ? right.likeCount - left.likeCount || newest : newest
  })
}
