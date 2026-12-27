import { ArrowLeft, ExternalLink } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { websitesApi } from '../websites.api.js'
import AuditPanel from '../../audit/components/AuditPanel.jsx'
import WebsiteActions from '../components/WebsiteActions.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'
const scheduleLabel = (minutes) => minutes === 1440 ? 'Daily' : minutes === 60 ? 'Hourly' :
  minutes % 1440 === 0 ? 'Every ' + minutes / 1440 + ' days' : minutes % 60 === 0 ? 'Every ' + minutes / 60 + ' hours' : 'Every ' + minutes + ' minutes'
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
  return <div className="min-w-0 space-y-5">
    <Link to="/websites" className="inline-flex min-h-9 items-center gap-2 text-sm text-muted hover:text-primary"><ArrowLeft aria-hidden="true" className="size-4" />All websites</Link>
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <div className="min-w-0 space-y-2"><h2 className="break-words text-xl font-semibold tracking-tight">{website.name}</h2>
        <a href={website.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-2 text-sm text-muted hover:text-primary">
          <span className="break-all">{website.url}</span><ExternalLink aria-hidden="true" className="size-3.5 shrink-0" /><span className="sr-only">(opens in a new tab)</span></a>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className={'size-1.5 rounded-full ' + (website.status === 'ACTIVE' ? 'bg-success' : 'bg-warning')} />{website.status === 'ACTIVE' ? 'Monitoring active' : 'Monitoring paused'}</span>
          <span>{scheduleLabel(website.auditIntervalMinutes)}</span>
        </div>
      </div>
      <WebsiteActions website={website} minimum={entitlements.minAuditIntervalMinutes} onArchived={() => navigate('/websites')} />
    </div>
    <AuditPanel key={website.id} websiteId={website.id} website={website} minAuditIntervalMinutes={entitlements.minAuditIntervalMinutes} />
  </div>
}
