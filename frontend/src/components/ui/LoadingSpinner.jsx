import { LoaderCircle } from 'lucide-react'
import { cn } from '../../utils/cn.js'

export default function LoadingSpinner({ className, label = 'Loading' }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <LoaderCircle aria-hidden="true" className={cn('size-4 animate-spin motion-reduce:animate-none', className)} />
      <span className="sr-only">{label}</span>
    </span>
  )
}
