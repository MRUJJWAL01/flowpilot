import { cn } from '../../utils/cn.js'

export default function Input({ className, ...props }) {
  return <input {...props} className={cn('h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-sm text-ink shadow-xs outline-none placeholder:text-muted/70 focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted aria-invalid:border-danger aria-invalid:focus:ring-danger/15 read-only:bg-canvas', className)} />
}
