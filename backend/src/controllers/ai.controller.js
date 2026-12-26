import { ApiResponse } from '../utils/ApiResponse.js'
import { ApiError } from '../utils/ApiError.js'
import { auditKeySchema } from '../services/audit/auditQueue.service.js'
import { readAISuggestions, retryAISuggestions } from '../services/ai/ai.service.js'

export async function suggestions(req, res) {
  const { websiteId, auditId } = req.validated.params
  res.json(new ApiResponse({ analysis: await readAISuggestions(req.auth.userId, websiteId, auditId) }, 'AI suggestions retrieved'))
}
export async function retry(req, res) {
  const key = auditKeySchema.safeParse(req.get('Idempotency-Key'))
  if (!key.success) throw new ApiError(400, 'Provide a valid Idempotency-Key header', 'INVALID_IDEMPOTENCY_KEY')
  const { websiteId, auditId } = req.validated.params
  res.status(202).json(new ApiResponse(await retryAISuggestions(req.auth.userId, websiteId, auditId, key.data), 'AI analysis queued'))
}
