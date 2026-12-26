import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../utils/cn.js'
import Button from './Button.jsx'

export default function Modal({ open, onClose, title, children, pending = false, drawer = false }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const dialog = ref.current
    const previous = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [open])
  function containFocus(event) {
    if (event.key !== 'Tab') return
    const controls = [...ref.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true')
    const first = controls[0]
    const last = controls.at(-1)
    if (!first) { event.preventDefault(); ref.current.focus() }
    else if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
      event.preventDefault(); last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus()
    }
  }
  if (!open) return null
  return <dialog ref={ref} aria-labelledby={titleId} tabIndex={-1} onKeyDown={containFocus}
    onCancel={(event) => { event.preventDefault(); if (!pending) onClose() }}
    onClick={(event) => { if (event.target === event.currentTarget && !pending) onClose() }}
    className={cn('fixed m-auto max-h-[calc(100svh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-xl border border-border bg-surface p-0 shadow-xl',
      drawer && 'inset-y-0 left-0 right-auto m-0 h-svh max-h-svh w-72 max-w-[calc(100%_-_2rem)] rounded-none border-y-0 border-l-0')}>
    <div className="p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-base font-semibold">{title}</h2>
        {drawer && <Button size="icon" variant="ghost" aria-label="Close navigation" onClick={onClose} leadingIcon={X} />}
      </div>
      {children}
    </div>
  </dialog>
}
