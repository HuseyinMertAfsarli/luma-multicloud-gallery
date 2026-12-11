import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { PageTitle } from '../components/PageTitle'
import { PhotoGrid } from '../components/PhotoGrid'
import { EmptyState, ErrorState, LoadingState } from '../components/States'
import { useGallery } from '../hooks/useGallery'

export function LikedPage() {
  const { photoList, user, loading, error, reload, requestSignIn } = useGallery()
  const photos = photoList.filter((photo) => photo.liked)
  const previousCount = useRef(photos.length)
  const emptyLink = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (previousCount.current > 0 && photos.length === 0 &&
      (document.activeElement === document.body || document.activeElement === null)) {
      emptyLink.current?.focus()
    }
    previousCount.current = photos.length
  }, [photos.length])

  return (
    <section className="shell page-content">
      <PageTitle label="Your collection" title="Liked photographs">Revisit the photographs that caught your eye.</PageTitle>
      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && !user && <EmptyState title="Open your collection" action={<button className="button button-primary" type="button" onClick={requestSignIn}>Enter the demo <ArrowRight size={17} aria-hidden="true" /></button>}>
        Enter the local demo to start a collection of liked photographs.
      </EmptyState>}
      {!loading && !error && user && (photos.length ? <PhotoGrid photos={photos} /> : (
        <EmptyState title="No liked photographs yet" action={<Link ref={emptyLink} className="button button-primary" to="/explore">Explore photographs <ArrowRight size={17} aria-hidden="true" /></Link>}>
          Tap the heart on a photograph to add it to your collection.
        </EmptyState>
      ))}
    </section>
  )
}
