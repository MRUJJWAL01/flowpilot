import Label from './Label.jsx'

export default function FormField({ id, label, error, hint, children }) {
  const message = error?.message || hint
  const description = message ? id + '-message' : undefined
  return <div className="min-w-0">
    <Label htmlFor={id}>{label}</Label>
    {children({ id, 'aria-invalid': !!error, 'aria-describedby': description })}
    <div className="min-h-5 pt-1">
      {message && <p id={description} className={error ? 'text-xs leading-4 text-danger' : 'text-xs leading-4 text-muted'} role={error ? 'alert' : undefined}>{message}</p>}
    </div>
  </div>
}
