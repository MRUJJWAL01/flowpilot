import { reconcileWebsiteEntitlementsSafely } from './websiteEntitlements.service.js'
import { env } from '../../config/env.js'
import { BillingEvent } from '../../models/BillingEvent.js'
import { Subscription } from '../../models/Subscription.js'
import { PLANS } from '../../constants/plans.js'
import { effectivePlan } from './entitlement.service.js'

const date = (value) => value ? new Date(value).toISOString() : null
export function serializeSubscription(subscription, now = new Date()) {
  const plan = effectivePlan(subscription, now)
  const expired = subscription?.plan !== 'FREE' && subscription?.status === 'ACTIVE' && plan === 'FREE'
  return { plan, status: expired ? 'CANCELLED' : subscription?.status || 'ACTIVE',
    billingProvider: subscription?.billingProvider || env.billing.provider, currentPeriodStart: date(subscription?.currentPeriodStart),
    currentPeriodEnd: date(subscription?.currentPeriodEnd), cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd || false,
    cancelledAt: date(subscription?.cancelledAt),
    ...(subscription?.billingProvider === 'razorpay' || subscription?.pendingPlan ? {
      providerStatus: subscription?.providerStatus || null, nextBillingAt: date(subscription?.nextBillingAt),
      pendingPlan: subscription?.pendingPlan || null, pendingChangeAt: date(subscription?.pendingChangeAt),
      lastSyncedAt: date(subscription?.lastSyncedAt), lastPaymentStatus: subscription?.lastPaymentStatus || null,
    } : {}) }
}
export function subscriptionData(subscription, now = new Date()) {
  const result = serializeSubscription(subscription, now)
  return { subscription: result, entitlements: PLANS[result.plan] }
}
export async function getCurrentSubscription(userId) {
  await reconcileWebsiteEntitlementsSafely(userId)
  const result = subscriptionData(await Subscription.findOne({ userId }).lean())
  if (env.billing.provider === 'razorpay') {
    const pending = await BillingEvent.findOne({ userId, provider: 'razorpay', eventType: 'CHECKOUT_CREATED',
      processingStatus: { $in: ['PENDING', 'PROCESSING', 'UNCERTAIN', 'READY'] } }).select('_id plan processingStatus').lean()
    result.pendingCheckout = pending ? { id: String(pending._id), plan: pending.plan, status: pending.processingStatus } : null
  }
  return result
}
export function receiptFields(subscription, now) {
  const result = serializeSubscription(subscription, now)
  return { resultPlan: result.plan, resultStatus: result.status, resultRevision: subscription.revision,
    resultCurrentPeriodStart: result.currentPeriodStart, resultCurrentPeriodEnd: result.currentPeriodEnd,
    resultCancelledAt: result.cancelledAt }
}
export function receiptData(event) {
  return { subscription: { plan: event.resultPlan, status: event.resultStatus, billingProvider: event.resultBillingProvider || 'mock',
    currentPeriodStart: date(event.resultCurrentPeriodStart), currentPeriodEnd: date(event.resultCurrentPeriodEnd),
    cancelAtPeriodEnd: event.resultCancelAtPeriodEnd || false, cancelledAt: date(event.resultCancelledAt),
    ...(event.resultBillingProvider === 'razorpay' ? { providerStatus: event.resultProviderStatus || null,
      pendingPlan: event.resultPendingPlan || null, pendingChangeAt: date(event.resultPendingChangeAt) } : {}) }, entitlements: PLANS[event.resultPlan] }
}
