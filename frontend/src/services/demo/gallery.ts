import { demoUser } from '../../auth/demoUser'
import { samplePhotos } from '../../data/samplePhotos'
import { categories } from '../../types/gallery'
import type { Photo, PhotoDraft } from '../../types/gallery'
import type { AuthenticationService, DemoPhotosService, LikesService, UploadAuthorizationService, UsersService } from '../contracts'
import { checkFileLimits, maxPhotosPerUser } from '../imageFiles'
import { queryPhotos } from '../photoQuery'
import { readDemo, updateDemo } from './store'
import type { DemoState } from './store'

function requireSession(state: DemoState) {
  if (!state.signedIn) throw new Error('Enter the local demo to continue.')
}

function requireSpace(state: DemoState) {
  if (state.photos.length >= maxPhotosPerUser) {
    throw new Error(`Your local profile can hold up to ${maxPhotosPerUser} photographs.`)
  }
}

function checkDraft(draft: PhotoDraft) {
  if (!draft.title.trim() || draft.title.length > 100) throw new Error('Enter a title of up to 100 characters.')
  if (!draft.description.trim() || draft.description.length > 1000) throw new Error('Enter a description of up to 1,000 characters.')
  if (draft.alt.length > 180) throw new Error('Keep the alt text within 180 characters.')
  if (!categories.includes(draft.category)) throw new Error('Choose a category.')
}

export const demoAuth: AuthenticationService = {
  async currentSession() {
    return (await readDemo()).signedIn ? { userId: demoUser.id } : null
  },
  async signIn() {
    await updateDemo((state) => { state.signedIn = true })
    return { userId: demoUser.id }
  },
  async signOut() {
    await updateDemo((state) => { state.signedIn = false })
  },
}

export const demoUsers: UsersService = {
  async get(userId) {
    if (userId === demoUser.id) return demoUser
    const sample = samplePhotos.find((photo) => photo.userId === userId)
    return sample ? {
      id: userId,
      displayName: sample.photographer,
      bio: 'Photographer credited in the sample collection.',
      createdAt: sample.createdAt,
    } : null
  },
}

export const demoUploadAuthorization: UploadAuthorizationService = {
  async authorize({ draft, contentType, size }) {
    checkFileLimits(contentType, size)
    checkDraft(draft)
    const state = await readDemo()
    requireSession(state)
    requireSpace(state)
    return { kind: 'local', photoId: crypto.randomUUID(), ownerId: demoUser.id }
  },
}

export const demoPhotos: DemoPhotosService = {
  async list(query = {}) {
    const { photos, likedIds, signedIn } = await readDemo()
    const likes = new Set(likedIds)
    const displayPhotos = photos.flatMap((photo) => {
      const display = photo.displayDerivative ? photo.image : photo.thumbnail
      return display ? [{ ...photo, image: display }] : []
    })
    return queryPhotos([...samplePhotos, ...displayPhotos].map((photo) => ({
      ...photo,
      liked: signedIn && likes.has(photo.id),
      likeCount: Number(likes.has(photo.id)),
    })), query)
  },
  async publish(draft, file, onStage) {
    onStage('authorizing')
    const authorization = await demoUploadAuthorization.authorize({ draft, contentType: file.contentType, size: file.size })
    if (authorization.kind !== 'local') throw new Error('Local upload authorization failed.')

    const { photoId, ownerId } = authorization
    const photo: Photo = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description.trim(),
      alt: draft.alt.trim() || draft.description.trim(),
      id: photoId,
      userId: ownerId,
      photographer: demoUser.displayName,
      image: file.display,
      thumbnail: file.thumbnail,
      displayDerivative: true,
      likeCount: 0,
      liked: false,
      status: 'ready',
      createdAt: new Date().toISOString(),
    }

    onStage('saving')
    await updateDemo((state) => {
      requireSession(state)
      requireSpace(state)
      state.photos.push(photo)
    })
    onStage('complete')
    return photoId
  },
  async remove(photoId) {
    await updateDemo((state) => {
      requireSession(state)
      const index = state.photos.findIndex((photo) => photo.id === photoId && photo.userId === demoUser.id)
      if (index === -1) throw new Error('You can only delete your own photographs.')
      state.photos.splice(index, 1)
      state.likedIds = state.likedIds.filter((id) => id !== photoId)
    })
  },
}

export async function clearDemoActivity() {
  await updateDemo((state) => {
    requireSession(state)
    state.photos = []
    state.likedIds = []
  })
}

export const demoLikes: LikesService = {
  async set(photoId, liked) {
    return updateDemo((state) => {
      requireSession(state)
      if (![...samplePhotos, ...state.photos].some((photo) => photo.id === photoId)) {
        throw new Error('This photograph is no longer available.')
      }
      const likes = new Set(state.likedIds)
      const previous = likes.has(photoId)
      if (liked) likes.add(photoId)
      else likes.delete(photoId)
      state.likedIds = [...likes]
      return liked !== previous
    })
  },
}
