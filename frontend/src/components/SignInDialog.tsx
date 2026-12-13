import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import type { AuthenticationService } from '../services/contracts'
import { MicrosoftIcon } from './MicrosoftIcon'
import { Modal } from './Modal'

export function SignInDialog({ auth, production, onClose, onSignIn }: {
  auth: AuthenticationService; production: boolean; onClose(): void; onSignIn(): Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function signIn() {
    setBusy(true)
    setError('')
    try {
      await auth.signIn()
      await onSignIn()
      onClose()
      requestAnimationFrame(() => document.getElementById('demo-profile-link')?.focus())
    } catch {
      setError(production ? 'Microsoft sign-in did not complete. Try again with an approved account.' :
        'The local demo could not start. Check your browser storage and try again.')
      setBusy(false)
    }
  }

  return (
    <Modal title={production ? 'Sign in to Luma' : 'Open the local demo'} onClose={onClose} busy={busy}>
      {production ? <p>Use your approved Microsoft account to share photographs and save likes.</p> : <>
        <p className="login-provider"><MicrosoftIcon /> Microsoft Entra ID <span>Planned</span></p>
        <p>Microsoft Entra ID integration is not connected yet.</p>
        <p>Enter the local demo to like and share photos. Your demo activity stays in this browser.</p>
      </>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button button-primary" type="button" onClick={signIn} disabled={busy}>
        {production ? (busy ? 'Opening Microsoft…' : 'Sign in with Microsoft') : (busy ? 'Opening demo…' : 'Enter local demo')}
        <ArrowRight size={17} aria-hidden="true" />
      </button>
    </Modal>
  )
}
