import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { billingApi } from '../billing.api.js'
import { formatDate } from '../../../utils/formatters.js'
import { formatPrice, planName } from '../billing.formatters.js'
import Button from '../../../components/ui/Button.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
export default function BillingHistory() {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['billing', 'history', user.id, page], queryFn: ({ signal }) => billingApi.history(page, signal) })
  return <section className="space-y-3"><h2 className="text-base font-semibold">Billing history</h2>
    {query.isPending ? <LoadingSpinner label="Loading billing history" /> : query.isError ? <Alert>{query.error.message}</Alert> :
      !query.data.events.length ? <p className="text-sm text-muted">No billing activity yet.</p> : <>
        <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[560px] text-left text-sm">
          <thead><tr>{['Date', 'Plan', 'Activity', 'Amount', 'Status'].map((label) => <th key={label} scope="col" className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{query.data.events.map((event) => <tr key={event.id}>
            <td className="px-4 py-3">{formatDate(event.receivedAt)}</td><td className="px-4 py-3">{planName(event.plan)}</td>
            <td className="px-4 py-3">{event.eventType === 'PAYMENT_CONFIRMED' ? 'Payment' : event.eventType === 'SUBSCRIPTION_CANCELLED' ? 'Cancellation' : 'Checkout'}</td>
            <td className="px-4 py-3">{formatPrice(event.amountPaisa, event.currency)}</td><td className="px-4 py-3">{event.status.toLowerCase()}</td>
          </tr>)}</tbody></table></div>
        {query.data.meta.totalPages > 1 && <div className="flex justify-between gap-3">
          <Button variant="outline" disabled={page === 1 || query.isFetching} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <Button variant="outline" disabled={page >= query.data.meta.totalPages || query.isFetching} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>}
      </>}
  </section>
}
