import { openRazorpay } from '../razorpayCheckout.js'
import BillingHistory from '../components/BillingHistory.jsx'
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
  const [checkoutBusy, setCheckoutBusy] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [notice, setNotice] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [failedCommand, setFailedCommand] = useState(null)
  const guard = useRef(false)
  const request = useRef(null)
  const mutation = useMutation({ retry: false, mutationFn: ({ type, input, key }) => type === 'checkout'
    ? billingApi.checkout(input, key) : type === 'complete' ? billingApi.complete(input, key) : type === 'verify' ? billingApi.verify(input, key) : type === 'refresh' ? billingApi.reconcile(key) :
      type === 'resume' ? billingApi.pending(input.id) : billingApi.cancel(key) })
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
      if (type === 'checkout' || type === 'resume') {
        if (result.mode === 'razorpay') {
          if (result.requiresAuthorization === false) setNotice({ variant: 'success', message: 'Your plan change is scheduled for the next billing cycle.' })
          else {
            setCheckoutBusy(true)
            const response = await openRazorpay(result, user)
            if (response.outcome === 'VERIFY') {
              const verifyInput = response.input
              const verifyKey = crypto.randomUUID()
              request.current = { signature: JSON.stringify({ type: 'verify', input: verifyInput }), key: verifyKey }
              setFailedCommand({ type: 'verify', input: verifyInput })
              const verified = await billingApi.verify(verifyInput, verifyKey)
              request.current = null
              setFailedCommand(null)
              setNotice(verified.subscription.plan === result.plan && !verified.subscription.pendingPlan ?
                { variant: 'success', message: 'Your subscription payment is confirmed.' } :
                { variant: 'info', message: 'Authorization received. Paid access is awaiting billing confirmation.' })
            } else setNotice({ variant: response.outcome === 'FAILED' ? 'error' : 'info',
              message: response.outcome === 'FAILED' ? 'Payment failed. Continue the pending checkout to retry.' : 'Checkout closed. You can continue it from billing.' })
          }
        } else setCheckout(result)
      } else if (type === 'verify') setNotice({ variant: result.subscription.plan !== 'FREE' && !result.subscription.pendingPlan ? 'success' : 'info',
        message: result.subscription.plan !== 'FREE' && !result.subscription.pendingPlan ? 'Your subscription payment is confirmed.' : 'Authorization received. Paid access is awaiting billing confirmation.' })
      else if (type === 'refresh') setNotice({ variant: 'info', message: 'Billing information refreshed.' })
      else if (type === 'complete') {
        setCheckout(null)
        setNotice(result.outcome === 'SUCCEEDED' ? { variant: 'success', message: 'Your plan is now ' + planName(result.subscription.plan) + '.' }
          : result.outcome === 'FAILED' ? { variant: 'error', message: 'Mock payment failed. Your plan has not changed.' }
            : { variant: 'info', message: 'Checkout cancelled. Your plan has not changed.' })
      } else {
        setCancelOpen(false)
        setNotice({ variant: 'success', message: plans.data.mode === 'razorpay' ? 'Renewal cancelled. Previously paid access remains until its expiry.' : 'Your subscription is cancelled. You are on Free.' })
      }
      logs.info('Billing action completed')
    } catch (error) {
      if (!isCancelled(error)) {
        setActionError(error.message)
        const uncertain = error.isNetworkError || error.status >= 500 || ['BILLING_BUSY', 'BILLING_LEASE_LOST'].includes(error.code)
        setFailedCommand(uncertain ? (request.current?.signature?.includes('"verify"') ? JSON.parse(request.current.signature) : { type, input }) : null)
        if (!uncertain) request.current = null
        if (['STALE_CHECKOUT', 'CHECKOUT_EXPIRED', 'CHECKOUT_ALREADY_COMPLETED'].includes(error.code)) setCheckout(null)
        logs.error('Billing action failed', error)
      }
    } finally {
      setCheckoutBusy(false)
      guard.current = false
      void queryClient.invalidateQueries({ queryKey: billingKeys.subscription(user.id) })
      void queryClient.invalidateQueries({ queryKey: ['billing', 'history', user.id] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard', user.id] })
      void queryClient.invalidateQueries({ queryKey: ['websites'] })
    }
  }
  if (plans.isPending || subscription.isPending) return <LoadingScreen label="Loading billing" />
  if (plans.isError || subscription.isError) return <ErrorState title="Unable to load billing"
    message={(plans.error || subscription.error).message} retrying={plans.isFetching || subscription.isFetching}
    onRetry={() => { void plans.refetch(); void subscription.refetch() }} />
  const current = subscription.data.subscription
  const pending = mutation.isPending || checkoutBusy
  const currentIndex = plans.data.plans.findIndex((plan) => plan.code === current.plan)
  const retry = () => perform(failedCommand.type, failedCommand.input)
  return <div className="space-y-6">
    {plans.data.mode === 'mock' ? <Alert variant="info">Mock billing. No real payments or automatic renewals.</Alert> :
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">Razorpay test mode</p>
        <Button variant="outline" loading={pending} onClick={() => perform('refresh')}>Refresh billing</Button></div>}
    {checkoutBusy && <p role="status" className="text-sm text-muted">Complete checkout, then wait for payment verification.</p>}
    {subscription.data.pendingCheckout && <Alert variant="info">A checkout is pending.
      <div className="mt-3 flex flex-wrap gap-3"><Button disabled={pending} onClick={() => perform('resume', { id: subscription.data.pendingCheckout.id })}>Continue checkout</Button>
        <Button disabled={pending} variant="outline" onClick={() => setCancelOpen(true)}>Cancel pending checkout</Button></div></Alert>}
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
          {plans.data.mode === 'razorpay' && ['pending', 'halted', 'paused', 'cancelled', 'completed', 'authenticated'].includes(current.providerStatus) &&
            <p className="mt-2 text-sm text-muted">{{ pending: 'Payment retry pending', halted: 'Renewal halted', paused: 'Renewal paused',
              cancelled: 'Renewal cancelled', completed: 'Billing completed', authenticated: 'Payment authorization received' }[current.providerStatus]}</p>}
          {current.plan !== 'FREE' && current.currentPeriodEnd &&
            <p className="mt-3 text-sm text-muted">Access until {formatDate(current.currentPeriodEnd)}</p>}
        </div>
        {current.plan !== 'FREE' && !current.cancelAtPeriodEnd && <Button variant="outline" disabled={pending} onClick={() => { setActionError(null); setCancelOpen(true) }}>Cancel subscription</Button>}
      </div>
    </Card>
    {current.pendingPlan && <p className="text-sm text-muted">Pending plan: {planName(current.pendingPlan)}{current.pendingChangeAt ? ' from ' + formatDate(current.pendingChangeAt) : ''}.</p>}
    {current.nextBillingAt && !current.cancelAtPeriodEnd && <p className="text-sm text-muted">Next billing: {formatDate(current.nextBillingAt)}</p>}
    {plans.data.mode === 'razorpay' && <BillingHistory />}
    <div className="grid items-stretch gap-4 md:grid-cols-3">
      {plans.data.plans.map((plan, index) => <PlanCard key={plan.code} plan={plan} currency={plans.data.currency}
        current={current.plan === plan.code} disabled={pending}
        action={index < currentIndex ? 'Downgrade to' : 'Upgrade to'}
        onSelect={(code) => code === 'FREE' ? (setActionError(null), setCancelOpen(true)) : perform('checkout', { plan: code })} />)}
    </div>
    <Modal open={checkout?.mode === 'mock'} pending={pending} title={checkout ? planName(checkout.plan) + ' checkout' : 'Checkout'}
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
    <ConfirmDialog open={cancelOpen} pending={pending} title="Cancel subscription?" confirmLabel={plans.data.mode === 'razorpay' ? 'Cancel renewal' : 'Switch to Free'}
      onClose={() => { setCancelOpen(false); setActionError(null) }} onConfirm={() => perform('cancel')}>
      {plans.data.mode === 'razorpay' ? 'Renewal will stop after provider confirmation. Already-paid access remains until expiry.' : 'Your account will switch to Free immediately. Your data will be preserved.'}
      {actionError && <span className="mt-3 block text-danger" role="alert">{actionError}</span>}
    </ConfirmDialog>
  </div>
}
