import { useEffect } from 'react'
import type { AppConfig } from '../config/appConfig'

export function ProductionUnavailable({ config }: { config: Extract<AppConfig, { mode: 'production' }> }) {
  useEffect(() => { document.title = 'Configuration unavailable | Luma' }, [])
  const message = {
    'invalid-mode': 'This application mode is unavailable. Local demo mode requires the development server.',
    'missing-configuration': 'Production configuration is missing or invalid. Contact the site administrator.',
    'adapters-unavailable': 'Production authentication and API adapters are awaiting integration.',
  }[config.availability]

  return (
    <main className="shell page-content not-found">
      <p className="eyebrow"><span /> Luma</p>
      <h1 className="mt-3 font-editorial text-5xl text-forest">Configuration unavailable</h1>
      <p className="page-description">{message}</p>
      <p className="page-description">Microsoft Entra ID sign-in and protected actions are unavailable.</p>
    </main>
  )
}
