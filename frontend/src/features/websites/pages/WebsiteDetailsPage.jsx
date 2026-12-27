import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { websitesApi } from '../websites.api.js'
import AuditPanel from '../../audit/components/AuditPanel.jsx'
import WebsiteActions from '../components/WebsiteActions.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'
export default function WebsiteDetailsPage() {
  const { websiteId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const valid = /^[a-f0-9]{24}$/i.test(websiteId || '')
  const query = useQuery({ queryKey: ['websites', user.id, 'detail', websiteId], enabled: valid,
    queryFn: ({ signal }) => websitesApi.detail(websiteId, signal), refetchInterval: 10000 })
  if (!valid) return <ErrorState title="Website not found" message="Check the website link." />
  if (query.isPending) return <LoadingSpinner label="Loading website" />
  if (query.isError) return <ErrorState title="Unable to load website" message={query.error.message} onRetry={() => query.refetch()} retrying={query.isFetching} />
  const { website, entitlements } = query.data
  return <div className="space-y-6">
    <Link to="/websites" className="text-sm text-primary underline">All websites</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div className="space-y-2"><h2 className="text-lg font-semibold">{website.name}</h2>
      <p className="break-all text-sm text-muted">{website.url}</p><p className="text-sm text-muted">{website.status === 'ACTIVE' ? 'Monitoring active' : 'Monitoring paused'} | Every {website.auditIntervalMinutes} minutes</p></div>
      <WebsiteActions website={website} minimum={entitlements.minAuditIntervalMinutes} onArchived={() => navigate('/websites')} /></div>
    <AuditPanel key={website.id} websiteId={website.id} website={website} minAuditIntervalMinutes={entitlements.minAuditIntervalMinutes} />
  </div>
}
