import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import Input from './Input.jsx'

export default function PasswordInput({ className, label = 'password', disabled, ...props }) {
  const [visible, setVisible] = useState(false)
  return <div className="relative">
    <Input {...props} disabled={disabled} type={visible ? 'text' : 'password'} className={className ? 'pr-12 ' + className : 'pr-12'} />
    <button type="button" disabled={disabled} aria-label={(visible ? 'Hide ' : 'Show ') + label}
      aria-pressed={visible} onClick={() => setVisible((value) => !value)}
      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted hover:text-ink disabled:cursor-not-allowed">
      {visible ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
    </button>
  </div>
}
