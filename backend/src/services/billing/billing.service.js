import { env } from '../../config/env.js'
import { createRazorpayCheckout, cancelRazorpaySubscription } from './razorpayBilling.service.js'
import { Subscription } from '../../models/Subscription.js'
import { BillingEvent } from '../../models/BillingEvent.js'
import { BILLING_EVENTS } from '../../constants/billing.js'
import { mockProvider } from '../../providers/payment/mock.provider.js'
import { executeBillingCommand } from './billingCommand.service.js'
import { receiptData, receiptFields } from './subscription.service.js'
import { ApiError } from '../../utils/ApiError.js'

async function ensureSubscription(userId, session) {
  if (await BillingEvent.exists({ userId, provider: 'razorpay', eventType: 'CHECKOUT_CREATED',
    processingStatus: { $in: ['PENDING', 'PROCESSING', 'UNCERTAIN', 'READY'] } }).session(session)) {
    throw new ApiError(409, 'Resolve the pending Razorpay checkout before using mock billing.', 'REMOTE_SUBSCRIPTION_EXISTS')
  }
  const existing = await Subscription.findOne({ userId }).session(session).lean()
  if (['razorpay', 'stripe'].includes(existing?.billingProvider) && existing.providerSubscriptionId && !['cancelled', 'completed', 'expired'].includes(existing.providerStatus)) {
    throw new ApiError(409, 'Review and cancel the existing remote mandate before using mock billing.', 'REMOTE_SUBSCRIPTION_EXISTS')
  }
  if (existing) return existing
  const [created] = await Subscription.create([{ userId }], { session })
  return created.toObject()
}
async function synchronizeSubscription(subscription, event, session) {
  const change = mockProvider.normalizeWebhookEvent(event)
  if (!change) return subscription
  const updated = await Subscription.findOneAndUpdate({ _id: subscription._id, revision: subscription.revision },
    { $set: change, $inc: { revision: 1 } }, { session, returnDocument: 'after', runValidators: true }).lean()
  if (!updated) throw new ApiError(409, 'Your subscription changed. Start a new checkout.', 'STALE_CHECKOUT')
  return updated
}
function checkoutData(event) {
  return { checkout: { id: String(event._id), plan: event.plan, amountPaisa: event.amountPaisa,
    currency: event.currency, mode: event.provider, expiresAt: new Date(event.expiresAt).toISOString() } }
}
function savedReceipt(event) {
  return { resultPlan: event.resultPlan, resultStatus: event.resultStatus, resultRevision: event.resultRevision,
    resultCurrentPeriodStart: event.resultCurrentPeriodStart, resultCurrentPeriodEnd: event.resultCurrentPeriodEnd,
    resultCancelledAt: event.resultCancelledAt }
}
export async function createCheckout(userId, key, { plan }) {
  if (env.billing.provider === 'razorpay') return createRazorpayCheckout(userId, key, { plan })
  const event = await executeBillingCommand(userId, BILLING_EVENTS.CHECKOUT_CREATED, key, { plan }, async (session, now) => {
    const subscription = await ensureSubscription(userId, session)
    if (mockProvider.getSubscription(subscription, now).plan === plan) {
      throw new ApiError(409, 'This is already your current plan', 'PLAN_ALREADY_ACTIVE')
    }
    return { ...mockProvider.createCheckoutSession({ plan, now }), expectedRevision: subscription.revision }
  })
  return checkoutData(event)
}
export async function completeCheckout(userId, key, checkoutId, { outcome }) {
  if (env.billing.provider !== 'mock') throw new ApiError(409, 'Use verified Razorpay checkout confirmation.', 'MOCK_BILLING_DISABLED')
  const event = await executeBillingCommand(userId, BILLING_EVENTS.CHECKOUT_COMPLETED, key,
    { checkoutId, outcome }, async (session, now) => {
      const checkout = await BillingEvent.findOne({ _id: checkoutId, userId, provider: 'mock',
        eventType: BILLING_EVENTS.CHECKOUT_CREATED }).session(session).lean()
      if (!checkout) throw new ApiError(404, 'Checkout not found', 'CHECKOUT_NOT_FOUND')
      const base = { checkoutId: checkout._id, plan: checkout.plan, amountPaisa: checkout.amountPaisa,
        currency: checkout.currency, expectedRevision: checkout.expectedRevision, checkoutOutcome: outcome }
      if (checkout.checkoutOutcome) {
        if (checkout.checkoutOutcome !== outcome) {
          throw new ApiError(409, 'This checkout has already finished with another outcome', 'CHECKOUT_ALREADY_COMPLETED')
        }
        return { ...base, ...savedReceipt(checkout) }
      }
      if (checkout.expiresAt.getTime() <= now.getTime()) {
        throw new ApiError(409, 'This checkout expired. Select the plan again.', 'CHECKOUT_EXPIRED')
      }
      let subscription = await ensureSubscription(userId, session)
      if (outcome === 'SUCCEEDED' && subscription.revision !== checkout.expectedRevision) {
        throw new ApiError(409, 'Your subscription changed. Start a new checkout.', 'STALE_CHECKOUT')
      }
      subscription = await synchronizeSubscription(subscription,
        { eventType: BILLING_EVENTS.CHECKOUT_COMPLETED, plan: checkout.plan, outcome, now }, session)
      const fields = receiptFields(subscription, now)
      // The checkout write serializes competing outcomes in the same transaction as the subscription.
      await BillingEvent.updateOne({ _id: checkout._id, checkoutOutcome: { $exists: false } },
        { $set: { checkoutOutcome: outcome, ...fields, processedAt: now } }, { session, runValidators: true })
      return { ...base, ...fields }
    })
  return { outcome: event.checkoutOutcome, ...receiptData(event) }
}
export async function cancelSubscription(userId, key) {
  if (env.billing.provider === 'razorpay') return cancelRazorpaySubscription(userId, key)
  const event = await executeBillingCommand(userId, BILLING_EVENTS.SUBSCRIPTION_CANCELLED, key, {},
    async (session, now) => {
      let subscription = await ensureSubscription(userId, session)
      if (subscription.plan !== 'FREE') {
        subscription = await synchronizeSubscription(subscription, { eventType: BILLING_EVENTS.SUBSCRIPTION_CANCELLED, now }, session)
      }
      return { plan: 'FREE', amountPaisa: 0, currency: 'INR', expectedRevision: subscription.revision,
        ...receiptFields(subscription, now) }
    })
  return receiptData(event)
}
