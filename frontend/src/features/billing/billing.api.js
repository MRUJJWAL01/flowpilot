import { z } from 'zod'
import { apiClient, ApiClientError } from '../../api/apiClient.js'
import { logs } from '../../utils/logs.js'

const planCode = z.enum(['FREE', 'PRO', 'BUSINESS'])
const entitlements = z.object({ maxWebsites: z.number().int().positive().nullable(),
  minAuditIntervalMinutes: z.number().int().positive(), aiEnabled: z.boolean(), jobPriority: z.enum(['normal', 'high']) })
const subscription = z.object({ plan: planCode, status: z.enum(['ACTIVE', 'PENDING', 'PAST_DUE', 'CANCELLED']),
  billingProvider: z.enum(['mock', 'razorpay', 'stripe']), currentPeriodStart: z.iso.datetime().nullable(), currentPeriodEnd: z.iso.datetime().nullable(),
  cancelAtPeriodEnd: z.boolean(), cancelledAt: z.iso.datetime().nullable(),
  providerStatus: z.string().nullable().optional(), nextBillingAt: z.iso.datetime().nullable().optional(),
  pendingPlan: planCode.nullable().optional(), pendingChangeAt: z.iso.datetime().nullable().optional() })
const subscriptionData = z.object({ subscription, entitlements, pendingCheckout: z.object({
  id: z.string(), plan: planCode, status: z.string() }).nullable().optional() })
const plan = z.object({ code: planCode, name: z.string().min(1), amountPaisa: z.number().int().nonnegative(),
  interval: z.literal('month'), entitlements })
const checkout = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i), plan: z.enum(['PRO', 'BUSINESS']),
  amountPaisa: z.number().int().nonnegative(), currency: z.literal('INR'), mode: z.enum(['mock', 'razorpay']), expiresAt: z.iso.datetime(),
  keyId: z.string().regex(/^rzp_test_/).optional(), subscriptionId: z.string().regex(/^sub_/).optional(),
  requiresAuthorization: z.boolean().optional(), changeAt: z.iso.datetime().nullable().optional() })
function parse(response, schema) {
  const result = schema.safeParse(response.data?.data)
  if (response.data?.success !== true || !result.success) {
    logs.error('Unexpected billing response', { status: response.status })
    throw new ApiClientError('Unable to load billing. Please try again.', { code: 'INVALID_RESPONSE', status: response.status })
  }
  return result.data
}
const command = (key) => ({ authRetrySafe: true, headers: { 'Idempotency-Key': key } })
export const billingApi = {
  plans: async (signal) => parse(await apiClient.get('/billing/plans', { signal }),
    z.object({ mode: z.enum(['mock', 'razorpay']), currency: z.literal('INR'), plans: z.array(plan).length(3) })),
  subscription: async (signal) => parse(await apiClient.get('/billing/subscription', { signal }), subscriptionData),
  checkout: async ({ plan }, key) => parse(await apiClient.post('/billing/checkout', { plan }, command(key)), z.object({ checkout })).checkout,
  complete: async ({ checkoutId, outcome }, key) => parse(await apiClient.post('/billing/checkout/' + checkoutId + '/complete',
    { outcome }, command(key)), subscriptionData.extend({ outcome: z.enum(['SUCCEEDED', 'FAILED', 'CANCELLED']) })),
  pending: async (id) => parse(await apiClient.get('/billing/checkout/' + id), z.object({ checkout })).checkout,
  verify: async (input, key) => parse(await apiClient.post('/billing/verify', input, command(key)), subscriptionData),
  reconcile: async (key) => parse(await apiClient.post('/billing/reconcile', {}, command(key)), subscriptionData),
  history: async (page, signal) => {
    const response = await apiClient.get('/billing/history', { params: { page, limit: 20 }, signal })
    const result = z.object({ success: z.literal(true), data: z.object({ events: z.array(z.object({ id: z.string(),
      provider: z.string(), eventType: z.string(), plan: planCode, amountPaisa: z.number().int().nonnegative(),
      currency: z.literal('INR'), receivedAt: z.iso.datetime(), status: z.string() })) }),
      meta: z.object({ page: z.number().int(), totalPages: z.number().int() }) }).safeParse(response.data)
    if (!result.success) throw new ApiClientError('Unable to load billing history.', { code: 'INVALID_RESPONSE' })
    return { ...result.data.data, meta: result.data.meta }
  },
  cancel: async (key) => parse(await apiClient.post('/billing/cancel', {}, command(key)), subscriptionData),
}
