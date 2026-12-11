import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { services } from '../services'
import { MicrosoftIcon } from './MicrosoftIcon'
import { Modal } from './Modal'

export function SignInDialog({ onClose, onSignIn }: { onClose(): void; onSignIn(): Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function signIn() {
    setBusy(true)
    setError('')
    try {
      await services.auth.signIn()
      await onSignIn()
      onClose()
      requestAnimationFrame(() => document.getElementById('demo-profile-link')?.focus())
    } catch {
      setError('The local demo could not start. Check your browser storage and try again.')
      setBusy(false)
    }
  }

  return (
    <Modal title="Open the local demo" onClose={onClose} busy={busy}>
      <p className="login-provider"><MicrosoftIcon /> Microsoft Entra ID <span>Planned</span></p>
      <p>Microsoft Entra ID integration is not connected yet.</p>
      <p>Enter the local demo to like and share photos. Your demo activity stays in this browser.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button button-primary" type="button" onClick={signIn} disabled={busy}>
        {busy ? 'Opening demo…' : 'Enter local demo'} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </Modal>
  )
}
