import { AuditRun } from '../../models/AuditRun.js'
import { Subscription } from '../../models/Subscription.js'
import { env } from '../../config/env.js'
import { logs, logFailure } from '../../config/logger.js'
import { runnableFilter, websiteAuditPolicy } from './schedulePolicy.service.js'
import { executeAuditRun } from './auditRun.service.js'

export async function expireExhaustedRuns(now = new Date()) {
  const result = await AuditRun.updateMany({ attemptCount: { $gte: env.jobs.maxAttempts },
    $or: [{ status: 'QUEUED' }, { status: 'FAILED', retryable: true }, { status: 'RUNNING', leaseExpiresAt: { $lte: now } }] },
  { $set: { status: 'FAILED', retryable: false, completedAt: now,
    failureCode: 'ATTEMPTS_EXHAUSTED', errorMessage: 'The audit could not finish within the allowed attempts' },
    $unset: { executionToken: '', leaseExpiresAt: '' } })
  if (result.modifiedCount) logs.info({ count: result.modifiedCount }, 'Exhausted audit jobs finalized')
  return result.modifiedCount
}
export async function orderedAuditCandidates(now = new Date(), limit = 100) {
  const subscriptions = await Subscription.find({ plan: 'BUSINESS', status: 'ACTIVE', currentPeriodEnd: { $gt: now } }).select('userId').lean()
  const business = subscriptions.map((value) => value.userId)
  const filter = runnableFilter(now, env.jobs)
  const high = business.length ? await AuditRun.find({ ...filter, userId: { $in: business } })
    .sort({ createdAt: 1, _id: 1 }).limit(limit).lean() : []
  const ordinary = high.length < limit ? await AuditRun.find({ ...filter, userId: { $nin: business } })
    .sort({ createdAt: 1, _id: 1 }).limit(limit - high.length).lean() : []
  return [...high.map((run) => ({ ...run, jobPriority: 'high' })), ...ordinary.map((run) => ({ ...run, jobPriority: 'normal' }))]
}
export function createAuditWorker({ Website, request, onCompleted, ai, performance }, { concurrency = env.jobs.concurrency } = {}) {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 100) throw new TypeError('Invalid audit worker concurrency')
  const controller = new AbortController()
  let stopping = false
  let pending
  async function dispatch(run) {
    try {
      const policy = await websiteAuditPolicy(Website, run.userId, run.websiteId, { excludeRunId: run._id })
      if (!policy.eligible || stopping) return
      await executeAuditRun(run.userId, run._id, { Website, request, onCompleted, signal: controller.signal })
    } catch (error) {
      if (['WEBSITE_NOT_FOUND', 'WEBSITE_INACTIVE', 'ACCOUNT_DISABLED', 'PLAN_WEBSITE_LIMIT'].includes(error.code)) {
        // Match the observed attempt and lease, so a concurrent claimant cannot be cancelled.
        await AuditRun.updateOne({ _id: run._id, status: run.status, attemptCount: run.attemptCount,
          ...(run.status === 'RUNNING' ? { leaseExpiresAt: run.leaseExpiresAt } : {}) },
        { $set: { status: 'FAILED', retryable: false, completedAt: new Date(),
          failureCode: error.code, errorMessage: error.message }, $unset: { executionToken: '', leaseExpiresAt: '' } })
        logs.info({ auditId: String(run._id), code: error.code }, 'Ineligible audit job stopped')
      } else if (!['AUDIT_NOT_CLAIMABLE', 'AUDIT_FREQUENCY_LIMIT', 'AUDIT_LEASE_LOST'].includes(error.code)) {
        logFailure('Background audit dispatch failed', error)
      }
    }
  }
  return {
    tick() {
      if (stopping) return Promise.resolve()
      if (pending) return pending
      pending = (async () => {
        await expireExhaustedRuns()
        const audits = (await orderedAuditCandidates()).map((run) => ({ run, kind: 'audit' }))
        const analyses = ai ? (await ai.candidates()).map((run) => ({ run, kind: 'ai' })) : []
        const measurements = performance ? (await performance.candidates()).map((run) => ({ run, kind: 'performance' })) : []
        const candidates = [...audits, ...measurements, ...analyses].sort((a, b) =>
          Number(b.run.jobPriority === 'high') - Number(a.run.jobPriority === 'high') ||
          new Date(a.run.createdAt) - new Date(b.run.createdAt))
        let cursor = 0
        await Promise.all(Array.from({ length: concurrency }, async () => {
          while (!stopping && cursor < candidates.length) {
            const job = candidates[cursor++]
            try {
              if (job.kind === 'performance') await performance.process(job.run._id, { signal: controller.signal })
              else if (job.kind === 'ai') await ai.process(job.run._id, { signal: controller.signal })
              else await dispatch(job.run)
            } catch (error) { logFailure('Background job failed; remaining jobs will continue', error) }
          }
        }))
      })().catch((error) => { logFailure('Audit worker polling failed', error) })
        .finally(() => { pending = undefined })
      return pending
    },
    async stop() {
      stopping = true
      controller.abort()
      await pending
      logs.info('Audit worker stopped')
    },
  }
}
