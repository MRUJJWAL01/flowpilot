import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth.js'
import { useFormAction } from '../../../hooks/useFormAction.js'
import { useCooldown } from '../../../hooks/useCooldown.js'
import { changePasswordSchema } from '../settings.schemas.js'
import FormInput from '../../../components/common/FormInput.jsx'
import FormError from '../../../components/common/FormError.jsx'
import Button from '../../../components/ui/Button.jsx'
import { ROUTES } from '../../../constants/routes.js'

export default function ChangePasswordForm() {
  const { changePassword } = useAuth()
  const navigate = useNavigate()
  const form = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } })
  const { onSubmit, pending, retryAt } = useFormAction(form, async ({ currentPassword, newPassword }) => {
    await changePassword({ currentPassword, newPassword })
    form.reset()
    navigate(ROUTES.login, { replace: true, state: { notice: 'Password updated. Sign in with your new password.' } })
  })
  const cooldown = useCooldown(retryAt)
  return <form aria-label="Change password" onSubmit={onSubmit} noValidate className="space-y-4">
    <FormInput form={form} name="currentPassword" id="change-current" label="Current password" type="password" autoComplete="current-password" />
    <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
      <FormInput form={form} name="newPassword" id="change-new" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." />
      <FormInput form={form} name="confirmPassword" id="change-confirm" label="Confirm new password" type="password" autoComplete="new-password" />
    </div>
    <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
    <div className="flex flex-wrap items-center justify-end gap-4 border-t border-border pt-4">
      <p className="mr-auto max-w-56 text-xs leading-relaxed text-muted">You'll need to sign in again after changing your password.</p>
      <Button className="w-full sm:w-auto" type="submit" loading={pending} disabled={cooldown > 0}>Update password</Button>
    </div>
  </form>
}
