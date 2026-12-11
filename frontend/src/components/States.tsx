import { CircleAlert, Images, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'

export function LoadingState({ message = 'Loading photographs…' }: { message?: string }) {
  return <div className="state-panel loading-state" role="status"><LoaderCircle size={25} aria-hidden="true" /><p>{message}</p></div>
}

export function ErrorState({ message, onRetry }: { message: string; onRetry(): void }) {
  return (
    <div className="state-panel">
      <CircleAlert size={26} aria-hidden="true" />
      <h2>Something went wrong</h2>
      <p role="alert">{message}</p>
      <button className="button button-outline" type="button" onClick={onRetry}>Try again</button>
    </div>
  )
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="state-panel">
      <span className="state-icon"><Images size={24} strokeWidth={1.5} aria-hidden="true" /></span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}
