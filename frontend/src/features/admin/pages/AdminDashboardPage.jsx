import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { adminApi } from '../admin.api.js'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'
import { ROUTES } from '../../../constants/routes.js'

export default function AdminDashboardPage() {
  const { user } = useAuth()
  const query = useQuery({ queryKey: ['admin', user.id, 'dashboard'], queryFn: ({ signal }) => adminApi.dashboard(signal) })
  if (query.isPending) return <LoadingSpinner label="Loading administration" />
  if (query.isError) return <ErrorState title="Unable to load administration" message={query.error.message}
    onRetry={() => query.refetch()} retrying={query.isFetching} />
  const summary = query.data
  const values = [['Total users', summary.users.total], ['Active users', summary.users.active], ['Disabled users', summary.users.disabled],
    ['Websites', summary.websites], ['Completed audits', summary.audits.completed], ['Failed audits', summary.audits.failed],
    ['Queued audits', summary.audits.queued], ['Running audits', summary.audits.running]]
  return <div className="space-y-6">
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{values.map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-surface p-4">
      <dt className="text-sm text-muted">{label}</dt><dd className="mt-2 text-2xl font-semibold">{value ?? '—'}</dd>
    </div>)}</dl>
    <section className="space-y-3"><h2 className="text-base font-semibold">Subscriptions</h2>
      <dl className="flex flex-wrap gap-6">{Object.entries(summary.plans).map(([plan, count]) => <div key={plan}><dt className="text-xs text-muted">{plan}</dt><dd className="mt-1 font-semibold">{count}</dd></div>)}</dl>
    </section>
    <section className="space-y-2"><h2 className="text-base font-semibold">Background jobs</h2>
      <p className="text-sm text-muted">AI queued: {summary.jobs.aiPending} · AI processing: {summary.jobs.aiProcessing}</p>
      <p className="text-sm text-muted">Scheduling {summary.jobs.schedulerEnabled ? 'enabled' : 'disabled'} · Website integration {summary.jobs.websiteIntegrationLoaded ? 'loaded' : 'unavailable'}</p>
    </section>
    <Link to={ROUTES.adminUsers} className="inline-flex min-h-11 items-center text-sm text-primary underline">Manage users</Link>
  </div>
}
