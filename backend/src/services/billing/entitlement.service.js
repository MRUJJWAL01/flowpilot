import { Subscription } from '../../models/Subscription.js'
import { PLANS } from '../../constants/plans.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'

export function effectivePlan(subscription, now = new Date()) {
  if (!subscription || !PLANS[subscription.plan]) return 'FREE'
  if (subscription.plan === 'FREE') return 'FREE'
  return subscription.status === 'ACTIVE' && subscription.currentPeriodEnd &&
    new Date(subscription.currentPeriodEnd).getTime() > now.getTime() ? subscription.plan : 'FREE'
}
export async function getUserEntitlements(userId) {
  const subscription = await Subscription.findOne({ userId }).lean()
  const plan = effectivePlan(subscription)
  return { plan, ...PLANS[plan] }
}
export async function canAddWebsite(userId, currentCount) {
  if (!Number.isSafeInteger(currentCount) || currentCount < 0) {
    logs.error('Invalid server-owned website count')
    throw new ApiError(500, 'Unable to check website capacity', 'INVALID_WEBSITE_COUNT')
  }
  const { maxWebsites } = await getUserEntitlements(userId)
  return maxWebsites === null || currentCount < maxWebsites
}
export async function validateAuditInterval(userId, intervalMinutes) {
  if (!Number.isSafeInteger(intervalMinutes) || intervalMinutes < 1) {
    throw new ApiError(400, 'Enter a positive audit interval in minutes', 'INVALID_AUDIT_INTERVAL',
      [{ field: 'intervalMinutes', code: 'invalid_interval', message: 'Enter a positive whole number of minutes' }])
  }
  const { plan, minAuditIntervalMinutes } = await getUserEntitlements(userId)
  if (intervalMinutes < minAuditIntervalMinutes) {
    logs.info({ plan }, 'Audit interval rejected by plan policy')
    throw new ApiError(403, 'Choose an interval supported by your plan', 'PLAN_AUDIT_INTERVAL_LIMIT',
      [{ field: 'intervalMinutes', code: 'plan_limit', message: 'Use at least ' + minAuditIntervalMinutes + ' minutes' }])
  }
  return true
}
export async function canUseAI(userId) { return (await getUserEntitlements(userId)).aiEnabled }
export async function getQueuePriority(userId) { return (await getUserEntitlements(userId)).jobPriority }
