import { ArrowRight, Plus, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { PageTitle } from '../components/PageTitle'
import { PhotoGrid } from '../components/PhotoGrid'
import { EmptyState, ErrorState, LoadingState } from '../components/States'
import { useGallery } from '../hooks/useGallery'
import { useRemotePage } from '../hooks/useRemotePhotos'
import type { Photo } from '../types/gallery'

export function ProfilePage() {
  const { user, photoList, loading, error, reload, requestSignIn, services } = useGallery()
  const remote = useRemotePage('mine')
  const production = Boolean(services.remote)
  const [selected, setSelected] = useState<Photo | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [clearing, setClearing] = useState(false)
  const photoHeading = useRef<HTMLHeadingElement>(null)
  const owned = production ? remote.photos : photoList.filter((photo) => photo.userId === user?.id)
  const received = owned.reduce((total, photo) => total + photo.likeCount, 0)

  useEffect(() => {
    if (announcement && !selected && !clearing) photoHeading.current?.focus()
  }, [announcement, selected, clearing])

  async function removePhoto() {
    if (!selected && !clearing) return
    setDeleting(true)
    setDeleteError('')
    try {
      if (selected) await services.photos.remove(selected.id)
      else await services.clearLocalActivity?.()
      await reload()
      setAnnouncement(selected ? `${selected.title} was deleted.` : 'Local photos and likes were cleared.')
      setSelected(null)
      setClearing(false)
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'The photograph could not be deleted. Try again.')
    } finally {
      setDeleting(false)
    }
  }

  if (error) return <div className="shell page-content"><ErrorState message={error} onRetry={reload} /></div>
  if (loading || remote.loading) return <div className="shell page-content"><LoadingState /></div>
  if (remote.error) return <div className="shell page-content"><ErrorState message={remote.error} onRetry={remote.retry} /></div>

  return (
    <section className="shell page-content profile-page">
      {!user ? (
        <>
          <PageTitle label="Your space" title="Your profile" />
          <EmptyState title={production ? 'Open your profile' : 'Open your local profile'} action={<button className="button button-primary" type="button" onClick={requestSignIn}>{production ? 'Sign in' : 'Enter the demo'} <ArrowRight size={17} aria-hidden="true" /></button>}>
            {production ? 'Sign in to see your photographs and activity.' : 'Enter the demo to see your photographs and activity in this browser.'}
          </EmptyState>
        </>
      ) : (
        <>
          <div className="profile-intro">
            <div className="profile-identity">
              <div className="profile-avatar"><UserRound size={34} strokeWidth={1.4} aria-hidden="true" /></div>
              <PageTitle label={production ? 'Your profile' : 'Local demo profile'} title={user.displayName}>{user.bio}</PageTitle>
            </div>
            <dl className="profile-stats">
              <div><dt>Photographs</dt><dd>{owned.length}</dd></div>
              <div><dt>Received likes</dt><dd>{received}</dd></div>
            </dl>
          </div>
          <div className="section-heading profile-heading">
            <h2 ref={photoHeading} tabIndex={-1}>Your photographs</h2>
            <Link to="/upload" className="button button-outline"><Plus size={18} aria-hidden="true" /> Upload</Link>
          </div>
          <div className="sr-only" role="status">{announcement}</div>
          {owned.length ? <PhotoGrid photos={owned} headingLevel={3} onDelete={(photo) => {
            setAnnouncement('')
            setDeleteError('')
            setSelected(photo)
          }} /> : (
            <EmptyState title="No photographs yet">{production ? 'Add a photograph to start your gallery.' : 'Add a photograph to start your local gallery.'}</EmptyState>
          )}
          {remote.nextCursor && <button type="button" className="button button-outline mt-5" onClick={remote.loadMore} disabled={remote.loadingMore}>Load more photographs</button>}
          {services.clearLocalActivity && <button type="button" className="button button-outline mt-5" onClick={() => {
            setAnnouncement('')
            setDeleteError('')
            setClearing(true)
          }}>Clear local photos and likes</button>}
        </>
      )}
      {(selected || clearing) && user && (
        <Modal title={selected ? 'Delete photograph?' : 'Clear local photos and likes?'} onClose={() => {
          setSelected(null)
          setClearing(false)
        }} busy={deleting}>
          <p>{selected ? `“${selected.title}” and its likes will be removed from ${production ? 'the gallery' : 'this browser’s gallery'}.` :
            'All demo uploads, any stored originals from earlier uploads, and all likes will be removed from this browser. The sample photographs will remain.'}</p>
          {deleteError && <p role="alert" className="field-error">{deleteError}</p>}
          <div className="modal-actions">
            <button className="button button-outline" type="button" disabled={deleting} onClick={() => { setSelected(null); setClearing(false) }}>Cancel</button>
            <button className="button button-danger" type="button" onClick={removePhoto} disabled={deleting}>
              {deleting ? 'Removing…' : selected ? 'Delete photograph' : 'Clear local data'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
