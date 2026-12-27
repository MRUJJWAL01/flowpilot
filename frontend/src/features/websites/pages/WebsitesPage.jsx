import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { websitesApi } from '../websites.api.js'
import { logs } from '../../../utils/logs.js'
import { formatDateTime as formatDate } from '../../../utils/formatters.js'
import Button from '../../../components/ui/Button.jsx'
import Modal from '../../../components/ui/Modal.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'
import WebsiteForm from '../components/WebsiteForm.jsx'
import WebsiteActions from '../components/WebsiteActions.jsx'
import AuditRunControls from '../../audit/components/AuditRunControls.jsx'
export default function WebsitesPage() {
  const { user } = useAuth()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const create = useRef(null)
  const query = useQuery({ queryKey: ['websites', user.id, 'list', page], queryFn: ({ signal }) => websitesApi.list({ page, limit: 20 }, signal),
    refetchInterval: (state) => !state.state.error && state.state.data?.data.websites.some((site) => ['QUEUED','RUNNING'].includes(site.latestAudit?.status) || site.status === 'ACTIVE' && !site.latestAudit) ? 5000 : false })
  if (query.isPending) return <LoadingSpinner label="Loading websites" />
  if (query.isError) return <ErrorState title="Unable to load websites" message={query.error.message} onRetry={() => query.refetch()} retrying={query.isFetching} />
  const { websites, entitlements, usage } = query.data.data
  const full = usage.limit !== null && usage.active >= usage.limit
  async function save(values) {
    const payload = JSON.stringify(values)
    if (create.current?.payload !== payload) create.current = { payload, key: crypto.randomUUID() }
    const result = await websitesApi.create(values, create.current.key)
    create.current = null
    logs.info('Website accepted')
    await Promise.all([client.invalidateQueries({ queryKey: ['websites', user.id] }), client.invalidateQueries({ queryKey: ['dashboard', user.id] })])
    navigate('/websites/' + result.websiteId)
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">{usage.active} / {usage.limit ?? 'Unlimited'} active websites</p>
      <Button disabled={full} onClick={() => setAdding(true)}>Add website</Button></div>
    {full && <p className="text-sm text-muted">Pause a website or <Link className="text-primary underline" to="/billing">change your plan</Link> to add another.</p>}
    {!websites.length ? <p className="text-sm text-muted">No websites yet.</p> : <div className="relative overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[950px] text-left text-sm">
      <caption className="sr-only">Monitored websites</caption><thead className="bg-canvas text-muted"><tr>{['Website','Monitoring','Latest audit','Score','Interval','Last successful','Next audit','Actions'].map((label) => <th scope="col" key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">{websites.map((site) => <tr key={site.id}>
        <th scope="row" className="max-w-xs px-4 py-3 font-normal"><Link to={'/websites/' + site.id} className="font-medium text-primary underline">{site.name}</Link><p className="mt-1 break-all text-xs text-muted">{site.url}</p></th>
        <td className="px-4 py-3">{site.status === 'ACTIVE' ? 'Active' : 'Paused'}</td><td className="px-4 py-3">{site.latestAudit?.status || (site.status === 'ACTIVE' ? 'Scheduled' : 'No audits')}</td>
        <td className="px-4 py-3">{site.latestAudit?.overallScore ?? '-'}</td><td className="px-4 py-3">{site.auditIntervalMinutes} min</td>
        <td className="px-4 py-3">{site.lastAuditAt ? formatDate(site.lastAuditAt) : '-'}</td><td className="px-4 py-3">{site.nextAuditAt ? formatDate(site.nextAuditAt) : '-'}</td>
        <td className="space-y-2 px-4 py-3"><WebsiteActions website={site} minimum={entitlements.minAuditIntervalMinutes} />
          <AuditRunControls compact websiteId={site.id} website={site} latest={site.latestAudit} minAuditIntervalMinutes={entitlements.minAuditIntervalMinutes}
            onQueued={() => client.invalidateQueries({ queryKey: ['websites', user.id] })} /></td>
      </tr>)}</tbody></table></div>}
    {query.data.meta.totalPages > 1 && <div className="flex justify-between"><Button variant="outline" disabled={page === 1 || query.isFetching} onClick={() => setPage(page - 1)}>Previous</Button>
      <Button variant="outline" disabled={page === query.data.meta.totalPages || query.isFetching} onClick={() => setPage(page + 1)}>Next</Button></div>}
    <Modal open={adding} pending={saving} onClose={() => { if (!saving) setAdding(false) }} title="Add website"><WebsiteForm onPending={setSaving} minimum={entitlements.minAuditIntervalMinutes} onSave={save} onCancel={() => setAdding(false)} /></Modal>
  </div>
}
