import { useState } from 'react'
import App from './App'
import { createEntraAuth } from './auth/entra'
import type { PublicProductionConfig } from './config/appConfig'
import { createApiGallery } from './services/apiGallery'

export default function ProductionApp({ settings }: { settings: PublicProductionConfig }) {
  const [services] = useState(() => createApiGallery(settings, createEntraAuth(settings)))
  return <App services={services} />
}
