import { useEffect, useRef, useState } from 'react'
import type { Collection, PhotoPage } from '../services/contracts'
import type { Photo, PhotoQuery } from '../types/gallery'
import { useGallery } from './useGallery'

export function useRemotePage(collection: Collection, { text, category, sort }: PhotoQuery = {}) {
  const { services: { remote }, user, revision } = useGallery()
  const enabled = Boolean(remote && (collection === 'gallery' || user))
  const key = JSON.stringify([collection, user?.id, text, category, sort, revision])
  const [state, setState] = useState<PhotoPage & { key: string; error: string }>()
  const [loadingMore, setLoadingMore] = useState(false)
  const [retry, setRetry] = useState(0)
  const active = useRef<AbortController>(undefined)
  const nextRequest = useRef<AbortController>(undefined)

  useEffect(() => {
    if (!enabled || !remote) return
    const request = new AbortController()
    active.current = request
    setLoadingMore(false)
    const delay = text ? 200 : 0
    const timer = setTimeout(() => {
      void remote.page(collection, { text, category, sort }, null, request.signal).then((result) => {
        if (!request.signal.aborted) setState({ ...result, key, error: '' })
      }).catch(() => {
        if (!request.signal.aborted) setState({ photos: [], nextCursor: null, key, error: 'Luma couldn’t load these photographs.' })
      })
    }, delay)
    return () => {
      clearTimeout(timer)
      request.abort()
      nextRequest.current?.abort()
      nextRequest.current = undefined
    }
  }, [enabled, remote, collection, text, category, sort, key, retry])

  const current = state?.key === key ? state : undefined
  async function loadMore() {
    if (!remote || !current?.nextCursor || nextRequest.current || !active.current || active.current.signal.aborted) return
    const request = new AbortController()
    nextRequest.current = request
    setLoadingMore(true)
    try {
      const result = await remote.page(collection, { text, category, sort }, current.nextCursor, request.signal)
      const existing = new Set(current.photos.map(({ id }) => id))
      if (!request.signal.aborted) setState({
        key, error: '', photos: [...current.photos, ...result.photos.filter(({ id }) => !existing.has(id))],
        nextCursor: result.nextCursor === current.nextCursor ? null : result.nextCursor,
      })
    } catch {
      if (!request.signal.aborted) setState({ ...current, error: 'Luma couldn’t load the next page. Try again.' })
    } finally {
      if (nextRequest.current === request) {
        nextRequest.current = undefined
        setLoadingMore(false)
      }
    }
  }

  return {
    photos: current?.photos ?? [], loading: enabled && !current, error: current?.error ?? '',
    nextCursor: current?.nextCursor ?? null, loadingMore, loadMore,
    retry: () => { setState(undefined); setRetry((value) => value + 1) },
  }
}

export function useRemoteDetail(id: string | undefined) {
  const { services: { remote }, revision, user } = useGallery()
  const key = JSON.stringify([id, user?.id, revision])
  const [state, setState] = useState<{ key: string; photo: Photo | null; error: string }>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!remote || !id) return
    const request = new AbortController()
    void remote.detail(id, request.signal).then((photo) => {
      if (!request.signal.aborted) setState({ key, photo, error: '' })
    }).catch(() => {
      if (!request.signal.aborted) setState({ key, photo: null, error: 'Luma couldn’t load this photograph.' })
    })
    return () => request.abort()
  }, [remote, id, key, retry])
  const current = state?.key === key ? state : undefined
  return {
    photo: current?.photo, loading: Boolean(remote && id && !current), error: current?.error ?? '',
    retry: () => { setState(undefined); setRetry((value) => value + 1) },
  }
}
