import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { PageTitle } from '../components/PageTitle'
import { PhotoGrid } from '../components/PhotoGrid'
import { EmptyState, ErrorState, LoadingState } from '../components/States'
import { useGallery } from '../hooks/useGallery'
import { useRemotePage } from '../hooks/useRemotePhotos'

export function LikedPage() {
  const { photoList, user, loading, error, reload, requestSignIn, services } = useGallery()
  const remote = useRemotePage('liked')
  const photos = services.remote ? remote.photos : photoList.filter((photo) => photo.liked)
  const pending = loading || remote.loading
  const failure = error || remote.error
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
      {pending && !failure && <LoadingState />}
      {failure && <ErrorState message={failure} onRetry={error ? reload : remote.retry} />}
      {!pending && !failure && !user && <EmptyState title="Open your collection" action={<button className="button button-primary" type="button" onClick={requestSignIn}>{services.remote ? 'Sign in' : 'Enter the demo'} <ArrowRight size={17} aria-hidden="true" /></button>}>
        {services.remote ? 'Sign in to see your liked photographs.' : 'Enter the local demo to start a collection of liked photographs.'}
      </EmptyState>}
      {!pending && !failure && user && (photos.length ? <PhotoGrid photos={photos} /> : (
        <EmptyState title="No liked photographs yet" action={<Link ref={emptyLink} className="button button-primary" to="/explore">Explore photographs <ArrowRight size={17} aria-hidden="true" /></Link>}>
          Tap the heart on a photograph to add it to your collection.
        </EmptyState>
      ))}
      {!failure && remote.nextCursor && <button type="button" className="button button-outline mt-5" onClick={remote.loadMore} disabled={remote.loadingMore}>Load more photographs</button>}
    </section>
  )
}
