import { cn } from '../../utils/cn.js'

export default function LoadingSpinner({ label = 'Loading', className }) {
  return <span role="status" className={cn('inline-flex shrink-0 items-center', className)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 animate-spin fill-none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity=".25" />
      <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
    <span className="sr-only">{label}</span>
  </span>
}
