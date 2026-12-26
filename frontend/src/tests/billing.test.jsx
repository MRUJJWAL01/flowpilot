import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthContext } from '../context/authContext.js'
import { authValue, deferred } from './helpers.jsx'
import { billingApi } from '../features/billing/billing.api.js'
import BillingPage from '../features/billing/pages/BillingPage.jsx'
import { ApiClientError } from '../api/apiErrors.js'

vi.mock('../features/billing/billing.api.js', () => ({
  billingApi: { plans: vi.fn(), subscription: vi.fn(), checkout: vi.fn(), complete: vi.fn(), cancel: vi.fn() },
}))
const capabilities = {
  FREE: { maxWebsites: 1, minAuditIntervalMinutes: 1440, aiEnabled: false, jobPriority: 'normal' },
  PRO: { maxWebsites: 10, minAuditIntervalMinutes: 60, aiEnabled: true, jobPriority: 'normal' },
  BUSINESS: { maxWebsites: null, minAuditIntervalMinutes: 15, aiEnabled: true, jobPriority: 'high' },
}
const data = (plan = 'FREE') => ({ subscription: { plan, status: 'ACTIVE', billingProvider: 'mock',
  currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, cancelledAt: null }, entitlements: capabilities[plan] })
const quote = { id: 'b'.repeat(24), plan: 'PRO', amountPaisa: 100000, currency: 'INR', mode: 'mock', expiresAt: '2027-01-01T00:00:00.000Z' }
let current
beforeEach(() => {
  vi.clearAllMocks()
  current = data()
  billingApi.plans.mockResolvedValue({ mode: 'mock', currency: 'INR', plans: [
    { code: 'FREE', name: 'Free', amountPaisa: 0, entitlements: capabilities.FREE },
    { code: 'PRO', name: 'Pro', amountPaisa: 100000, entitlements: capabilities.PRO },
    { code: 'BUSINESS', name: 'Business', amountPaisa: 250000, entitlements: capabilities.BUSINESS },
  ] })
  billingApi.subscription.mockImplementation(async () => current)
  billingApi.checkout.mockResolvedValue(quote)
  billingApi.complete.mockImplementation(async ({ outcome }) => {
    if (outcome === 'SUCCEEDED') current = data('PRO')
    return { outcome, ...current }
  })
  billingApi.cancel.mockImplementation(async () => { current = data(); return current })
})
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<AuthContext.Provider value={authValue({ status: 'AUTHENTICATED' })}>
    <QueryClientProvider client={client}><BillingPage /></QueryClientProvider>
  </AuthContext.Provider>)
}
async function openCheckout() {
  await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to Pro' }))
  return screen.findByRole('dialog', { name: 'Pro checkout' })
}

describe('core billing interactions', () => {
  it('loads real plan data with explicit mock mode and integer-paisa display conversion', async () => {
    mount()
    expect(screen.getByRole('status')).toHaveTextContent('Loading billing')
    expect(await screen.findByRole('heading', { name: 'Business' })).toBeInTheDocument()
    expect(screen.getByText('Mock billing. No real payments or automatic renewals.')).toBeInTheDocument()
    expect(screen.getByText('Unlimited websites')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Free is your current plan' })).toBeDisabled()
    expect(screen.getByText('₹1,000.00')).toBeInTheDocument()
  })

  it('prevents duplicate checkout/confirmation and refreshes subscription after success', async () => {
    const creating = deferred()
    billingApi.checkout.mockReturnValueOnce(creating.promise)
    mount()
    const button = await screen.findByRole('button', { name: 'Upgrade to Pro' })
    await userEvent.dblClick(button)
    expect(billingApi.checkout).toHaveBeenCalledOnce()
    expect(button).toBeDisabled()
    creating.resolve(quote)
    const dialog = await screen.findByRole('dialog')
    const paying = deferred()
    billingApi.complete.mockReturnValueOnce(paying.promise)
    const complete = within(dialog).getByRole('button', { name: 'Complete mock payment' })
    await userEvent.dblClick(complete)
    expect(billingApi.complete).toHaveBeenCalledOnce()
    expect(complete).toBeDisabled()
    current = data('PRO')
    paying.resolve({ outcome: 'SUCCEEDED', ...current })
    expect(await screen.findByText('Your plan is now Pro.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pro is your current plan' })).toBeDisabled())
    expect(billingApi.checkout.mock.calls[0][1]).toMatch(/^[a-f0-9-]{36}$/)
  })

  it.each(['FAILED', 'CANCELLED'])('shows %s feedback while preserving the existing plan', async (outcome) => {
    mount()
    const dialog = await openCheckout()
    await userEvent.click(within(dialog).getByRole('button', { name: outcome === 'FAILED' ? 'Simulate failure' : 'Cancel checkout' }))
    expect(await screen.findByText(outcome === 'FAILED' ? 'Mock payment failed. Your plan has not changed.' : 'Checkout cancelled. Your plan has not changed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Free is your current plan' })).toBeDisabled()
  })

  it('confirms immediate cancellation before calling the API', async () => {
    current = data('PRO')
    mount()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel subscription' }))
    expect(billingApi.cancel).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Cancel subscription?' })
    expect(within(dialog).getByText(/switch to Free immediately/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Switch to Free' }))
    expect(await screen.findByText('Your subscription is cancelled. You are on Free.')).toBeInTheDocument()
    expect(billingApi.cancel).toHaveBeenCalledOnce()
  })

  it('reuses the command key on an explicit retry after an ambiguous completion failure', async () => {
    billingApi.complete.mockRejectedValueOnce(new ApiClientError('Connection lost. Retry this action.', { isNetworkError: true }))
    mount()
    const dialog = await openCheckout()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Complete mock payment' }))
    expect(await screen.findByRole('button', { name: 'Retry confirmation' })).toBeInTheDocument()
    expect(billingApi.complete).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Simulate failure' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry confirmation' }))
    expect(await screen.findByText('Your plan is now Pro.')).toBeInTheDocument()
    expect(billingApi.complete.mock.calls[1][1]).toBe(billingApi.complete.mock.calls[0][1])
  })

  it('offers recovery instead of rendering invented subscription data on load failure', async () => {
    billingApi.subscription.mockRejectedValueOnce(new Error('Unable to load your subscription.'))
    mount()
    expect(await screen.findByRole('heading', { name: 'Unable to load billing' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Free is your current plan' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry connection' }))
    expect(await screen.findByRole('heading', { name: 'Business' })).toBeInTheDocument()
  })
})
