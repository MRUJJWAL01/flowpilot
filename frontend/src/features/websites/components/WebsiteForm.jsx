import { useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Button from '../../../components/ui/Button.jsx'
import Input from '../../../components/ui/Input.jsx'
import FormField from '../../../components/ui/FormField.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import { logs } from '../../../utils/logs.js'
export default function WebsiteForm({ website, minimum, onSave, onCancel, onPending }) {
  const pending = useRef(false)
  const form = useForm({ resolver: zodResolver(z.strictObject({ name: z.string().trim().min(1, 'Enter a website name').max(100),
    url: z.string().trim().min(1, 'Enter a website URL').max(4096).refine((value) => {
      try { const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : 'https://' + value); return ['http:','https:'].includes(url.protocol) && !url.username && !url.password && !url.port }
      catch { return false }
    }, 'Use an HTTP or HTTPS URL without credentials or a custom port'),
    auditIntervalMinutes: z.number().int().min(minimum, 'Use at least ' + minimum + ' minutes'),
  })), defaultValues: { name: website?.name || '', url: website?.url || '', auditIntervalMinutes: Math.max(website?.auditIntervalMinutes || minimum, minimum) } })
  async function save(values) {
    if (pending.current) return
    pending.current = true
    onPending?.(true)
    form.clearErrors('root')
    try { await onSave(values); logs.info('Website form saved') }
    catch (error) {
      logs.error('Website form failed', error)
      for (const issue of error.errors || []) { const field = issue.field?.replace(/^body\./, ''); if (['name','url','auditIntervalMinutes'].includes(field)) form.setError(field, { message: issue.message }) }
      form.setError('root', { message: error.message })
    } finally { pending.current = false; onPending?.(false) }
  }
  return <form onSubmit={(event) => form.handleSubmit(save)(event)} className="space-y-4">
    <FormField id="website-name" label="Name" error={form.formState.errors.name}>{(props) => <Input {...props} {...form.register('name')} maxLength={100} autoFocus />}</FormField>
    <FormField id="website-url" label="Website URL" error={form.formState.errors.url}>{(props) => <Input {...props} {...form.register('url')} maxLength={4096} inputMode="url" placeholder="https://example.com" />}</FormField>
    <FormField id="website-interval" label="Audit interval (minutes)" error={form.formState.errors.auditIntervalMinutes}>{(props) => <Input {...props} {...form.register('auditIntervalMinutes', { valueAsNumber: true })} type="number" min={minimum} step="1" />}</FormField>
    {form.formState.errors.root && <Alert>{form.formState.errors.root.message}</Alert>}
    <div className="flex justify-end gap-2"><Button variant="outline" disabled={form.formState.isSubmitting} onClick={onCancel}>Cancel</Button>
      <Button type="submit" loading={form.formState.isSubmitting}>{website ? 'Save changes' : 'Add website'}</Button></div>
  </form>
}
