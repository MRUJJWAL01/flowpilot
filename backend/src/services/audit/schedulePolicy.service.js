import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'
import { User } from '../../models/User.js'
import { AuditRun } from '../../models/AuditRun.js'
import { Subscription } from '../../models/Subscription.js'
import { effectivePlan } from '../billing/entitlement.service.js'
import { PLANS } from '../../constants/plans.js'

export const EXECUTION_LEASE_MS = 150000
export function auditIntervalMs(website, entitlements) {
  const configured = website.auditIntervalMinutes
  if (configured !== undefined && (!Number.isSafeInteger(configured) || configured < 1)) {
    logs.error('Invalid persisted website audit interval')
    throw new ApiError(503, 'The website schedule needs attention', 'INVALID_WEBSITE_SCHEDULE')
  }
  return Math.max(configured || 0, entitlements.minAuditIntervalMinutes) * 60000
}
export function nextEligibleAuditAt(website, entitlements, previousRun) {
  const timestamps = [website.lastAuditAt, previousRun?.startedAt, previousRun?.createdAt]
    .filter(Boolean).map((value) => new Date(value).getTime())
  if (timestamps.some((value) => !Number.isFinite(value))) {
    logs.error('Invalid persisted audit history timestamp')
    throw new ApiError(503, 'The website schedule needs attention', 'INVALID_WEBSITE_SCHEDULE')
  }
  return timestamps.length ? new Date(Math.max(...timestamps) + auditIntervalMs(website, entitlements)) : new Date(0)
}
export function retryAt(run, jobs) {
  return run.retryable && run.completedAt
    ? new Date(new Date(run.completedAt).getTime() + jobs.retryDelayMs * 2 ** Math.max(0, run.attemptCount - 1))
    : null
}
export function runnableFilter(now, jobs) {
  return { attemptCount: { $lt: jobs.maxAttempts }, $or: [
    { status: 'QUEUED', retryable: { $ne: true } },
    { status: { $in: ['QUEUED', 'FAILED'] }, retryable: true, completedAt: { $type: 'date' },
      $expr: { $lte: [{ $add: ['$completedAt', { $multiply: [jobs.retryDelayMs,
        { $pow: [2, { $max: [0, { $subtract: ['$attemptCount', 1] }] }] }] }] }, now] } },
    { status: 'RUNNING', leaseExpiresAt: { $lte: now } },
  ] }
}
export async function websiteAuditPolicy(Website, userId, websiteId, { excludeRunId, now = new Date(), session = null } = {}) {
  if (!await User.exists({ _id: userId, status: 'ACTIVE' }).session(session)) throw new ApiError(403, 'This account cannot run audits', 'ACCOUNT_DISABLED')
  const website = await Website.findOne({ _id: websiteId, userId }).session(session).lean()
  if (!website) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
  if (website.status !== 'ACTIVE') throw new ApiError(409, 'Resume the website before running an audit', 'WEBSITE_INACTIVE')
  const plan = effectivePlan(await Subscription.findOne({ userId }).session(session).lean(), now)
  const entitlements = { plan, ...PLANS[plan] }
  if (entitlements.maxWebsites !== null) {
    const allowed = await Website.find({ userId, status: 'ACTIVE' }).select('_id').sort({ createdAt: 1, _id: 1 })
      .limit(entitlements.maxWebsites).session(session).lean()
    if (!allowed.some((site) => String(site._id) === String(websiteId))) {
      throw new ApiError(403, 'This website exceeds your current plan limit', 'PLAN_WEBSITE_LIMIT')
    }
  }
  const previous = await AuditRun.findOne({ userId, websiteId, ...(excludeRunId ? { _id: { $ne: excludeRunId } } : {}) })
    .select('startedAt createdAt').sort({ createdAt: -1, _id: -1 }).session(session).lean()
  const eligibleAt = nextEligibleAuditAt(website, entitlements, previous)
  return { website, entitlements, eligibleAt, eligible: eligibleAt <= now, intervalMs: auditIntervalMs(website, entitlements) }
}
