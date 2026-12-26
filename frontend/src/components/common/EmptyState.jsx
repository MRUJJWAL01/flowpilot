import { Inbox } from 'lucide-react'

export default function EmptyState({ title, description, children }) {
  return (
    <div className="py-8 text-center">
      <Inbox aria-hidden="true" className="mx-auto mb-4 size-7 text-slate-500" />
      <h2 className="font-semibold text-slate-950">{title}</h2>
      {description && <p className="mt-2 text-sm text-slate-600">{description}</p>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  )
}
