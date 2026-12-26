import { initials } from '../../utils/formatters.js'
import { cn } from '../../utils/cn.js'

export default function Avatar({ name, className }) {
  return <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-hover', className)}>{initials(name)}</span>
}
