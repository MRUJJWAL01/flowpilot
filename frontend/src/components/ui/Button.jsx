import { cn } from '../../utils/cn.js'
import LoadingSpinner from './LoadingSpinner.jsx'

const variants = {
  primary: 'bg-primary text-white hover:bg-primary-hover border-transparent',
  secondary: 'bg-primary-soft text-primary-hover hover:bg-primary-soft/70 border-transparent',
  outline: 'border-border bg-surface text-ink hover:bg-canvas',
  ghost: 'border-transparent text-muted hover:bg-canvas hover:text-ink',
  destructive: 'border-transparent bg-danger text-white hover:bg-danger/90',
}
export default function Button({ children, className, variant = 'primary', size = 'default',
  disabled, loading = false, leadingIcon: LeadingIcon, trailingIcon: TrailingIcon, type = 'button', ...props }) {
  return <button {...props} type={type} disabled={disabled || loading} aria-busy={loading}
    className={cn('inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55',
      variants[variant], size === 'small' && 'min-h-9 px-3', size === 'icon' && 'size-11 p-0', className)}>
    {loading ? <LoadingSpinner label="Working" /> : LeadingIcon && <LeadingIcon aria-hidden="true" className="size-4" />}
    {children}
    {TrailingIcon && <TrailingIcon aria-hidden="true" className="size-4" />}
  </button>
}
