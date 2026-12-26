import FormField from '../ui/FormField.jsx'
import Input from '../ui/Input.jsx'
import PasswordInput from '../ui/PasswordInput.jsx'

export default function FormInput({ form, name, label, id, type = 'text', hint, ...props }) {
  const Control = type === 'password' ? PasswordInput : Input
  return <FormField id={id} label={label} error={form.formState.errors[name]} hint={hint}>
    {(accessibility) => <Control {...form.register(name)} {...accessibility} {...props}
      {...(type === 'password' ? { label: label.toLowerCase() } : { type })} />}
  </FormField>
}
