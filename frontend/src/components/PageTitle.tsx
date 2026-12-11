import type { ReactNode } from 'react'

export function PageTitle({ label, title, children }: { label?: string; title: string; children?: ReactNode }) {
  return (
    <header className="page-intro">
      {label && <p className="eyebrow"><span />{label}</p>}
      <h1>{title}</h1>
      {children && <p className="page-description">{children}</p>}
    </header>
  )
}
