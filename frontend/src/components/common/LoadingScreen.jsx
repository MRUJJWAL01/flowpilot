import LoadingSpinner from '../ui/LoadingSpinner.jsx'

export default function LoadingScreen({ label = 'Loading your account' }) {
  return <div className="flex min-h-svh items-center justify-center gap-3 text-sm text-muted" aria-live="polite">
    <LoadingSpinner label={label} /><span aria-hidden="true">{label}…</span>
  </div>
}
