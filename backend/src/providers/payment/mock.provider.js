import { getPlanPrice } from '../../services/billing/plan.service.js'
import { serializeSubscription } from '../../services/billing/subscription.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'

function nextMonth(now) {
  const value = new Date(now)
  const day = value.getUTCDate()
  value.setUTCDate(1)
  value.setUTCMonth(value.getUTCMonth() + 1)
  const lastDay = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate()
  value.setUTCDate(Math.min(day, lastDay))
  return value
}
export const mockProvider = Object.freeze({
  createCheckoutSession({ plan, now }) {
    return { plan, amountPaisa: getPlanPrice(plan), currency: 'INR',
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000) }
  },
  cancelSubscription({ now }) {
    return { plan: 'FREE', status: 'CANCELLED', billingProvider: 'mock',
      currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, cancelledAt: now }
  },
  getSubscription(subscription, now) { return serializeSubscription(subscription, now) },
  verifyWebhook() {
    logs.error('External mock billing event rejected')
    throw new ApiError(401, 'External mock events are not accepted', 'INVALID_BILLING_EVENT')
  },
  normalizeWebhookEvent({ eventType, plan, outcome, now }) {
    if (eventType === 'SUBSCRIPTION_CANCELLED') return this.cancelSubscription({ now })
    if (eventType === 'CHECKOUT_COMPLETED' && ['SUCCEEDED', 'FAILED', 'CANCELLED'].includes(outcome)) {
      if (outcome !== 'SUCCEEDED') return null
      if (!['PRO', 'BUSINESS'].includes(plan)) throw new ApiError(400, 'Invalid subscription plan', 'INVALID_PLAN')
      return { plan, status: 'ACTIVE', billingProvider: 'mock', currentPeriodStart: now,
        currentPeriodEnd: nextMonth(now), cancelAtPeriodEnd: false, cancelledAt: null }
    }
    throw new ApiError(400, 'Invalid billing event', 'INVALID_BILLING_EVENT')
  },
})
