import { z } from 'zod'
import { apiClient, ApiClientError } from '../../api/apiClient.js'
import { logs } from '../../utils/logs.js'

const planCode = z.enum(['FREE', 'PRO', 'BUSINESS'])
const entitlements = z.object({ maxWebsites: z.number().int().positive().nullable(),
  minAuditIntervalMinutes: z.number().int().positive(), aiEnabled: z.boolean(), jobPriority: z.enum(['normal', 'high']) })
const subscription = z.object({ plan: planCode, status: z.enum(['ACTIVE', 'PENDING', 'PAST_DUE', 'CANCELLED']),
  billingProvider: z.literal('mock'), currentPeriodStart: z.iso.datetime().nullable(), currentPeriodEnd: z.iso.datetime().nullable(),
  cancelAtPeriodEnd: z.boolean(), cancelledAt: z.iso.datetime().nullable() })
const subscriptionData = z.object({ subscription, entitlements })
const plan = z.object({ code: planCode, name: z.string().min(1), amountPaisa: z.number().int().nonnegative(),
  interval: z.literal('month'), entitlements })
const checkout = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i), plan: z.enum(['PRO', 'BUSINESS']),
  amountPaisa: z.number().int().nonnegative(), currency: z.literal('INR'), mode: z.literal('mock'), expiresAt: z.iso.datetime() })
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
    z.object({ mode: z.literal('mock'), currency: z.literal('INR'), plans: z.array(plan).length(3) })),
  subscription: async (signal) => parse(await apiClient.get('/billing/subscription', { signal }), subscriptionData),
  checkout: async ({ plan }, key) => parse(await apiClient.post('/billing/checkout', { plan }, command(key)), z.object({ checkout })).checkout,
  complete: async ({ checkoutId, outcome }, key) => parse(await apiClient.post('/billing/checkout/' + checkoutId + '/complete',
    { outcome }, command(key)), subscriptionData.extend({ outcome: z.enum(['SUCCEEDED', 'FAILED', 'CANCELLED']) })),
  cancel: async (key) => parse(await apiClient.post('/billing/cancel', {}, command(key)), subscriptionData),
}
