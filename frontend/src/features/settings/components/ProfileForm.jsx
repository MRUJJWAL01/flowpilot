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
import FormField from '../../../components/ui/FormField.jsx'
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
  return <form aria-label="Profile details" onSubmit={onSubmit} noValidate className="space-y-4">
    <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
      <FormInput form={form} name="name" id="profile-name" label="Full name" autoComplete="name" maxLength={100} />
      <FormField id="profile-email" label="Email address" hint="Email cannot be changed.">
        {(accessibility) => <Input {...accessibility} type="email" autoComplete="email" value={user.email} readOnly />}
      </FormField>
    </div>
    <FormError error={form.formState.errors.root?.server} retryAt={retryAt} />
    <div className="flex justify-end border-t border-border pt-4">
      <Button className="w-full sm:w-auto" type="submit" loading={pending} disabled={!form.formState.isDirty || unchanged || cooldown > 0}>Save changes</Button>
    </div>
  </form>
}
