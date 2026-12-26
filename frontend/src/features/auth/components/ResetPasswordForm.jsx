import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth.js'
import { useFormAction } from '../../../hooks/useFormAction.js'
import { useCooldown } from '../../../hooks/useCooldown.js'
import { captureResetToken, clearResetToken } from '../../../services/resetToken.js'
import { resetPasswordSchema } from '../auth.schemas.js'
import FormInput from '../../../components/common/FormInput.jsx'
import FormError from '../../../components/common/FormError.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import Button from '../../../components/ui/Button.jsx'
import { ROUTES } from '../../../constants/routes.js'

export default function ResetPasswordForm() {
  const [token, setToken] = useState(captureResetToken)
  const [invalid, setInvalid] = useState(false)
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const form = useForm({ resolver: zodResolver(resetPasswordSchema), defaultValues: { password: '', confirmPassword: '' } })
  const resetForm = form.reset
  useEffect(() => {
    const changed = () => {
      setToken(captureResetToken())
      setInvalid(false)
      resetForm()
    }
    window.addEventListener('hashchange', changed)
    return () => {
      window.removeEventListener('hashchange', changed)
      clearResetToken()
    }
  }, [resetForm])
  const { onSubmit, pending, retryAt } = useFormAction(form, async ({ password }) => {
    try { await resetPassword({ token, password }) } catch (error) {
      if (error.code === 'INVALID_RESET_TOKEN') { clearResetToken(); setInvalid(true) }
      throw error
    }
    clearResetToken()
    form.reset()
    navigate(ROUTES.login, { replace: true, state: { notice: 'Password updated. Sign in with your new password.' } })
  })
  const cooldown = useCooldown(retryAt)
  return <div className="space-y-5">
    {!token || invalid ? <>
      <Alert>This reset link is invalid or has expired.</Alert>
      <Link to={ROUTES.forgotPassword} className="block text-center text-sm font-medium text-primary hover:underline">Request a new reset link</Link>
    </> : <form onSubmit={onSubmit} noValidate className="space-y-3">
      <FormInput form={form} name="password" id="reset-password" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." />
      <FormInput form={form} name="confirmPassword" id="reset-confirm" label="Confirm password" type="password" autoComplete="new-password" />
      <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
      <Button type="submit" className="w-full" loading={pending} disabled={cooldown > 0}>Reset password</Button>
    </form>}
    <p className="text-center text-sm"><Link to={ROUTES.login} className="font-medium text-primary hover:underline">Back to sign in</Link></p>
  </div>
}
