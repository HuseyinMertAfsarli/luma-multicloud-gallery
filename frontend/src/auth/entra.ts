import { InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser'
import type { AccountInfo } from '@azure/msal-browser'
import type { PublicProductionConfig } from '../config/appConfig'

export class SignInRequired extends Error {
  constructor() { super('Sign in with Microsoft to continue.') }
}

export function createEntraAuth(settings: PublicProductionConfig) {
  const redirectUri = `${window.location.origin}/redirect.html`
  const client = new PublicClientApplication({
    auth: {
      clientId: settings.clientId,
      authority: `https://login.microsoftonline.com/${settings.tenantId}`,
      redirectUri,
    },
    cache: { cacheLocation: 'sessionStorage' },
  })
  let initialization: Promise<void> | undefined
  const init = () => initialization ??= client.initialize().catch(() => {
    throw new Error('Microsoft sign-in could not initialize.')
  })
  const scopes = [settings.apiScope]
  let reauthenticate = false

  function account(): AccountInfo | null {
    const active = client.getActiveAccount()
    if (active?.tenantId === settings.tenantId) return active
    const matches = client.getAllAccounts({ tenantId: settings.tenantId })
    return matches.length === 1 ? matches[0] : null
  }

  return {
    async currentSession() {
      await init()
      const selected = account()
      return selected && !reauthenticate ? { userId: selected.homeAccountId } : null
    },
    async signIn() {
      await init()
      const { account: selected } = await client.loginPopup({ scopes, prompt: 'select_account' })
      if (selected?.tenantId !== settings.tenantId) throw new SignInRequired()
      reauthenticate = false
      client.setActiveAccount(selected)
      return { userId: selected.homeAccountId }
    },
    async signOut() {
      await init()
      const selected = account()
      reauthenticate = true
      try {
        if (selected) await client.logoutPopup({ account: selected, postLogoutRedirectUri: redirectUri })
      } finally {
        client.setActiveAccount(null)
      }
    },
    async getAccessToken(required: boolean, forceRefresh = false) {
      await init()
      const selected = account()
      if (!selected || reauthenticate) {
        if (required) throw new SignInRequired()
        return undefined
      }
      try {
        const result = await client.acquireTokenSilent({ account: selected, scopes, forceRefresh })
        if (!result.accessToken || result.account?.tenantId !== settings.tenantId) throw new SignInRequired()
        return result.accessToken
      } catch (error) {
        if (error instanceof InteractionRequiredAuthError || error instanceof SignInRequired) {
          reauthenticate = true
          throw new SignInRequired()
        }
        throw new Error('Microsoft sign-in is temporarily unavailable.')
      }
    },
  }
}
