import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { useAuth } from '../../../hooks/useAuth.js'
import { useFormAction } from '../../../hooks/useFormAction.js'
import { useCooldown } from '../../../hooks/useCooldown.js'
import { profileSchema } from '../settings.schemas.js'
import FormInput from '../../../components/common/FormInput.jsx'
import FormError from '../../../components/common/FormError.jsx'
import Input from '../../../components/ui/Input.jsx'
import Label from '../../../components/ui/Label.jsx'
import Button from '../../../components/ui/Button.jsx'

export default function ProfileForm() {
  const { user, updateProfile } = useAuth()
  const form = useForm({ resolver: zodResolver(profileSchema), defaultValues: { name: user.name }, values: { name: user.name }, resetOptions: { keepDirtyValues: true } })
  const { onSubmit, pending, retryAt } = useFormAction(form, async (values) => {
    const updated = await updateProfile(values)
    form.reset({ name: updated.name })
    toast.success('Profile updated.')
  })
  const name = useWatch({ control: form.control, name: 'name' })
  const unchanged = name.trim() === user.name
  const cooldown = useCooldown(retryAt)
  return <form onSubmit={onSubmit} noValidate className="max-w-md space-y-3">
    <FormInput form={form} name="name" id="profile-name" label="Full name" autoComplete="name" maxLength={100} />
    <div className="pb-3"><Label htmlFor="profile-email">Email address</Label><Input id="profile-email" type="email" value={user.email} readOnly /></div>
    <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
    <Button type="submit" loading={pending} disabled={!form.formState.isDirty || unchanged || cooldown > 0}>Save changes</Button>
  </form>
}
