import { Subscription } from '../../models/Subscription.js'
import { PLANS } from '../../constants/plans.js'
import { effectivePlan } from './entitlement.service.js'

const date = (value) => value ? new Date(value).toISOString() : null
export function serializeSubscription(subscription, now = new Date()) {
  const plan = effectivePlan(subscription, now)
  const expired = subscription?.plan !== 'FREE' && subscription?.status === 'ACTIVE' && plan === 'FREE'
  return { plan, status: expired ? 'CANCELLED' : subscription?.status || 'ACTIVE',
    billingProvider: 'mock', currentPeriodStart: date(subscription?.currentPeriodStart),
    currentPeriodEnd: date(subscription?.currentPeriodEnd), cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd || false,
    cancelledAt: date(subscription?.cancelledAt) }
}
export function subscriptionData(subscription, now = new Date()) {
  const result = serializeSubscription(subscription, now)
  return { subscription: result, entitlements: PLANS[result.plan] }
}
export async function getCurrentSubscription(userId) {
  return subscriptionData(await Subscription.findOne({ userId }).lean())
}
export function receiptFields(subscription, now) {
  const result = serializeSubscription(subscription, now)
  return { resultPlan: result.plan, resultStatus: result.status, resultRevision: subscription.revision,
    resultCurrentPeriodStart: result.currentPeriodStart, resultCurrentPeriodEnd: result.currentPeriodEnd,
    resultCancelledAt: result.cancelledAt }
}
export function receiptData(event) {
  return { subscription: { plan: event.resultPlan, status: event.resultStatus, billingProvider: 'mock',
    currentPeriodStart: date(event.resultCurrentPeriodStart), currentPeriodEnd: date(event.resultCurrentPeriodEnd),
    cancelAtPeriodEnd: false, cancelledAt: date(event.resultCancelledAt) }, entitlements: PLANS[event.resultPlan] }
}
