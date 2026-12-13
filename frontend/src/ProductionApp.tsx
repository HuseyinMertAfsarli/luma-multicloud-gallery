import { useState } from 'react'
import App from './App'
import { createEntraAuth } from './auth/entra'
import type { PublicProductionConfig } from './config/appConfig'
import { createGa4Analytics } from './analytics/ga4'
import { createApiGallery } from './services/apiGallery'

export default function ProductionApp({ settings }: { settings: PublicProductionConfig }) {
  const [services] = useState(() => createApiGallery(settings, createEntraAuth(settings), createGa4Analytics(import.meta.env.VITE_LUMA_GA_MEASUREMENT_ID)))
  return <App services={services} />
}
