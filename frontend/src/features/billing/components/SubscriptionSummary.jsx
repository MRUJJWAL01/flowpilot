import { Link } from 'react-router-dom'
import Card from '../../../components/ui/Card.jsx'
import Button from '../../../components/ui/Button.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import { useSubscription } from '../useBilling.js'
import { planName, formatInterval } from '../billing.formatters.js'
import { ROUTES } from '../../../constants/routes.js'

export default function SubscriptionSummary() {
  const query = useSubscription()
  return <Card>
    <h2 className="text-base font-semibold">Plan</h2>
    {query.isPending ? <div className="mt-4"><LoadingSpinner label="Loading subscription" /></div>
      : query.isError ? <div className="mt-4 space-y-3"><Alert>{query.error.message}</Alert>
        <Button variant="outline" loading={query.isFetching} onClick={() => query.refetch()}>Retry</Button></div>
        : <><p className="mt-3 text-xl font-semibold">{planName(query.data.subscription.plan)}</p>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">Websites</dt><dd>{query.data.entitlements.maxWebsites ?? 'Unlimited'}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">Audit interval</dt><dd>{formatInterval(query.data.entitlements.minAuditIntervalMinutes)}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">AI suggestions</dt><dd>{query.data.entitlements.aiEnabled ? 'Enabled' : 'Disabled'}</dd></div>
          </dl>
          <Link to={ROUTES.billing} className="mt-5 inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-canvas">
            {query.data.subscription.plan === 'BUSINESS' ? 'Manage plan' : 'View plans'}
          </Link></>}
  </Card>
}
