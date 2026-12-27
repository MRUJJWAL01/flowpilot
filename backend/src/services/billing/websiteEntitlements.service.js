import mongoose from 'mongoose'
import { websiteAuditPolicy } from '../audit/schedulePolicy.service.js'
import { logs, logFailure } from '../../config/logger.js'

export async function reconcileWebsiteEntitlements(userId, { Website = mongoose.models.Website, now = new Date() } = {}) {
  if (!Website) return { available: false, paused: 0 }
  const sites = await Website.find({ userId, status: 'ACTIVE' }).sort({ createdAt: 1, _id: 1 }).lean()
  let paused = 0
  for (const site of sites) {
    try {
      const policy = await websiteAuditPolicy(Website, userId, site._id, { now })
      const changes = {}
      if (Website.schema?.path('auditIntervalMinutes') && Number.isSafeInteger(site.auditIntervalMinutes) &&
        site.auditIntervalMinutes < policy.entitlements.minAuditIntervalMinutes) changes.auditIntervalMinutes = policy.entitlements.minAuditIntervalMinutes
      if (policy.eligibleAt > now && (!site.nextAuditAt || policy.eligibleAt > new Date(site.nextAuditAt))) changes.nextAuditAt = policy.eligibleAt
      if (Object.keys(changes).length) await Website.updateOne({ _id: site._id, userId, status: 'ACTIVE' }, { $set: changes })
    } catch (error) {
      if (error.code === 'PLAN_WEBSITE_LIMIT') {
        const changed = await Website.updateOne({ _id: site._id, userId, status: 'ACTIVE' }, { $set: { status: 'PAUSED', nextAuditAt: null } })
        paused += changed.modifiedCount
      } else if (!['ACCOUNT_DISABLED', 'WEBSITE_INACTIVE', 'WEBSITE_NOT_FOUND'].includes(error.code)) throw error
    }
  }
  if (paused) logs.info({ paused }, 'Excess websites paused after entitlement change')
  return { available: true, paused }
}
export async function reconcileWebsiteEntitlementsSafely(userId) {
  try { return await reconcileWebsiteEntitlements(userId) }
  catch (error) { logFailure('Website entitlement reconciliation failed; dispatch continues to enforce current limits', error) }
}
