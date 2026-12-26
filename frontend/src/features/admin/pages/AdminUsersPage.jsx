import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuth } from '../../../hooks/useAuth.js'
import { adminApi } from '../admin.api.js'
import { logs } from '../../../utils/logs.js'
import { formatDate } from '../../../utils/formatters.js'
import Button from '../../../components/ui/Button.jsx'
import Input from '../../../components/ui/Input.jsx'
import FormField from '../../../components/ui/FormField.jsx'
import Modal from '../../../components/ui/Modal.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx'

const schema = z.strictObject({ search: z.string().trim().max(254), role: z.enum(['', 'USER', 'ADMIN']),
  status: z.enum(['', 'ACTIVE', 'DISABLED']), plan: z.enum(['', 'FREE', 'PRO', 'BUSINESS']) })
const fields = { role: ['USER', 'ADMIN'], status: ['ACTIVE', 'DISABLED'], plan: ['FREE', 'PRO', 'BUSINESS'] }
export default function AdminUsersPage() {
  const { user } = useAuth()
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({})
  const [selected, setSelected] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const pending = useRef(false)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { search: '', role: '', status: '', plan: '' } })
  const query = useQuery({ queryKey: ['admin', user.id, 'users', filters, page],
    queryFn: ({ signal }) => adminApi.users({ ...filters, page, limit: 20 }, signal) })
  const detail = useQuery({ queryKey: ['admin', user.id, 'user', selected], enabled: Boolean(selected),
    queryFn: ({ signal }) => adminApi.user(selected, signal) })
  const mutation = useMutation({ retry: false, mutationFn: ({ id, status }) => adminApi.status(id, status),
    onSuccess: async () => {
      logs.info('Account status changed')
      toast.success('Account status updated.')
      setConfirmation(null)
      await client.invalidateQueries({ queryKey: ['admin', user.id] })
    }, onError: (error) => logs.error('Account status change failed', error) })
  async function confirm() {
    if (pending.current || !confirmation) return
    pending.current = true
    try { await mutation.mutateAsync({ id: confirmation.id, status: confirmation.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' }) }
    catch { /* Preserve the dialog and actionable request error. */ }
    finally { pending.current = false }
  }
  function search(values) {
    setPage(1)
    setFilters(Object.fromEntries(Object.entries(values).filter(([, value]) => value)))
  }
  return <div className="space-y-5">
    <form onSubmit={form.handleSubmit(search)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
      <FormField id="user-search" label="Search" error={form.formState.errors.search}>{(props) =>
        <Input {...props} {...form.register('search')} maxLength={254} placeholder="Name or email" />}</FormField>
      {Object.entries(fields).map(([name, options]) => <FormField key={name} id={'filter-' + name} label={name[0].toUpperCase() + name.slice(1)} error={form.formState.errors[name]}>
        {(props) => <select {...props} {...form.register(name)} className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm">
          <option value="">All</option>{options.map((value) => <option key={value}>{value}</option>)}
        </select>}</FormField>)}
      <Button type="submit" variant="outline" loading={query.isFetching} className="mt-6 self-start">Search</Button>
    </form>
    {query.isPending ? <LoadingSpinner label="Loading users" /> : query.isError ?
      <ErrorState title="Unable to load users" message={query.error.message} onRetry={() => query.refetch()} retrying={query.isFetching} /> :
      !query.data.data.users.length ? <p className="text-sm text-muted">No users match these filters.</p> : <>
        <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[850px] text-left text-sm">
          <caption className="sr-only">User accounts</caption>
          <thead className="bg-canvas text-muted"><tr>{['User', 'Role', 'Plan', 'Status', 'Websites', 'Created', 'Actions'].map((label) =>
            <th key={label} scope="col" className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{query.data.data.users.map((account) => <tr key={account.id}>
            <th scope="row" className="max-w-xs break-words px-4 py-3 font-normal"><span className="block font-medium">{account.name}</span><span className="text-xs text-muted">{account.email}</span></th>
            <td className="px-4 py-3">{account.role}</td><td className="px-4 py-3">{account.plan}</td><td className="px-4 py-3">{account.status}</td>
            <td className="px-4 py-3">{account.websiteCount ?? '—'}</td><td className="px-4 py-3">{formatDate(account.createdAt)}</td>
            <td className="px-4 py-3"><div className="flex gap-2">
              <Button size="small" variant="ghost" onClick={() => setSelected(account.id)} aria-label={'View ' + account.name}>Details</Button>
              {account.role === 'USER' && <Button size="small" variant="outline" disabled={mutation.isPending}
                onClick={() => { mutation.reset(); setConfirmation(account) }}>{account.status === 'ACTIVE' ? 'Disable' : 'Enable'}</Button>}
            </div></td>
          </tr>)}</tbody></table></div>
        {query.data.meta.totalPages > 1 && <div className="flex items-center justify-between gap-3">
          <Button variant="outline" disabled={page === 1 || query.isFetching} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <p className="text-sm text-muted">Page {page} of {query.data.meta.totalPages}</p>
          <Button variant="outline" disabled={page >= query.data.meta.totalPages || query.isFetching} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>}
      </>}
    <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Account details">
      {detail.isPending ? <LoadingSpinner label="Loading account" /> : detail.isError ? <Alert>{detail.error.message}</Alert> : detail.data && <dl className="space-y-3 text-sm">
        {Object.entries({ Name: detail.data.name, Email: detail.data.email, Role: detail.data.role, Status: detail.data.status,
          Plan: detail.data.plan, Websites: detail.data.websiteCount ?? 'Unavailable', Created: formatDate(detail.data.createdAt) }).map(([label, value]) =>
          <div key={label} className="flex justify-between gap-4"><dt className="text-muted">{label}</dt><dd className="break-all text-right">{value}</dd></div>)}
      </dl>}
      <Button className="mt-5" variant="outline" onClick={() => setSelected(null)}>Close</Button>
    </Modal>
    <ConfirmDialog open={Boolean(confirmation)} onClose={() => { if (!mutation.isPending) setConfirmation(null) }}
      title={confirmation?.status === 'ACTIVE' ? 'Disable account?' : 'Enable account?'} pending={mutation.isPending}
      confirmLabel={confirmation?.status === 'ACTIVE' ? 'Disable account' : 'Enable account'} onConfirm={() => { void confirm() }}>
      {confirmation?.status === 'ACTIVE' ? 'This user will be signed out and blocked from accessing their account.' : 'This user can sign in again. Previous sessions stay revoked.'}
      {mutation.isError && <span role="alert" className="mt-3 block text-danger">{mutation.error.message}</span>}
    </ConfirmDialog>
  </div>
}
