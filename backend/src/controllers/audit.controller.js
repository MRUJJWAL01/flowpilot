import { loadAuditIntegration, assertSchedulingSchema } from '../services/audit/integration.service.js'
import { enqueueWebsiteAudit, auditKeySchema } from '../services/audit/auditQueue.service.js'
import { ApiError } from '../utils/ApiError.js'
import { logs } from '../config/logger.js'
import { ApiResponse } from '../utils/ApiResponse.js'
import { auditHistory, auditDetails, latestAudit } from '../services/audit/auditRead.service.js'

export async function history(req, res) {
  const { audits, meta } = await auditHistory(req.auth.userId, req.validated.params.websiteId, req.validated.query)
  res.json(new ApiResponse({ audits }, 'Audit history retrieved', meta))
}
export async function latest(req, res) {
  res.json(new ApiResponse({ audit: await latestAudit(req.auth.userId, req.validated.params.websiteId) }, 'Latest audit retrieved'))
}
export async function details(req, res) {
  res.json(new ApiResponse({ audit: await auditDetails(req.auth.userId, req.validated.params.websiteId,
    req.validated.params.auditId) }, 'Audit report retrieved'))
}

export async function run(req, res) {
  const key = auditKeySchema.safeParse(req.get('Idempotency-Key'))
  if (!key.success) {
    logs.error('Manual audit request has an invalid idempotency key')
    throw new ApiError(400, 'Provide a valid Idempotency-Key header', 'INVALID_IDEMPOTENCY_KEY')
  }
  const { Website } = await loadAuditIntegration()
  assertSchedulingSchema(Website)
  const result = await enqueueWebsiteAudit(Website, req.auth.userId, req.validated.params.websiteId, key.data)
  logs.info({ auditId: result.auditId }, 'Manual audit request accepted')
  res.status(202).json(new ApiResponse(result, 'Audit queued'))
}
