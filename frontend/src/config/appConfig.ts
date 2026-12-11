interface PublicProductionConfig {
  apiOrigin: string
  tenantId: string
  clientId: string
  apiScope: string
}

export type AppConfig =
  | { mode: 'demo' }
  | { mode: 'production'; availability: 'invalid-mode' | 'missing-configuration' }
  | { mode: 'production'; availability: 'adapters-unavailable'; settings: PublicProductionConfig }

export function resolveAppConfig(env: Readonly<Record<string, unknown>>, development: boolean): AppConfig {
  const mode = env.VITE_LUMA_MODE
  if (mode === 'demo' && development) return { mode: 'demo' }
  if (mode !== undefined && mode !== 'production') return { mode: 'production', availability: 'invalid-mode' }

  const { VITE_LUMA_API_ORIGIN: origin, VITE_LUMA_ENTRA_TENANT_ID: tenantId,
    VITE_LUMA_ENTRA_CLIENT_ID: clientId, VITE_LUMA_API_SCOPE: apiScope } = env
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
  if (typeof origin === 'string' && typeof tenantId === 'string' && uuid.test(tenantId) &&
    typeof clientId === 'string' && uuid.test(clientId) && typeof apiScope === 'string' &&
    /^(api:\/\/|https:\/\/)[^\s?#]+\/[^/\s?#]+$/.test(apiScope)) {
    try {
      const url = new URL(origin)
      if (url.protocol === 'https:' && origin.replace(/\/$/, '') === url.origin) {
        return { mode: 'production', availability: 'adapters-unavailable',
          settings: { apiOrigin: url.origin, tenantId, clientId, apiScope } }
      }
    } catch {
      // Invalid public configuration keeps the production application unavailable.
    }
  }
  return { mode: 'production', availability: 'missing-configuration' }
}
