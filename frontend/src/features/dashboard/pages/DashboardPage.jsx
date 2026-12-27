import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { dashboardSummary } from '../dashboard.api.js'
import { formatDateTime as formatDate } from '../../../utils/formatters.js'
import { planName, formatInterval } from '../../billing/billing.formatters.js'
import Card from '../../../components/ui/Card.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'
import { ROUTES, auditReportPath } from '../../../constants/routes.js'

export function DashboardContent({ summary }) {
  const reportLink = (websiteId, auditId) => summary.websites ? <Link className="text-primary underline"
    to={auditReportPath(websiteId, auditId)}>View report</Link> : null
  return <div className="space-y-6">
    <Link to={ROUTES.websites} className="text-sm text-primary underline">View websites</Link>
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[['Total websites', summary.websites?.total], ['Active websites', summary.websites?.active],
        ['Average audit score', summary.averageLatestScore], ['Pending audits', summary.audits.queued + summary.audits.running]]
        .map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-sm text-muted">{label}</dt><dd className="mt-2 text-2xl font-semibold">{value ?? '—'}</dd></div>)}
    </dl>
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <div><p>{planName(summary.subscription.plan)} | Websites: {summary.usage.current ?? 'Unavailable'} / {summary.usage.limit ?? 'Unlimited'}</p>
        <p className="mt-1 text-muted">Audit interval: {formatInterval(summary.entitlements.minAuditIntervalMinutes)}</p></div>
      <Link to={ROUTES.billing} className="text-primary underline">{summary.subscription.plan === 'FREE' ? 'View plans' : 'Manage subscription'}</Link>
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><h2 className="text-base font-semibold">Recent audits</h2>
        {!summary.recent.length ? <p className="mt-4 text-sm text-muted">No audits yet.</p> : <ul className="mt-3 divide-y divide-border">
          {summary.recent.map((audit) => <li key={audit.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
            <div><p>{formatDate(audit.createdAt)}</p><p className="mt-1 text-xs text-muted">{audit.status}</p></div>
            {audit.status === 'COMPLETED' && reportLink(audit.websiteId, audit.id)}
          </li>)}</ul>}
      </Card>
      <Card><h2 className="text-base font-semibold">Upcoming audits</h2>
        {summary.upcoming === null ? <p className="mt-4 text-sm text-muted">Website schedules are unavailable.</p> :
          !summary.upcoming.length ? <p className="mt-4 text-sm text-muted">No audits scheduled.</p> :
          <ul className="mt-3 divide-y divide-border">{summary.upcoming.map((site) => <li key={site.websiteId} className="space-y-1 py-3 text-sm">
            <p className="break-all">{site.url}</p><p className="text-xs text-muted">{formatDate(site.nextAuditAt)}</p>
          </li>)}</ul>}
      </Card>
    </div>
    <section className="space-y-3"><h2 className="text-base font-semibold">Latest scores</h2>
      {!summary.latestScores.length ? <p className="text-sm text-muted">No completed audits yet.</p> :
        <div className="relative overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[480px] text-left text-sm">
          <thead className="bg-canvas text-muted"><tr>{['Website', 'Score', 'Completed', ''].map((label) => <th key={label} scope="col" className="px-4 py-3">{label || <span className="sr-only">Report</span>}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{summary.latestScores.map((audit) => <tr key={audit.auditId}>
            <td className="max-w-xs break-all px-4 py-3">{audit.url || 'Unavailable'}</td><td className="px-4 py-3">{audit.overallScore ?? '—'}</td>
            <td className="px-4 py-3">{formatDate(audit.completedAt)}</td><td className="px-4 py-3">{reportLink(audit.websiteId, audit.auditId)}</td>
          </tr>)}</tbody></table></div>}
      <p className="text-sm text-muted">{summary.highPriorityIssues} high-priority issues in latest audits.</p>
    </section>
    {summary.ai.eligible && <section className="space-y-2 border-t border-border pt-5"><h2 className="text-base font-semibold">AI suggestions</h2>
      <p className="text-sm text-muted">{summary.ai.recommendations} recommendations from latest audits · {summary.ai.highPriority} high priority</p>
      {summary.ai.latest && reportLink(summary.ai.latest.websiteId, summary.ai.latest.auditId)}
    </section>}
  </div>
}
export default function DashboardPage() {
  const { user } = useAuth()
  const query = useQuery({ queryKey: ['dashboard', user.id], queryFn: ({ signal }) => dashboardSummary(signal),
    refetchInterval: (state) => !state.state.error && state.state.data &&
      state.state.data.audits.queued + state.state.data.audits.running > 0 ? 5000 : false })
  if (query.isPending) return <LoadingSpinner label="Loading dashboard" />
  if (query.isError) return <ErrorState title="Unable to load dashboard" message={query.error.message}
    onRetry={() => query.refetch()} retrying={query.isFetching} />
  return <DashboardContent summary={query.data} />
}
