import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import { cn } from '../../utils/cn.js'

const styles = {
  error: 'border-danger/20 bg-danger-soft text-danger',
  success: 'border-success/20 bg-success-soft text-success',
  warning: 'border-warning/20 bg-warning-soft text-warning',
  info: 'border-primary/15 bg-primary-soft text-primary-hover',
}
export default function Alert({ children, variant = 'error', className }) {
  const Icon = variant === 'success' ? CircleCheck : variant === 'info' ? Info : CircleAlert
  return <div role={variant === 'error' ? 'alert' : 'status'} className={cn('flex min-w-0 gap-2.5 rounded-lg border p-3 text-sm leading-5', styles[variant], className)}>
    <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
    <div className="min-w-0 break-words">{children}</div>
  </div>
}
