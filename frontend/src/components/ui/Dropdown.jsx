import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

export default function Dropdown({ label, trigger, header, items }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const button = useRef(null)
  const menu = useRef(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus()
    const outside = (event) => { if (!root.current?.contains(event.target)) setOpen(false) }
    const escape = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); button.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const navigate = (event) => {
    const controls = [...menu.current.querySelectorAll('[role="menuitem"]:not(:disabled)')]
    const current = controls.indexOf(document.activeElement)
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + controls.length) % controls.length
      controls[index]?.focus()
    }
    if (event.key === 'Tab') { setOpen(false); button.current?.focus() }
  }
  return <div ref={root} className="relative">
    <button ref={button} id={id + '-trigger'} type="button" aria-label={label} aria-haspopup="menu"
      aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen((value) => !value)}
      onKeyDown={(event) => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); setOpen(true) } }}
      className="flex min-h-11 items-center gap-2 rounded-lg p-1.5 text-muted hover:bg-canvas">{trigger}</button>
    {open && <div className="absolute right-0 z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-1.5 shadow-lg">
      {header && <div className="mb-1 border-b border-border px-3 py-3">{header}</div>}
      <div ref={menu} id={id} role="menu" aria-labelledby={id + '-trigger'} onKeyDown={navigate}>
        {items.map(({ id: itemId, label: text, icon: Icon, to, onSelect, disabled }) => {
          const content = <>{Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}{text}</>
          const props = { role: 'menuitem', tabIndex: -1,
            className: 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink hover:bg-canvas focus:bg-canvas',
            onClick: () => { setOpen(false); onSelect?.() } }
          return to ? <Link key={itemId} to={to} {...props}>{content}</Link>
            : <button key={itemId} type="button" disabled={disabled} {...props}>{content}</button>
        })}
      </div>
    </div>}
  </div>
}
