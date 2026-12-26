import { AuditRun } from '../../models/AuditRun.js'
import { ApiError } from '../../utils/ApiError.js'
import { assertAuditWebsiteOwner } from './websiteAccess.service.js'
import { serializeAuditReport } from './report.service.js'

export async function auditHistory(userId, websiteId, { page, limit }) {
  await assertAuditWebsiteOwner(userId, websiteId)
  const filter = { userId, websiteId }
  const [runs, total] = await Promise.all([
    AuditRun.find(filter).select('websiteId status trigger startedAt completedAt durationMs overallScore categoryScores createdAt failureCode errorMessage retryable attemptCount')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditRun.countDocuments(filter),
  ])
  return { audits: runs.map((run) => ({ id: String(run._id), websiteId: String(run.websiteId), status: run.status,
    trigger: run.trigger, startedAt: run.startedAt || null, completedAt: run.completedAt || null,
    durationMs: run.durationMs ?? null, overallScore: run.overallScore ?? null, categoryScores: run.categoryScores || null,
    createdAt: run.createdAt, attemptCount: run.attemptCount || 0, failureCode: run.failureCode || null, errorMessage: run.errorMessage || null, retryable: run.retryable })),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) } }
}
export async function auditDetails(userId, websiteId, auditId) {
  await assertAuditWebsiteOwner(userId, websiteId)
  const audit = await AuditRun.findOne({ _id: auditId, userId, websiteId }).lean()
  if (!audit) throw new ApiError(404, 'Audit not found', 'AUDIT_NOT_FOUND')
  return serializeAuditReport(audit)
}
export async function latestAudit(userId, websiteId) {
  await assertAuditWebsiteOwner(userId, websiteId)
  const audit = await AuditRun.findOne({ userId, websiteId }).sort({ createdAt: -1, _id: -1 }).lean()
  return audit ? serializeAuditReport(audit) : null
}
