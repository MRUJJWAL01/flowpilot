import { isCancelled } from '../api/apiErrors.js'

export const utf8Length = (value) => new TextEncoder().encode(value).length
export function applyFormError(error, form) {
  if (isCancelled(error)) return
  const values = form.getValues()
  const fields = { EMAIL_ALREADY_REGISTERED: 'email', INVALID_CURRENT_PASSWORD: 'currentPassword', PASSWORD_UNCHANGED: 'newPassword' }
  const knownField = fields[error.code]
  if (knownField && knownField in values) {
    form.setError(knownField, { type: 'server', message: error.message }, { shouldFocus: true })
    return
  }
  let mapped = false
  for (const issue of error.errors || []) {
    const field = typeof issue.field === 'string' ? issue.field.replace(/^body\./, '') : ''
    if (field in values && typeof issue.message === 'string') {
      form.setError(field, { type: 'server', message: issue.message }, { shouldFocus: !mapped })
      mapped = true
    }
  }
  if (!mapped) form.setError('root.server', { type: 'server', message: error.message || 'Unable to complete the request. Please try again.' })
}
