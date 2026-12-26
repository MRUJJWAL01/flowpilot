import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router-dom'
import { useFormAction } from '../../../hooks/useFormAction.js'
import { useCooldown } from '../../../hooks/useCooldown.js'
import { authApi } from '../auth.api.js'
import { forgotPasswordSchema } from '../auth.schemas.js'
import FormInput from '../../../components/common/FormInput.jsx'
import FormError from '../../../components/common/FormError.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import Button from '../../../components/ui/Button.jsx'
import { ROUTES } from '../../../constants/routes.js'

export default function ForgotPasswordForm() {
  const [sent, setSent] = useState(false)
  const form = useForm({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } })
  const { onSubmit, pending, retryAt } = useFormAction(form, async (values) => {
    await authApi.forgotPassword(values)
    setSent(true)
  })
  const cooldown = useCooldown(retryAt)
  return <div className="space-y-5">
    {sent ? <Alert variant="info">If an account exists for this email, password reset instructions will be sent.</Alert>
      : <form onSubmit={onSubmit} noValidate className="space-y-3">
        <FormInput form={form} name="email" id="forgot-email" label="Email address" type="email" autoComplete="email" maxLength={254} />
        <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
        <Button type="submit" className="w-full" loading={pending} disabled={cooldown > 0}>Send reset link</Button>
      </form>}
    <p className="text-center text-sm"><Link to={ROUTES.login} className="font-medium text-primary hover:underline">Back to sign in</Link></p>
  </div>
}
