import { CircleAlert } from 'lucide-react'
import Button from '../ui/Button.jsx'

export default function ErrorState({ title = 'Something went wrong', message, onRetry, retrying = false }) {
  return (
    <div role="alert">
      <CircleAlert aria-hidden="true" className="mb-4 size-6 text-rose-600" />
      <h3 className="font-semibold text-slate-950">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
      {onRetry && <Button onClick={onRetry} loading={retrying} className="mt-5">Retry connection</Button>}
    </div>
  )
}
