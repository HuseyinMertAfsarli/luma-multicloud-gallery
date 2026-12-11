import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface ModalProps {
  title: string
  children: ReactNode
  onClose(): void
  busy?: boolean
}

export function Modal({ title, children, onClose, busy = false }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])

  return (
    <dialog ref={ref} className="modal" aria-labelledby={id} onKeyDown={(event) => {
      if (event.key !== 'Tab') return
      const stops = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (!first || (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next?.focus()
      }
    }} onCancel={(event) => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="modal-content">
        <button className="icon-button modal-close" type="button" aria-label="Close dialog" disabled={busy} onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  )
}
