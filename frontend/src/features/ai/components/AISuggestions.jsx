import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { useSubscription } from '../../billing/useBilling.js'
import { aiApi } from '../ai.api.js'
import { logs } from '../../../utils/logs.js'
import Button from '../../../components/ui/Button.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import { ROUTES } from '../../../constants/routes.js'

export function AIResult({ analysis }) {
  if (analysis.status === 'COMPLETED') return <div className="space-y-4">
    <p className="text-sm">{analysis.summary}</p>
    {!analysis.recommendations.length && <p className="text-sm text-muted">No recommendations for this audit.</p>}
    <ul className="divide-y divide-border">{analysis.recommendations.map((item) => <li key={item.findingCode} className="space-y-2 py-4">
      <h4 className="text-sm font-semibold">{item.title}</h4>
      <p className="text-xs text-muted">{item.category.replaceAll('_', ' ')} · {item.priority} · {item.difficulty}</p>
      <p className="break-all text-xs text-muted">{item.affectedPage}</p>
      <p className="text-sm">{item.problem}</p><p className="text-sm text-muted">{item.evidence}</p>
      <p className="text-sm">{item.recommendedAction}</p><p className="text-sm text-muted">{item.expectedBenefit}</p>
    </li>)}</ul>
  </div>
  if (analysis.status === 'FAILED') return <Alert>{analysis.errorMessage || 'AI suggestions could not be generated.'}</Alert>
  if (analysis.status === 'NOT_ELIGIBLE') return <p className="text-sm text-muted">AI suggestions require Pro or Business.</p>
  return <p role="status" className="text-sm text-muted">{analysis.status === 'PROCESSING' ? 'Analyzing audit…' : 'AI analysis queued.'}</p>
}
export default function AISuggestions({ websiteId, auditId }) {
  const { user } = useAuth()
  const subscription = useSubscription()
  const enabled = subscription.data?.entitlements.aiEnabled === true
  const client = useQueryClient()
  const key = ['ai', user.id, websiteId, auditId]
  const requestKey = useRef(null)
  const pending = useRef(false)
  const completed = useRef(null)
  const query = useQuery({ queryKey: key, enabled,
    queryFn: ({ signal }) => aiApi.read(websiteId, auditId, signal),
    refetchInterval: (state) => !state.state.error && ['PENDING', 'PROCESSING'].includes(state.state.data?.status) ? 3000 : false,
    retry: false,
  })
  useEffect(() => {
    if (query.data?.status === 'COMPLETED' && completed.current !== query.data.generatedAt) {
      completed.current = query.data.generatedAt
      void client.invalidateQueries({ queryKey: ['dashboard', user.id] })
    }
  }, [query.data, client, user.id])
  const mutation = useMutation({ retry: false, mutationFn: () => {
    requestKey.current ??= crypto.randomUUID()
    return aiApi.retry(websiteId, auditId, requestKey.current)
  }, onSuccess: async () => {
    requestKey.current = null
    logs.info('AI retry queued')
    await client.invalidateQueries({ queryKey: key })
    await client.invalidateQueries({ queryKey: ['dashboard', user.id] })
  }, onError: (error) => logs.error('AI retry failed', error) })
  async function retry() {
    if (pending.current) return
    pending.current = true
    try { await mutation.mutateAsync() } catch { /* Keep the error and retry key for another attempt. */ }
    finally { pending.current = false }
  }
  return <section aria-label="AI suggestions" className="space-y-4 border-t border-border pt-5">
    <h3 className="text-base font-semibold">AI suggestions</h3>
    {subscription.isPending ? <LoadingSpinner label="Loading suggestions" /> : subscription.isError ? <Alert>{subscription.error.message}</Alert> :
      !enabled ? <p className="text-sm text-muted">Available with Pro or Business. <Link className="text-primary underline" to={ROUTES.billing}>View plans</Link></p> :
      query.isPending ? <LoadingSpinner label="Loading suggestions" /> : query.isError ? <Alert>{query.error.message}</Alert> : <>
        <AIResult analysis={query.data} />
        {query.data.canRetry && <Button variant="outline" loading={mutation.isPending} onClick={() => { void retry() }}>Retry analysis</Button>}
      </>}
    {mutation.isError && <Alert>{mutation.error.message}</Alert>}
  </section>
}
