import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { SignInDialog } from '../components/SignInDialog'
import { GalleryContext } from '../hooks/galleryContext'
import { services } from '../services'
import type { Photo, User } from '../types/gallery'

interface Snapshot {
  photoList: Photo[]
  user: User | null
  loading: boolean
  error: string
}

export function GalleryProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot>({ photoList: [], user: null, loading: true, error: '' })
  const [signInOpen, setSignInOpen] = useState(false)
  const request = useRef(0)

  const reload = useCallback(async () => {
    const id = ++request.current
    try {
      const [photoList, session] = await Promise.all([services.photos.list(), services.auth.currentSession()])
      const user = session ? await services.users.get(session.userId) : null
      if (id === request.current) setSnapshot({ photoList, user, loading: false, error: '' })
    } catch {
      if (id === request.current) {
        setSnapshot((previous) => ({
          ...previous,
          loading: false,
          error: 'Luma couldn’t read your local gallery. Check browser storage and try again.',
        }))
      }
    }
  }, [])

  useEffect(() => {
    void reload()
    const unsubscribe = services.subscribe(() => { void reload() })
    return () => {
      request.current += 1
      unsubscribe()
    }
  }, [reload])

  return (
    <GalleryContext.Provider value={{ ...snapshot, reload, requestSignIn: () => setSignInOpen(true) }}>
      {children}
      {signInOpen && <SignInDialog onClose={() => setSignInOpen(false)} onSignIn={reload} />}
    </GalleryContext.Provider>
  )
}
