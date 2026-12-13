import { ArrowLeft, ArrowUpRight, Aperture, CalendarDays } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { LikeButton } from '../components/LikeButton'
import { PhotoImage } from '../components/PhotoImage'
import { ErrorState, LoadingState } from '../components/States'
import { useGallery } from '../hooks/useGallery'
import { useRemoteDetail } from '../hooks/useRemotePhotos'
import { NotFoundPage } from './NotFoundPage'

const formatter = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', day: 'numeric' })

export function PhotoDetailPage() {
  const { photoId } = useParams()
  const { state } = useLocation()
  const { photoList, loading, error, reload, services } = useGallery()
  const remote = useRemoteDetail(photoId)
  const photo = services.remote ? remote.photo : photoList.find((entry) => entry.id === photoId)
  const tracked = useRef<string>(undefined)
  const viewed = photo?.id
  const from = typeof state?.from === 'string' && /^(\/$|\/(explore|liked|profile)(\?|$))/.test(state.from) ? state.from : '/explore'
  const backLabel = from === '/' ? 'Back to home' : from.startsWith('/liked') ? 'Back to liked photos' :
    from.startsWith('/profile') ? 'Back to profile' : 'Back to Explore'

  useEffect(() => {
    if (!viewed || tracked.current === viewed) return
    tracked.current = viewed
    services.analytics.track({ name: 'photo_view' })
  }, [viewed, services])

  if (error) return <div className="shell page-content"><ErrorState message={error} onRetry={reload} /></div>
  if (loading || remote.loading) return <div className="shell page-content"><LoadingState /></div>
  if (remote.error) return <div className="shell page-content"><ErrorState message={remote.error} onRetry={remote.retry} /></div>
  if (!photo) return <NotFoundPage photo />

  return (
    <article className="shell page-content detail-page">
      <Link className="text-link back-link" to={from}><ArrowLeft size={18} aria-hidden="true" /> {backLabel}</Link>
      <div className="detail-layout">
        <div className="detail-image"><PhotoImage image={photo.image} alt={photo.alt} eager /></div>
        <div className="detail-info">
          <Link to={`/explore?category=${photo.category}`} className="tag">{photo.category}</Link>
          <h1>{photo.title}</h1>
          <p className="photo-description">{photo.description}</p>
          <dl className="detail-facts">
            <div>
              <dt><Aperture size={17} aria-hidden="true" /> Photographer</dt>
              <dd>{photo.photographer}</dd>
            </div>
            <div>
              <dt><CalendarDays size={17} aria-hidden="true" /> {photo.credit ? 'Demo publication date' : services.remote ? 'Published' : 'Published locally'}</dt>
              <dd><time dateTime={photo.createdAt}>{formatter.format(new Date(photo.createdAt))}</time></dd>
            </div>
          </dl>
          {photo.status === 'ready' ? <LikeButton photo={photo} expanded /> : <p role="status">Status: {photo.status}</p>}
          {photo.credit && <p className="photo-credit">
            Sample photograph · <a href={photo.credit.source}>Source <ArrowUpRight size={13} aria-hidden="true" /></a>
            <a href={photo.credit.licenseUrl}>{photo.credit.license}</a> · Resized for Luma
          </p>}
        </div>
      </div>
    </article>
  )
}
