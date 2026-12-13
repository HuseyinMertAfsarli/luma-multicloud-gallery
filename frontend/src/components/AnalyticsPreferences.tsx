import { useState, useSyncExternalStore } from 'react'
import type { AnalyticsConsent, ConsentState } from '../analytics/events'

const hidden: ConsentState = { available: false, choice: 'unset', browserOptOut: false }
const noSubscription = () => () => {}

export function AnalyticsPreferences({ consent }: { consent?: AnalyticsConsent }) {
  const state = useSyncExternalStore(consent?.subscribe ?? noSubscription, consent?.getState ?? (() => hidden))
  const [open, setOpen] = useState(false)
  if (!consent || !state.available) return null
  const visible = !state.browserOptOut && (state.choice === 'unset' || open)
  const choose = (choice: 'granted' | 'denied') => { consent.set(choice); setOpen(false) }
  return (
    <>
      <button type="button" className="text-link analytics-link" onClick={() => setOpen((value) => !value)} aria-expanded={visible}>
        Analytics preferences
      </button>
      {state.browserOptOut && <span className="analytics-note">Your browser’s privacy signal keeps analytics off.</span>}
      {visible && (
        <section className="analytics-banner" role="region" aria-label="Analytics preferences">
          <p>
            Luma can measure how it is used (uploads, likes, photo views and category filters) with Google Analytics.
            Google receives these events along with your IP address and browser details, as any website you load does, and may set cookies.
            We do not send your name, account, photo identifiers or photo links. Analytics stay off unless you accept, and you can change your choice at any time.
          </p>
          <div className="analytics-actions">
            <button type="button" className="button button-primary" onClick={() => choose('granted')}>Accept analytics</button>
            <button type="button" className="button button-outline" onClick={() => choose('denied')}>Decline</button>
          </div>
          <p className="analytics-current">Current choice: {state.choice === 'unset' ? 'not set' : state.choice === 'granted' ? 'accepted' : 'declined'}</p>
        </section>
      )}
    </>
  )
}
