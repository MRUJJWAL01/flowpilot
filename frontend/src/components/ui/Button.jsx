import { cn } from '../../utils/cn.js'
import LoadingSpinner from './LoadingSpinner.jsx'

export default function Button({ children, className, disabled, loading = false, type = 'button', ...props }) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
    >
      {loading && <LoadingSpinner label="Working" />}
      {children}
    </button>
  )
}
