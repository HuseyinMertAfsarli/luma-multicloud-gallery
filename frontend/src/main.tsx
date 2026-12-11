import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './index.css'
import { resolveAppConfig } from './config/appConfig'
import { ProductionUnavailable } from './layouts/ProductionUnavailable'

const config = resolveAppConfig(import.meta.env, import.meta.env.DEV)
const DemoApp = import.meta.env.DEV && config.mode === 'demo' ? lazy(() => import('./App')) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {DemoApp ? <Suspense fallback={<p role="status">Opening local demo…</p>}><DemoApp /></Suspense> :
      config.mode === 'production' && <ProductionUnavailable config={config} />}
  </StrictMode>,
)
