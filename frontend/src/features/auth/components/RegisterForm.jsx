import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth.js'
import { useFormAction } from '../../../hooks/useFormAction.js'
import { useCooldown } from '../../../hooks/useCooldown.js'
import { registerSchema } from '../auth.schemas.js'
import FormInput from '../../../components/common/FormInput.jsx'
import FormError from '../../../components/common/FormError.jsx'
import Button from '../../../components/ui/Button.jsx'
import { ROUTES } from '../../../constants/routes.js'

export default function RegisterForm() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const form = useForm({ resolver: zodResolver(registerSchema), defaultValues: { name: '', email: '', password: '', confirmPassword: '' } })
  const { onSubmit, pending, retryAt } = useFormAction(form, async ({ name, email, password }) => {
    await register({ name, email, password })
    form.reset()
    navigate(ROUTES.dashboard, { replace: true })
  })
  const cooldown = useCooldown(retryAt)
  return <form onSubmit={onSubmit} noValidate className="space-y-3">
    <FormInput form={form} name="name" id="register-name" label="Full name" autoComplete="name" maxLength={100} />
    <FormInput form={form} name="email" id="register-email" label="Email address" type="email" autoComplete="email" maxLength={254} />
    <FormInput form={form} name="password" id="register-password" label="Password" type="password" autoComplete="new-password" hint="At least 10 characters." />
    <FormInput form={form} name="confirmPassword" id="register-confirm" label="Confirm password" type="password" autoComplete="new-password" />
    <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
    <Button type="submit" loading={pending} disabled={cooldown > 0} className="w-full">Create account</Button>
    <p className="pt-2 text-center text-sm text-muted">Already have an account? <Link to={ROUTES.login} className="font-medium text-primary hover:underline">Sign in</Link></p>
  </form>
}
