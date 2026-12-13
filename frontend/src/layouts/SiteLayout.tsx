import { ArrowUpRight, Compass, Heart, LogOut, Plus, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import { AnalyticsPreferences } from '../components/AnalyticsPreferences'
import { Brand } from '../components/Brand'
import { useGallery } from '../hooks/useGallery'

export function SiteLayout() {
  const { user, photoList, loading, requestSignIn, reload, services } = useGallery()
  const production = Boolean(services.remote)
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const main = useRef<HTMLElement>(null)
  const [signOutError, setSignOutError] = useState('')
  const detail = useMatch('/photos/:photoId')
  const photoTitle = detail && photoList.find((photo) => photo.id === detail.params.photoId)?.title
  const detailTitle = detail ? photoTitle || (loading || production ? 'Photograph' : 'Photograph unavailable') : undefined

  useEffect(() => {
    const titles: Record<string, string> = {
      '/explore': 'Explore photographs',
      '/upload': 'Upload a photograph',
      '/profile': 'Your profile',
      '/liked': 'Liked photographs',
    }
    const title = detailTitle ?? titles[pathname.replace(/\/$/, '')] ??
      (pathname === '/' ? 'Every moment has a story' : 'Page not found')
    document.title = `${title} | Luma`
  }, [pathname, detailTitle])

  useEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [pathname])

  async function signOut() {
    setSignOutError('')
    try {
      await services.auth.signOut()
      await reload()
    } catch {
      if (production) await reload()
      setSignOutError(production ? 'Couldn’t sign out. Try again.' : 'Couldn’t sign out of the local demo. Try again.')
    }
  }

  return (
    <div className="site">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <div className="shell header-inner">
          <Brand />
          <nav className="primary-nav" aria-label="Main">
            <NavLink to="/explore"><Compass size={17} aria-hidden="true" /><span>Explore</span></NavLink>
            <NavLink to="/liked"><Heart size={17} aria-hidden="true" /><span>Liked</span></NavLink>
            {!production && <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-forest"><span className="status-dot" /> Local demo</span>}
          </nav>
          <div className="header-actions">
            <NavLink to="/upload" className="upload-nav"><Plus size={18} aria-hidden="true" /> <span>Upload</span></NavLink>
            {user ? (
              <>
                <NavLink id="demo-profile-link" className="icon-button profile-nav" to="/profile" aria-label="Profile"><UserRound size={18} aria-hidden="true" /></NavLink>
                <button className="icon-button logout-nav" type="button" onClick={signOut} aria-label={production ? 'Sign out' : 'Sign out of local demo'}><LogOut size={17} aria-hidden="true" /></button>
              </>
            ) : (
              <button className="button button-outline sign-in-nav" type="button" onClick={requestSignIn}>
                {production ? 'Sign in' : <><span className="status-dot" /> Open local demo</>}
              </button>
            )}
          </div>
        </div>
        {signOutError && <p className="shell field-error" role="alert">{signOutError}</p>}
      </header>
      <main id="main-content" ref={main} tabIndex={-1}><Outlet /></main>
      <footer className="site-footer">
        <div className="shell footer-inner">
          <Brand />
          {!production && <p><span className="status-dot" /> Local demo <span className="footer-separator">·</span> Sample photography</p>}
          <Link to="/explore" className="text-link">Explore <ArrowUpRight size={15} aria-hidden="true" /></Link>
          <AnalyticsPreferences consent={services.analytics.consent} />
        </div>
      </footer>
    </div>
  )
}
