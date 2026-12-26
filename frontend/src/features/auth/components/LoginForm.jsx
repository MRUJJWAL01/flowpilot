import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth.js'
import { useFormAction } from '../../../hooks/useFormAction.js'
import { useCooldown } from '../../../hooks/useCooldown.js'
import { loginSchema } from '../auth.schemas.js'
import { safeRedirect } from '../../../utils/safeRedirect.js'
import FormInput from '../../../components/common/FormInput.jsx'
import FormError from '../../../components/common/FormError.jsx'
import Button from '../../../components/ui/Button.jsx'
import { ROUTES } from '../../../constants/routes.js'

export default function LoginForm() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const form = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const { onSubmit, pending, retryAt } = useFormAction(form, async (values) => {
    await login(values)
    form.reset()
    navigate(safeRedirect(location.state?.from), { replace: true })
  })
  const cooldown = useCooldown(retryAt)
  return <form onSubmit={onSubmit} noValidate className="space-y-3">
    <FormInput form={form} name="email" id="login-email" label="Email" type="email" autoComplete="email" maxLength={254} />
    <FormInput form={form} name="password" id="login-password" label="Password" type="password" autoComplete="current-password" />
    <div className="flex justify-end"><Link to={ROUTES.forgotPassword} className="text-sm font-medium text-primary hover:underline">Forgot password?</Link></div>
    <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
    <Button type="submit" loading={pending} disabled={cooldown > 0} className="w-full">Sign in</Button>
    <p className="pt-2 text-center text-sm text-muted"><Link to={ROUTES.register} className="font-medium text-primary hover:underline">Create an account</Link></p>
  </form>
}
