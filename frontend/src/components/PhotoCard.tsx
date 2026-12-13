import { ArrowUpRight, Trash2 } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import type { Photo } from '../types/gallery'
import { LikeButton } from './LikeButton'
import { PhotoImage } from './PhotoImage'

export function PhotoCard({ photo, headingLevel, onDelete }: { photo: Photo; headingLevel: 2 | 3; onDelete?: (photo: Photo) => void }) {
  const location = useLocation()
  const linkState = { from: location.pathname + location.search }
  const url = `/photos/${photo.id}`
  const Heading = headingLevel === 3 ? 'h3' : 'h2'

  return (
    <article className="photo-card">
      <Link className="photo-frame" data-photo={photo.id} to={url} state={linkState} aria-label={`View ${photo.title}`}>
        <PhotoImage image={photo.thumbnail ?? photo.image} alt={photo.alt} />
        <span className="photo-arrow" aria-hidden="true"><ArrowUpRight size={19} /></span>
      </Link>
      <div className="photo-meta">
        <div className="photo-label">
          <span className="photo-category">{photo.category}</span>
          <Heading className="photo-title"><Link to={url} state={linkState}>{photo.title}</Link></Heading>
          <p>{photo.photographer}</p>
        </div>
        <div className="photo-actions">
          {photo.status === 'ready' ? <LikeButton photo={photo} /> : <span role="status">{photo.status}</span>}
          {onDelete && <button type="button" className="icon-button delete-button" aria-label={`Delete ${photo.title}`} onClick={() => onDelete(photo)}>
            <Trash2 size={16} aria-hidden="true" />
          </button>}
        </div>
      </div>
    </article>
  )
}
