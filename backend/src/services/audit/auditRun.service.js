import { randomUUID } from 'node:crypto'
import { initialPerformance } from '../performance/performance.service.js'
import mongoose from 'mongoose'
import { z } from 'zod'
import { AuditRun } from '../../models/AuditRun.js'
import { User } from '../../models/User.js'
import { env } from '../../config/env.js'
import { logs, logFailure } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'
import { executeWebsiteAudit } from './engine.service.js'
import { serializeAuditReport } from './report.service.js'
import { AuditError } from './auditErrors.js'
import { EXECUTION_LEASE_MS, runnableFilter, websiteAuditPolicy } from './schedulePolicy.service.js'

const inputSchema = z.strictObject({
  runKey: z.string().min(1).max(128).regex(/^[\x21-\x7e]+$/), trigger: z.enum(['MANUAL', 'SCHEDULED']).default('MANUAL'),
})
async function assertActiveUser(userId) {
  if (!await User.exists({ _id: userId, status: 'ACTIVE' })) throw new ApiError(403, 'This account cannot run audits', 'ACCOUNT_DISABLED')
}
export async function queueAuditRun(userId, website, input) {
  const value = inputSchema.parse(input)
  await assertActiveUser(userId)
  if (String(website?.userId) !== String(userId)) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
  if (website.status !== 'ACTIVE') throw new ApiError(409, 'Activate the website before running an audit', 'WEBSITE_INACTIVE')
  const runKey = String(userId) + ':' + value.runKey
  try {
    const run = await AuditRun.create({ userId, websiteId: website._id, runKey, trigger: value.trigger })
    logs.info({ auditId: String(run._id) }, 'Audit run queued')
    return run.toObject()
  } catch (error) {
    if (error.code !== 11000) { logFailure('Audit queue persistence failed', error); throw error }
    const previous = await AuditRun.findOne({ runKey, userId }).lean()
    if (!previous) throw new ApiError(409, 'An audit is already queued or running for this website', 'AUDIT_ALREADY_ACTIVE')
    if (String(previous.websiteId) !== String(website._id) || previous.trigger !== value.trigger) {
      throw new ApiError(409, 'This run key was used for a different audit', 'IDEMPOTENCY_CONFLICT')
    }
    return previous
  }
}
export async function claimAuditRun(userId, auditId) {
  await assertActiveUser(userId)
  const now = new Date()
  const run = await AuditRun.findOneAndUpdate({ _id: auditId, userId, ...runnableFilter(now, env.jobs) },
  { $set: { status: 'RUNNING', startedAt: now, retryable: false, crawledPages: [], issues: [], executionToken: randomUUID(),
    leaseExpiresAt: new Date(now.getTime() + EXECUTION_LEASE_MS) },
    $unset: { completedAt: '', durationMs: '', errorMessage: '', failureCode: '', overallScore: '', categoryScores: '', report: '' },
    $inc: { attemptCount: 1 } }, { returnDocument: 'after', runValidators: true }).select('+executionToken').lean()
  if (run) logs.info({ auditId: String(run._id), attempt: run.attemptCount }, 'Audit run claimed')
  return run
}
export async function failAuditRun(run, error) {
  const known = error instanceof AuditError
  const retryable = known && error.retryable && run.attemptCount < env.jobs.maxAttempts
  const now = new Date()
  const result = await AuditRun.updateOne({ _id: run._id, userId: run.userId, status: 'RUNNING', executionToken: run.executionToken, leaseExpiresAt: { $gt: now } },
    { $set: { status: retryable ? 'QUEUED' : 'FAILED', completedAt: now, durationMs: Math.max(0, Date.now() - new Date(run.startedAt).getTime()),
      failureCode: known ? error.code : 'UNEXPECTED_AUDIT_ERROR',
      errorMessage: known ? error.message : 'The audit could not be completed', retryable },
    $unset: { executionToken: '', leaseExpiresAt: '', overallScore: '', categoryScores: '', report: '' } }, { runValidators: true })
  logs.error({ auditId: String(run._id), code: known ? error.code : 'UNEXPECTED_AUDIT_ERROR' }, 'Audit execution failed')
  return result.modifiedCount === 1
}
// Website is the application's existing model; request is its SSRF-safe single-hop HTTP adapter.
export async function executeAuditRun(userId, auditId, { Website, request, signal, onCompleted } = {}) {
  if (!Website?.findOne || typeof request !== 'function') throw new TypeError('Existing Website model and safe HTTP adapter are required')
  const existing = await AuditRun.findOne({ _id: auditId, userId }).lean()
  if (!existing) throw new ApiError(404, 'Audit not found', 'AUDIT_NOT_FOUND')
  await assertActiveUser(userId)
  if (existing.status === 'COMPLETED') return serializeAuditReport(existing)
  const policy = await websiteAuditPolicy(Website, userId, existing.websiteId, { excludeRunId: existing._id })
  if (!policy.eligible) throw new ApiError(429, 'Next audit available at ' + policy.eligibleAt.toISOString(), 'AUDIT_FREQUENCY_LIMIT')
  const website = policy.website
  const run = await claimAuditRun(userId, auditId)
  if (!run) throw new ApiError(409, 'This audit is running or cannot be retried', 'AUDIT_NOT_CLAIMABLE')
  try {
    const report = await executeWebsiteAudit(website.url, { request, signal })
    const completedAt = new Date()
    const completed = await mongoose.connection.transaction(async (session) => {
      const current = await websiteAuditPolicy(Website, userId, website._id, { excludeRunId: run._id, session })
      if (!current.eligible) throw new ApiError(409, 'The website plan or schedule changed during the audit', 'WEBSITE_CHANGED')
      const result = await AuditRun.findOneAndUpdate({ _id: auditId, userId, status: 'RUNNING',
        executionToken: run.executionToken, leaseExpiresAt: { $gt: new Date() } },
      { $set: { ...report, performance: initialPerformance(website.url, completedAt), status: 'COMPLETED', completedAt,
        durationMs: Math.max(0, completedAt.getTime() - new Date(run.startedAt).getTime()), retryable: false },
        $unset: { executionToken: '', leaseExpiresAt: '', errorMessage: '', failureCode: '' } },
      { session, returnDocument: 'after', runValidators: true }).lean()
      if (!result) throw new ApiError(409, 'This audit execution has been superseded', 'AUDIT_LEASE_LOST')
      const updated = await Website.updateOne({ _id: website._id, userId, status: 'ACTIVE' },
        { $max: { lastAuditAt: completedAt, nextAuditAt: new Date(completedAt.getTime() + current.intervalMs) } }, { session })
      if (updated.matchedCount !== 1) throw new ApiError(409, 'The website changed during the audit', 'WEBSITE_CHANGED')
      return result
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 5000 })
    logs.info({ auditId: String(auditId), pages: report.report.totalPages }, 'Audit report persisted')
    const serialized = serializeAuditReport(completed)
    if (typeof onCompleted === 'function') {
      try { await onCompleted({ auditId: String(auditId), websiteId: String(website._id), report: serialized,
        aiEnabled: (await websiteAuditPolicy(Website, userId, website._id, { excludeRunId: run._id })).entitlements.aiEnabled }) }
      catch (error) { logFailure('Post-audit integration failed after report persistence', error) }
    }
    return serialized
  } catch (error) {
    try { await failAuditRun(run, error) } catch (persistenceError) { logFailure('Audit failure state could not be saved', persistenceError) }
    throw error
  }
}
