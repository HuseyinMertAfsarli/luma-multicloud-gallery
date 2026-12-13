import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { GalleryProvider } from './layouts/GalleryProvider'
import { SiteLayout } from './layouts/SiteLayout'
import { ExplorePage } from './pages/ExplorePage'
import { LandingPage } from './pages/LandingPage'
import { LikedPage } from './pages/LikedPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PhotoDetailPage } from './pages/PhotoDetailPage'
import { ProfilePage } from './pages/ProfilePage'
import { UploadPage } from './pages/UploadPage'
import type { GalleryServices } from './services/contracts'

export default function App({ services }: { services: GalleryServices }) {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <GalleryProvider services={services}>
        <Routes>
          <Route element={<SiteLayout />}>
            <Route index element={<LandingPage />} />
            <Route path="explore" element={<ExplorePage />} />
            <Route path="photos/:photoId" element={<PhotoDetailPage />} />
            <Route path="upload" element={<UploadPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="liked" element={<LikedPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </GalleryProvider>
    </BrowserRouter>
  )
}
