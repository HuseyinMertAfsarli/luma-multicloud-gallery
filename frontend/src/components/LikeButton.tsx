import { Heart } from 'lucide-react'
import { useState } from 'react'
import { useGallery } from '../hooks/useGallery'
import { services } from '../services'
import type { Photo } from '../types/gallery'

export function LikeButton({ photo, expanded = false }: { photo: Photo; expanded?: boolean }) {
  const { user, reload, requestSignIn } = useGallery()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const label = `Like ${photo.title}`

  async function toggle() {
    if (pending) return
    if (!user) {
      requestSignIn()
      return
    }
    setPending(true)
    setError('')
    try {
      const liked = !photo.liked
      const changed = await services.likes.set(photo.id, liked)
      if (changed) services.analytics.track({ name: liked ? 'photo_like' : 'photo_unlike' })
      await reload()
    } catch {
      setError('Couldn’t save your like. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={expanded ? 'like-area like-expanded' : 'like-area'}>
      <button className={expanded ? 'button button-outline like-button' : 'like-button'} type="button"
        aria-label={label} aria-pressed={photo.liked} aria-disabled={pending} onClick={toggle}>
        <Heart size={expanded ? 20 : 17} fill={photo.liked ? 'currentColor' : 'none'} aria-hidden="true" />
        {expanded && <span>Like photo</span>}
        <span aria-label={`${photo.likeCount} ${photo.likeCount === 1 ? 'like' : 'likes'}`}>{photo.likeCount}</span>
      </button>
      {error && <span className="field-error like-error" role="alert">{error}</span>}
    </div>
  )
}
