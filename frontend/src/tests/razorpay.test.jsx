import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthContext } from '../context/authContext.js'
import { authValue, deferred } from './helpers.jsx'
import BillingPage from '../features/billing/pages/BillingPage.jsx'
import { billingApi } from '../features/billing/billing.api.js'
import { openRazorpay } from '../features/billing/razorpayCheckout.js'
vi.mock('../features/billing/billing.api.js', () => ({ billingApi: { plans: vi.fn(), subscription: vi.fn(), checkout: vi.fn(),
  pending: vi.fn(), verify: vi.fn(), reconcile: vi.fn(), history: vi.fn(), cancel: vi.fn() } }))
vi.mock('../features/billing/razorpayCheckout.js', () => ({ openRazorpay: vi.fn() }))
const capabilities = { FREE: { maxWebsites: 1, minAuditIntervalMinutes: 1440, aiEnabled: false, jobPriority: 'normal' },
  PRO: { maxWebsites: 10, minAuditIntervalMinutes: 60, aiEnabled: true, jobPriority: 'normal' },
  BUSINESS: { maxWebsites: null, minAuditIntervalMinutes: 15, aiEnabled: true, jobPriority: 'high' } }
const data = (plan = 'FREE') => ({ subscription: { plan, status: 'ACTIVE', billingProvider: 'razorpay', cancelAtPeriodEnd: false,
  currentPeriodStart: null, currentPeriodEnd: null, cancelledAt: null }, entitlements: capabilities[plan] })
const quote = { id: 'a'.repeat(24), mode: 'razorpay', plan: 'PRO', amountPaisa: 100000, keyId: 'rzp_test_example',
  subscriptionId: 'sub_example', requiresAuthorization: true }
let current
beforeEach(() => {
  vi.resetAllMocks(); current = data()
  billingApi.plans.mockResolvedValue({ mode: 'razorpay', currency: 'INR', plans: ['FREE', 'PRO', 'BUSINESS'].map((code) => ({
    code, name: code === 'FREE' ? 'Free' : code === 'PRO' ? 'Pro' : 'Business', amountPaisa: code === 'PRO' ? 100000 : code === 'BUSINESS' ? 250000 : 0,
    entitlements: capabilities[code] })) })
  billingApi.subscription.mockImplementation(async () => current)
  billingApi.history.mockResolvedValue({ events: [], meta: { page: 1, totalPages: 0 } })
  billingApi.checkout.mockResolvedValue(quote)
})
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<AuthContext.Provider value={authValue({ status: 'AUTHENTICATED' })}><QueryClientProvider client={client}>
    <BillingPage /></QueryClientProvider></AuthContext.Provider>)
}
describe('Razorpay billing interface', () => {
  it('prevents repeated checkout and waits for backend verification before claiming success', async () => {
    const opening = deferred(), verifying = deferred()
    openRazorpay.mockReturnValue(opening.promise); billingApi.verify.mockReturnValue(verifying.promise)
    mount()
    const subscribe = await screen.findByRole('button', { name: 'Upgrade to Pro' })
    await userEvent.dblClick(subscribe)
    expect(billingApi.checkout).toHaveBeenCalledOnce()
    await waitFor(() => expect(openRazorpay).toHaveBeenCalledOnce())
    expect(subscribe).toBeDisabled()
    opening.resolve({ outcome: 'VERIFY', input: { checkoutId: quote.id, razorpay_payment_id: 'pay_example' } })
    await waitFor(() => expect(billingApi.verify).toHaveBeenCalledOnce())
    expect(screen.queryByText('Your subscription payment is confirmed.')).not.toBeInTheDocument()
    current = data('PRO'); verifying.resolve(current)
    expect(await screen.findByText('Your subscription payment is confirmed.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pro is your current plan' })).toBeDisabled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it.each(['FAILED', 'DISMISSED'])('handles %s checkout without activating paid access', async (outcome) => {
    openRazorpay.mockResolvedValue({ outcome })
    mount(); await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to Pro' }))
    expect(await screen.findByText(outcome === 'FAILED' ? /Payment failed./ : /Checkout closed./)).toBeInTheDocument()
    expect(billingApi.verify).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Free is your current plan' })).toBeDisabled()
  })
  it('shows an actionable script error while keeping the paid plan unchanged', async () => {
    openRazorpay.mockRejectedValue(new Error('Unable to load checkout. Check your connection and retry.'))
    mount(); await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to Pro' }))
    expect(await screen.findByText(/Unable to load checkout/)).toBeInTheDocument()
    expect(billingApi.verify).not.toHaveBeenCalled()
  })
  it('shows pending authorization instead of false payment success', async () => {
    openRazorpay.mockResolvedValue({ outcome: 'VERIFY', input: {} }); billingApi.verify.mockResolvedValue(data())
    mount(); await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to Pro' }))
    expect(await screen.findByText(/Authorization received/)).toBeInTheDocument()
    expect(screen.queryByText('Your subscription payment is confirmed.')).not.toBeInTheDocument()
  })
  it('displays a scheduled change without opening a second checkout', async () => {
    current = data('PRO')
    billingApi.checkout.mockResolvedValue({ ...quote, plan: 'BUSINESS', requiresAuthorization: false })
    mount(); await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to Business' }))
    expect(await screen.findByText('Your plan change is scheduled for the next billing cycle.')).toBeInTheDocument()
    expect(openRazorpay).not.toHaveBeenCalled()
  })
})
