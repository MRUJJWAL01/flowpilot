import { reconcileWebsiteEntitlements } from '../billing/websiteEntitlements.service.js'
import mongoose from 'mongoose'
import { z } from 'zod'
import { AuditRun } from '../../models/AuditRun.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs, logFailure } from '../../config/logger.js'
import { websiteAuditPolicy } from './schedulePolicy.service.js'

export const auditKeySchema = z.string().min(1).max(128).regex(/^[\x21-\x7e]+$/)
const receipt = (run) => ({ auditId: String(run._id), status: 'QUEUED' })
function replay(run, websiteId, trigger) {
  if (String(run.websiteId) !== String(websiteId) || run.trigger !== trigger) {
    throw new ApiError(409, 'This key was used for a different audit request', 'IDEMPOTENCY_CONFLICT')
  }
  return receipt(run)
}
export async function enqueueWebsiteAudit(Website, userId, websiteId, key, { scheduledAt } = {}) {
  auditKeySchema.parse(key)
  const trigger = scheduledAt ? 'SCHEDULED' : 'MANUAL'
  const runKey = String(userId) + ':' + (scheduledAt ? '' : 'manual:') + key
  const owned = await Website.findOne({ _id: websiteId, userId }).select('_id').lean()
  if (!owned) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
  const previous = await AuditRun.findOne({ userId, runKey }).lean()
  if (previous) return replay(previous, websiteId, trigger)
  try {
    return await mongoose.connection.transaction(async (session) => {
      const policy = await websiteAuditPolicy(Website, userId, websiteId, { session })
      const site = policy.website
      const active = await AuditRun.exists({ websiteId, status: { $in: ['QUEUED', 'RUNNING'] } }).session(session)
      if (active) throw new ApiError(409, 'An audit is already queued or running for this website', 'AUDIT_ALREADY_ACTIVE')
      if (!policy.eligible) throw new ApiError(429, 'Next audit available at ' + policy.eligibleAt.toISOString(), 'AUDIT_FREQUENCY_LIMIT')
      if (scheduledAt && new Date(site.nextAuditAt).getTime() !== new Date(scheduledAt).getTime()) {
        throw new ApiError(409, 'The website schedule changed', 'AUDIT_SCHEDULE_CHANGED')
      }
      const [run] = await AuditRun.create([{ userId, websiteId, runKey, trigger }], { session })
      const result = await Website.updateOne({ _id: websiteId, userId, status: 'ACTIVE', nextAuditAt: site.nextAuditAt ?? null },
        { $set: { nextAuditAt: new Date(Date.now() + policy.intervalMs) } }, { session })
      if (result.matchedCount !== 1) throw new ApiError(409, 'The website schedule changed', 'AUDIT_SCHEDULE_CHANGED')
      return receipt(run)
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 5000 })
      .then((result) => { logs.info({ auditId: result.auditId, trigger }, 'Audit queued with schedule advancement'); return result })
  } catch (error) {
    // A concurrent matching request can win either the unique key or active-run guard.
    if (error instanceof ApiError || error.code === 11000) {
      const existing = await AuditRun.findOne({ userId, runKey }).lean()
      if (existing) return replay(existing, websiteId, trigger)
      if (error.code === 11000) throw new ApiError(409, 'An audit is already queued or running for this website', 'AUDIT_ALREADY_ACTIVE')
    }
    if (!(error instanceof ApiError)) logFailure('Audit scheduling transaction failed', error)
    throw error
  }
}
export async function reconcileWebsiteSchedule(Website, userId, websiteId, now = new Date()) {
  const policy = await websiteAuditPolicy(Website, userId, websiteId, { now })
  const nextAuditAt = new Date(Math.max(now.getTime(), policy.eligibleAt.getTime()))
  await Website.updateOne({ _id: websiteId, userId, status: 'ACTIVE', nextAuditAt: policy.website.nextAuditAt ?? null },
    { $set: { nextAuditAt } })
  logs.info({ websiteId: String(websiteId) }, 'Website audit schedule reconciled')
  return nextAuditAt
}
export async function discoverDueAudits(Website, now = new Date()) {
  const sites = await Website.find({ status: 'ACTIVE', nextAuditAt: { $lte: now } })
    .select('_id userId nextAuditAt').sort({ nextAuditAt: 1, _id: 1 }).limit(100).lean()
  let queued = 0
  const reconciled = new Set()
  for (const site of sites) {
    try {
      if (!reconciled.has(String(site.userId))) {
        await reconcileWebsiteEntitlements(site.userId, { Website, now })
        reconciled.add(String(site.userId))
      }
      await enqueueWebsiteAudit(Website, site.userId, site._id,
        'scheduled:' + String(site._id) + ':' + new Date(site.nextAuditAt).toISOString(), { scheduledAt: site.nextAuditAt })
      queued++
    } catch (error) {
      try {
        if (error.code === 'AUDIT_FREQUENCY_LIMIT') await reconcileWebsiteSchedule(Website, site.userId, site._id, now)
        else if (['ACCOUNT_DISABLED', 'PLAN_WEBSITE_LIMIT', 'AUDIT_ALREADY_ACTIVE'].includes(error.code)) {
          await Website.updateOne({ _id: site._id, userId: site.userId, nextAuditAt: site.nextAuditAt, status: 'ACTIVE' },
            { $set: { nextAuditAt: new Date(now.getTime() + 60000) } })
        } else if (!['AUDIT_SCHEDULE_CHANGED', 'WEBSITE_INACTIVE', 'WEBSITE_NOT_FOUND'].includes(error.code)) {
          logFailure('Due website could not be queued', error)
        }
      } catch (failure) { logFailure('Website schedule reconciliation failed', failure) }
    }
  }
  logs.info({ discovered: sites.length, queued }, 'Due audit discovery completed')
  return { discovered: sites.length, queued }
}
