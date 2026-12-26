import { z } from 'zod'
import { apiClient, ApiClientError } from '../../api/apiClient.js'
import { logs } from '../../utils/logs.js'

const recommendation = z.object({ findingCode: z.string(), title: z.string(), category: z.string(), priority: z.string(),
  affectedPage: z.string(), problem: z.string(), evidence: z.string(), recommendedAction: z.string(), expectedBenefit: z.string(), difficulty: z.string() })
const analysis = z.object({ auditId: z.string(), status: z.enum(['NOT_ELIGIBLE', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']),
  summary: z.string().nullable(), recommendations: z.array(recommendation), provider: z.string().nullable(), model: z.string().nullable(),
  generatedAt: z.iso.datetime().nullable(), attemptCount: z.number().int(), errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(), nextAttemptAt: z.iso.datetime().nullable(), canRetry: z.boolean() })
function parse(response, schema) {
  const result = schema.safeParse(response.data)
  if (!result.success) {
    logs.error('Unexpected AI response', { status: response.status })
    throw new ApiClientError('Unable to load AI suggestions.', { code: 'INVALID_RESPONSE', status: response.status })
  }
  logs.info('AI request completed', { status: response.status })
  return result.data.data
}
const base = (websiteId, auditId) => '/websites/' + websiteId + '/audits/' + auditId + '/suggestions'
export const aiApi = {
  read: async (websiteId, auditId, signal) => parse(await apiClient.get(base(websiteId, auditId), { signal }),
    z.object({ success: z.literal(true), data: z.object({ analysis }) })).analysis,
  retry: async (websiteId, auditId, key) => parse(await apiClient.post(base(websiteId, auditId) + '/retry', {},
    { headers: { 'Idempotency-Key': key }, authRetrySafe: true }),
    z.object({ success: z.literal(true), data: z.object({ auditId: z.string(), status: z.literal('PENDING') }) })),
}
