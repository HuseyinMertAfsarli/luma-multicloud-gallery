import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { PageTitle } from '../components/PageTitle'
import { PhotoGrid } from '../components/PhotoGrid'
import { EmptyState, ErrorState, LoadingState } from '../components/States'
import { useGallery } from '../hooks/useGallery'
import { useRemotePage } from '../hooks/useRemotePhotos'
import { queryPhotos } from '../services/photoQuery'
import { categories } from '../types/gallery'
import type { Category } from '../types/gallery'

export function ExplorePage() {
  const { photoList, loading, error, reload, services } = useGallery()
  const [params, setParams] = useSearchParams()
  const text = params.get('q') ?? ''
  const category = categories.find((entry) => entry === params.get('category'))
  const sort = params.get('sort') === 'most-liked' ? 'most-liked' : 'latest'
  const remote = useRemotePage('gallery', { text, category, sort })
  const photos = services.remote ? remote.photos : queryPhotos(photoList, { text, category, sort })
  const pending = loading || Boolean(services.remote && remote.loading)
  const failure = error || (services.remote ? remote.error : '')

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function selectCategory(value?: Category) {
    setParam('category', value ?? '')
    if (category !== value) services.analytics.track({ name: 'category_filter', category: value ?? 'All' })
  }

  return (
    <section className="shell page-content">
      <PageTitle label="The gallery" title="Explore photographs">
        From near and far, find something that catches your eye.
      </PageTitle>
      <div className="explore-tools">
        <div className="search-box">
          <Search size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="photo-search">Search by title or category</label>
          <input id="photo-search" type="search" maxLength={120} value={text} placeholder="Search by title or category" onChange={(event) => setParam('q', event.target.value)} />
          {text && <button type="button" className="icon-button" aria-label="Clear search" onClick={() => { setParam('q', ''); document.getElementById('photo-search')?.focus() }}><X size={18} aria-hidden="true" /></button>}
        </div>
        <div className="sort-box">
          <SlidersHorizontal size={17} aria-hidden="true" />
          <label htmlFor="photo-sort" className="sr-only">Sort photographs</label>
          <select id="photo-sort" value={sort} onChange={(event) => setParam('sort', event.target.value === 'latest' ? '' : event.target.value)}>
            <option value="latest">Latest</option>
            <option value="most-liked">Most liked</option>
          </select>
        </div>
        <div className="category-list" role="group" aria-label="Filter by category">
          <button type="button" aria-pressed={!category} onClick={() => selectCategory()}>All photographs</button>
          {categories.map((entry) => <button key={entry} type="button" aria-pressed={category === entry} onClick={() => selectCategory(entry)}>{entry}</button>)}
        </div>
      </div>
      {pending && !failure && <LoadingState />}
      {failure && <ErrorState message={failure} onRetry={error ? reload : remote.retry} />}
      {!pending && !failure && (
        <>
          <p className="results-count" role="status">{photos.length} {photos.length === 1 ? 'photograph' : 'photographs'} {!services.remote && <span>· Local demo</span>}</p>
          {photos.length ? <PhotoGrid photos={photos} /> : (
            <EmptyState title="No photographs found" action={<button className="button button-outline" type="button" onClick={() => {
              setParams({}, { replace: true })
              document.getElementById('photo-search')?.focus()
            }}>Clear filters</button>}>
              Try a different search or choose another category.
            </EmptyState>
          )}
          {remote.nextCursor && <button type="button" className="button button-outline mt-5" onClick={remote.loadMore} disabled={remote.loadingMore}>Load more photographs</button>}
        </>
      )}
    </section>
  )
}
