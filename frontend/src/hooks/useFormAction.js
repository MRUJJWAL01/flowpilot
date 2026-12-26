import { useRef, useState } from 'react'
import { applyFormError } from '../utils/validation.js'

export function useFormAction(form, action) {
  const active = useRef(false)
  const [pending, setPending] = useState(false)
  const [retryAt, setRetryAt] = useState(0)
  function onSubmit(event) {
    return form.handleSubmit(async (values) => {
      if (active.current) return
      active.current = true
      setPending(true)
      form.clearErrors('root')
      try { await action(values) } catch (error) {
        applyFormError(error, form)
        if (error.retryAfter) setRetryAt(Date.now() + error.retryAfter * 1000)
      } finally {
        active.current = false
        setPending(false)
      }
    })(event)
  }
  return { pending, onSubmit, retryAt }
}
