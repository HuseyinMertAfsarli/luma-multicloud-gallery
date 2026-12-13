export interface PublicProductionConfig {
  apiOrigin: string
  tenantId: string
  clientId: string
  apiScope: string
  mediaOrigin: string
}

export type AppConfig =
  | { mode: 'demo' }
  | { mode: 'production'; availability: 'invalid-mode' | 'missing-configuration' }
  | { mode: 'production'; availability: 'configured'; settings: PublicProductionConfig }

export function resolveAppConfig(env: Readonly<Record<string, unknown>>, development: boolean): AppConfig {
  const mode = env.VITE_LUMA_MODE
  if (mode === 'demo' && development) return { mode: 'demo' }
  if (mode !== undefined && mode !== 'production') return { mode: 'production', availability: 'invalid-mode' }

  const { VITE_LUMA_API_ORIGIN: origin, VITE_LUMA_ENTRA_TENANT_ID: tenantId,
    VITE_LUMA_ENTRA_CLIENT_ID: clientId, VITE_LUMA_API_SCOPE: apiScope, VITE_LUMA_S3_ORIGIN: mediaOrigin } = env
  const uuidBody = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
  const uuid = new RegExp(`^${uuidBody}$`, 'i')
  const nil = '00000000-0000-0000-0000-000000000000'
  const apiAudience = typeof apiScope === 'string' ? new RegExp(`^api://(${uuidBody})/Gallery[.]Access$`).exec(apiScope)?.[1] : undefined
  if (typeof origin === 'string' && typeof tenantId === 'string' && uuid.test(tenantId) &&
    tenantId !== nil && tenantId.toLowerCase() !== '9188040d-6c67-4c5b-b112-36a304b66dad' &&
    typeof clientId === 'string' && uuid.test(clientId) && clientId !== nil && typeof apiScope === 'string' &&
    apiAudience && apiAudience !== nil && apiAudience !== clientId.toLowerCase() && typeof mediaOrigin === 'string' &&
    /^https:\/\/[a-z0-9][a-z0-9-]{1,61}[a-z0-9][.]s3[.]eu-north-1[.]amazonaws[.]com$/.test(mediaOrigin)) {
    try {
      const url = new URL(origin)
      if (url.protocol === 'https:' && origin.replace(/\/$/, '') === url.origin) {
        return { mode: 'production', availability: 'configured',
          settings: { apiOrigin: url.origin, tenantId: tenantId.toLowerCase(), clientId: clientId.toLowerCase(), apiScope, mediaOrigin } }
      }
    } catch {
      // Invalid public configuration keeps the production application unavailable.
    }
  }
  return { mode: 'production', availability: 'missing-configuration' }
}
