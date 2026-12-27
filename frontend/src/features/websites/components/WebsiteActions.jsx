import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { websitesApi } from '../websites.api.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { logs } from '../../../utils/logs.js'
import Button from '../../../components/ui/Button.jsx'
import Modal from '../../../components/ui/Modal.jsx'
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx'
import WebsiteForm from './WebsiteForm.jsx'
export default function WebsiteActions({ website, minimum, onArchived }) {
  const { user } = useAuth()
  const client = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [action, setAction] = useState(null)
  const pending = useRef(false)
  const mutation = useMutation({ retry: false, mutationFn: (task) => task === 'archive'
    ? websitesApi.archive(website.id) : websitesApi.status(website.id, website.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE'),
  onSuccess: async (_data, task) => {
    logs.info('Website monitoring updated'); toast.success(task === 'archive' ? 'Website removed.' : 'Monitoring updated.')
    setAction(null)
    await Promise.all([client.invalidateQueries({ queryKey: ['websites', user.id] }), client.invalidateQueries({ queryKey: ['dashboard', user.id] }), client.invalidateQueries({ queryKey: ['audits', user.id, website.id] })])
    if (task === 'archive') onArchived?.()
  }, onError: (error) => logs.error('Website monitoring update failed', error) })
  async function confirm() {
    if (pending.current) return
    pending.current = true
    try { await mutation.mutateAsync(action) } catch { /* Keep the confirmation and request error. */ }
    finally { pending.current = false }
  }
  async function save(values) {
    await websitesApi.update(website.id, values)
    setEditing(false); toast.success('Website updated.')
    await Promise.all([client.invalidateQueries({ queryKey: ['websites', user.id] }), client.invalidateQueries({ queryKey: ['dashboard', user.id] })])
  }
  return <>
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="small" onClick={() => setEditing(true)}>Edit</Button>
      <Button variant="outline" size="small" disabled={mutation.isPending} onClick={() => { mutation.reset(); setAction('status') }}>{website.status === 'ACTIVE' ? 'Pause' : 'Resume'}</Button>
      <Button variant="ghost" size="small" onClick={() => { mutation.reset(); setAction('archive') }}>Remove</Button></div>
    <Modal open={editing} pending={saving} onClose={() => { if (!saving) setEditing(false) }} title="Edit website"><WebsiteForm onPending={setSaving} website={website} minimum={minimum} onSave={save} onCancel={() => setEditing(false)} /></Modal>
    <ConfirmDialog open={Boolean(action)} onClose={() => { if (!mutation.isPending) setAction(null) }}
      title={action === 'archive' ? 'Remove website?' : website.status === 'ACTIVE' ? 'Pause monitoring?' : 'Resume monitoring?'}
      confirmLabel={action === 'archive' ? 'Remove website' : website.status === 'ACTIVE' ? 'Pause monitoring' : 'Resume monitoring'} pending={mutation.isPending} onConfirm={() => { void confirm() }}>
      {action === 'archive' ? 'Monitoring will stop. Saved audit history is retained.' : website.name}
      {mutation.isError && <span role="alert" className="mt-3 block text-danger">{mutation.error.message}</span>}
    </ConfirmDialog>
  </>
}
