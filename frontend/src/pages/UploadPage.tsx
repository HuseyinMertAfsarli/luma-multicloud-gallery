import { ArrowRight, HardDrive, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { FileDrop } from '../components/FileDrop'
import { PageTitle } from '../components/PageTitle'
import { EmptyState, ErrorState, LoadingState } from '../components/States'
import { UploadProgress } from '../components/UploadProgress'
import { useGallery } from '../hooks/useGallery'
import { maxPhotosPerUser, preparePhoto } from '../services/imageFiles'
import type { PreparedPhoto } from '../services/imageFiles'
import { categories } from '../types/gallery'
import type { UploadStage } from '../types/gallery'

type Field = 'title' | 'description' | 'category'
type FieldErrors = Partial<Record<Field, string>>

export function UploadPage() {
  const { user, photoList, loading, error, requestSignIn, reload, services } = useGallery()
  const production = Boolean(services.remote)
  const [file, setFile] = useState<PreparedPhoto | null>(null)
  const [checking, setChecking] = useState(false)
  const [fileError, setFileError] = useState('')
  const [fields, setFields] = useState({ title: '', description: '', alt: '', category: '' })
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [publishError, setPublishError] = useState('')
  const [stage, setStage] = useState<UploadStage>()
  const [savedId, setSavedId] = useState('')
  const selection = useRef(0)
  const resultLink = useRef<HTMLAnchorElement>(null)
  const request = useRef<AbortController>(undefined)
  useEffect(() => { if (savedId) resultLink.current?.focus() }, [savedId])
  useEffect(() => () => request.current?.abort(), [user?.id])
  const busy = Boolean(stage && !savedId)
  const ownedCount = photoList.filter((photo) => photo.userId === user?.id).length

  async function pick(files: FileList) {
    const id = ++selection.current
    const next = files[0]
    setFile(null)
    setFileError('')
    setPublishError('')
    setChecking(true)
    try {
      if (files.length !== 1) throw new Error('Choose one photograph at a time.')
      const prepared = await preparePhoto(next, production)
      if (id === selection.current) setFile(prepared)
    } catch (error) {
      if (id === selection.current) setFileError(error instanceof Error ? error.message : 'This file could not be read.')
    } finally {
      if (id === selection.current) setChecking(false)
    }
  }

  function clearFile() {
    selection.current += 1
    setChecking(false)
    setFile(null)
    setFileError('')
    setPublishError('')
  }

  function updateField(field: keyof typeof fields, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }))
    setFieldErrors((previous) => ({ ...previous, [field]: undefined }))
    setPublishError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    if (!user) {
      requestSignIn()
      return
    }
    const errors: FieldErrors = {}
    const category = categories.find((entry) => entry === fields.category)
    if (!fields.title.trim()) errors.title = 'Enter a title for your photograph.'
    if (!fields.description.trim()) errors.description = 'Enter a description for your photograph.'
    if (!category) errors.category = 'Choose a category.'
    setFieldErrors(errors)
    if (!file) setFileError((previous) => previous || 'Choose a photograph before publishing.')
    const firstError = (Object.keys(errors) as Field[])[0]
    if (!file || firstError || !category) {
      document.getElementById(!file ? 'photo-file' : `upload-${firstError}`)?.focus()
      return
    }
    setPublishError('')
    const active = new AbortController()
    request.current = active
    try {
      const id = await services.photos.publish({ ...fields, category }, file, setStage, active.signal)
      if (active.signal.aborted) return
      services.analytics.track({ name: 'photo_upload_completed' })
      await reload()
      setSavedId(id)
    } catch (error) {
      if (active.signal.aborted) return
      setPublishError(error instanceof Error ? error.message : 'The photograph could not be saved.')
      setStage(undefined)
    } finally {
      request.current = undefined
    }
  }

  if (loading) return <div className="shell page-content"><LoadingState message="Opening the upload form…" /></div>
  if (error) return <div className="shell page-content"><ErrorState message={error} onRetry={reload} /></div>

  return (
    <section className="shell page-content upload-page">
      <PageTitle title="Upload a photograph">{production ? 'Add the photograph and its details. It appears in the gallery once processing completes.' : 'Give your image a title, add a little context, and save it to your local gallery.'}</PageTitle>
      {!production && <p className="demo-note"><HardDrive size={18} aria-hidden="true" /> <span><strong>Local demo.</strong> Display copies stay in this browser after sign-out. New uploads save re-encoded display copies without original file metadata. Use <Link className="underline" to="/profile">Profile</Link> to clear local photos and likes.</span></p>}
      <UploadProgress stage={stage} production={production} />
      {savedId ? (
        <>
          <EmptyState title="Your photograph is ready" action={<Link ref={resultLink} className="button button-primary" to={`/photos/${savedId}`}>View photograph <ArrowRight size={17} aria-hidden="true" /></Link>}>
            Find it in Explore or on your profile.
          </EmptyState>
        </>
      ) : (
        <form className="upload-form" onSubmit={submit} noValidate>
          <FileDrop file={file} error={fileError} checking={checking} busy={busy} onPick={pick} onClear={clearFile} />
          <div className="upload-fields">
            <h2 className="form-section-title">Photo details</h2>
            <div className="field">
              <label htmlFor="upload-title">Title</label>
              <input id="upload-title" value={fields.title} placeholder="Give this moment a name" maxLength={100} required disabled={busy}
                aria-invalid={Boolean(fieldErrors.title)} aria-describedby={fieldErrors.title ? 'title-error' : undefined}
                onChange={(event) => updateField('title', event.target.value)} />
              {fieldErrors.title && <p id="title-error" className="field-error" role="alert">{fieldErrors.title}</p>}
            </div>
            <div className="field">
              <label htmlFor="upload-description">Description</label>
              <textarea id="upload-description" value={fields.description} placeholder="Tell the story behind the photograph" maxLength={1000} required disabled={busy}
                aria-invalid={Boolean(fieldErrors.description)} aria-describedby={fieldErrors.description ? 'description-error' : undefined}
                onChange={(event) => updateField('description', event.target.value)} />
              {fieldErrors.description && <p id="description-error" className="field-error" role="alert">{fieldErrors.description}</p>}
            </div>
            <div className="field">
              <label htmlFor="upload-category">Category</label>
              <select id="upload-category" value={fields.category} required disabled={busy} aria-invalid={Boolean(fieldErrors.category)}
                aria-describedby={fieldErrors.category ? 'category-error' : undefined} onChange={(event) => updateField('category', event.target.value)}>
                <option value="">Choose a category</option>
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
              {fieldErrors.category && <p id="category-error" className="field-error" role="alert">{fieldErrors.category}</p>}
            </div>
            <div className="field">
              <label htmlFor="upload-alt">Alt text <span>(optional)</span></label>
              <input id="upload-alt" value={fields.alt} placeholder="Describe what’s visible in the image" maxLength={180} disabled={busy}
                aria-describedby="alt-hint" onChange={(event) => updateField('alt', event.target.value)} />
              <p id="alt-hint" className="field-hint">If left blank, the description is used as alt text.</p>
            </div>
            {publishError && <p className="field-error" role="alert">{publishError}</p>}
            {!production && user && ownedCount >= maxPhotosPerUser && <p className="field-error" role="status">Your local profile can hold up to {maxPhotosPerUser} photographs. Delete one to make room.</p>}
            <button type="submit" className="button button-primary" disabled={busy || checking || Boolean(!production && user && ownedCount >= maxPhotosPerUser)}>
              <Upload size={17} aria-hidden="true" /> {production ? (user ? 'Upload photograph' : 'Sign in to upload') : (user ? 'Publish locally' : 'Enter demo to publish')}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
