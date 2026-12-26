import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { billingApi } from '../billing.api.js'
import { usePlans, useSubscription, billingKeys } from '../useBilling.js'
import { formatPrice, planName } from '../billing.formatters.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { isCancelled } from '../../../api/apiErrors.js'
import { logs } from '../../../utils/logs.js'
import { formatDate } from '../../../utils/formatters.js'
import PlanCard from '../components/PlanCard.jsx'
import Card from '../../../components/ui/Card.jsx'
import Button from '../../../components/ui/Button.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import Modal from '../../../components/ui/Modal.jsx'
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx'
import LoadingScreen from '../../../components/common/LoadingScreen.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'

const statusLabel = { ACTIVE: 'Active', PENDING: 'Pending', PAST_DUE: 'Past due', CANCELLED: 'Cancelled' }
export default function BillingPage() {
  const { user } = useAuth()
  const plans = usePlans()
  const subscription = useSubscription()
  const queryClient = useQueryClient()
  const [checkout, setCheckout] = useState(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [notice, setNotice] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [failedCommand, setFailedCommand] = useState(null)
  const guard = useRef(false)
  const request = useRef(null)
  const mutation = useMutation({ mutationFn: ({ type, input, key }) => type === 'checkout'
    ? billingApi.checkout(input, key) : type === 'complete' ? billingApi.complete(input, key) : billingApi.cancel(key) })
  async function perform(type, input = {}) {
    if (guard.current) return
    guard.current = true
    const signature = JSON.stringify({ type, input })
    if (request.current?.signature !== signature) request.current = { signature, key: crypto.randomUUID() }
    setActionError(null)
    setNotice(null)
    try {
      const result = await mutation.mutateAsync({ type, input, key: request.current.key })
      request.current = null
      setFailedCommand(null)
      if (type === 'checkout') setCheckout(result)
      else if (type === 'complete') {
        setCheckout(null)
        setNotice(result.outcome === 'SUCCEEDED' ? { variant: 'success', message: 'Your plan is now ' + planName(result.subscription.plan) + '.' }
          : result.outcome === 'FAILED' ? { variant: 'error', message: 'Mock payment failed. Your plan has not changed.' }
            : { variant: 'info', message: 'Checkout cancelled. Your plan has not changed.' })
      } else {
        setCancelOpen(false)
        setNotice({ variant: 'success', message: 'Your subscription is cancelled. You are on Free.' })
      }
      logs.info('Billing action completed')
    } catch (error) {
      if (!isCancelled(error)) {
        setActionError(error.message)
        const uncertain = error.isNetworkError || error.status >= 500
        setFailedCommand(uncertain ? { type, input } : null)
        if (!uncertain) request.current = null
        if (['STALE_CHECKOUT', 'CHECKOUT_EXPIRED', 'CHECKOUT_ALREADY_COMPLETED'].includes(error.code)) setCheckout(null)
        logs.error('Billing action failed', error)
      }
    } finally {
      guard.current = false
      void queryClient.invalidateQueries({ queryKey: billingKeys.subscription(user.id) })
    }
  }
  if (plans.isPending || subscription.isPending) return <LoadingScreen label="Loading billing" />
  if (plans.isError || subscription.isError) return <ErrorState title="Unable to load billing"
    message={(plans.error || subscription.error).message} retrying={plans.isFetching || subscription.isFetching}
    onRetry={() => { void plans.refetch(); void subscription.refetch() }} />
  const current = subscription.data.subscription
  const pending = mutation.isPending
  const currentIndex = plans.data.plans.findIndex((plan) => plan.code === current.plan)
  const retry = () => perform(failedCommand.type, failedCommand.input)
  return <div className="space-y-6">
    <Alert variant="info">Mock billing. No real payments or automatic renewals.</Alert>
    {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}
    {actionError && !checkout && !cancelOpen && <Alert>{actionError}
      {failedCommand && <Button variant="outline" className="ml-3" loading={pending} onClick={retry}>Retry</Button>}
    </Alert>}
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-muted">Current plan</h2>
          <p className="mt-1 text-xl font-semibold">{planName(current.plan)}</p>
          <p className="mt-1 text-sm text-muted">{statusLabel[current.status]}</p>
          {current.plan !== 'FREE' && current.currentPeriodEnd &&
            <p className="mt-3 text-sm text-muted">Access until {formatDate(current.currentPeriodEnd)}</p>}
        </div>
        {current.plan !== 'FREE' && <Button variant="outline" disabled={pending} onClick={() => { setActionError(null); setCancelOpen(true) }}>Cancel subscription</Button>}
      </div>
    </Card>
    <div className="grid items-stretch gap-4 md:grid-cols-3">
      {plans.data.plans.map((plan, index) => <PlanCard key={plan.code} plan={plan} currency={plans.data.currency}
        current={current.plan === plan.code} disabled={pending}
        action={index < currentIndex ? 'Downgrade to' : 'Upgrade to'}
        onSelect={(code) => code === 'FREE' ? (setActionError(null), setCancelOpen(true)) : perform('checkout', { plan: code })} />)}
    </div>
    <Modal open={Boolean(checkout)} pending={pending} title={checkout ? planName(checkout.plan) + ' checkout' : 'Checkout'}
      onClose={() => { setCheckout(null); setActionError(null) }}>
      {checkout && <>
        <p className="text-sm text-muted">Mock checkout. No payment will be taken.</p>
        <p className="mt-4 text-xl font-semibold">{formatPrice(checkout.amountPaisa, checkout.currency)}<span className="text-sm font-normal text-muted"> / month</span></p>
        {actionError && <Alert className="mt-4">{actionError}</Alert>}
        <div className="mt-6 flex flex-col gap-3">
          {failedCommand?.type === 'complete' ? <Button loading={pending} onClick={retry}>Retry confirmation</Button>
            : <><Button loading={pending} onClick={() => perform('complete', { checkoutId: checkout.id, outcome: 'SUCCEEDED' })}>Complete mock payment</Button>
              <Button variant="outline" disabled={pending} onClick={() => perform('complete', { checkoutId: checkout.id, outcome: 'FAILED' })}>Simulate failure</Button>
              <Button variant="ghost" disabled={pending} onClick={() => perform('complete', { checkoutId: checkout.id, outcome: 'CANCELLED' })}>Cancel checkout</Button></>}
        </div>
      </>}
    </Modal>
    <ConfirmDialog open={cancelOpen} pending={pending} title="Cancel subscription?" confirmLabel="Switch to Free"
      onClose={() => { setCancelOpen(false); setActionError(null) }} onConfirm={() => perform('cancel')}>
      Your account will switch to Free immediately. Your data will be preserved.
      {actionError && <span className="mt-3 block text-danger" role="alert">{actionError}</span>}
    </ConfirmDialog>
  </div>
}
