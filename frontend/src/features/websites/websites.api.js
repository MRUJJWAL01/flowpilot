import { z } from 'zod'
import { apiClient, ApiClientError } from '../../api/apiClient.js'
import { logs } from '../../utils/logs.js'
const id = z.string().regex(/^[a-f0-9]{24}$/i)
const date = z.iso.datetime()
export const websiteSchema = z.object({ id, name: z.string(), originalUrl: z.string(), url: z.string(),
  status: z.enum(['ACTIVE', 'PAUSED', 'DELETED']), auditIntervalMinutes: z.number().int().positive(),
  lastAuditAt: date.nullable(), nextAuditAt: date.nullable(), validatedAt: date.nullable(), createdAt: date, updatedAt: date })
const allowed = z.object({ plan: z.enum(['FREE', 'PRO', 'BUSINESS']), maxWebsites: z.number().nullable(),
  minAuditIntervalMinutes: z.number().int().positive(), aiEnabled: z.boolean() })
const latest = z.object({ id, status: z.enum(['QUEUED','RUNNING','COMPLETED','FAILED']), overallScore: z.number().nullable(), createdAt: date }).nullable()
function read(schema, data) {
  const result = schema.safeParse(data)
  if (!result.success) { logs.error('Invalid website response'); throw new ApiClientError('Unable to read website data. Please try again.', { code: 'INVALID_RESPONSE' }) }
  logs.info('Website response validated')
  return result.data
}
const headers = { 'X-FlowPilot-CSRF': '1' }
export const websitesApi = {
  async list(params, signal) { const response = await apiClient.get('/websites', { params, signal }); return read(z.object({
    data: z.object({ websites: z.array(websiteSchema.extend({ latestAudit: latest })), entitlements: allowed, usage: z.object({ active: z.number(), limit: z.number().nullable() }) }),
    meta: z.object({ page: z.number(), totalPages: z.number(), total: z.number() }) }), response.data) },
  async detail(websiteId, signal) { const response = await apiClient.get('/websites/' + websiteId, { signal }); return read(z.object({ website: websiteSchema, entitlements: allowed }), response.data.data) },
  async create(input, key) { const response = await apiClient.post('/websites', input, { headers: { ...headers, 'Idempotency-Key': key }, authRetrySafe: true }); return read(z.object({ websiteId: id, accepted: z.literal(true) }), response.data.data) },
  async update(websiteId, input) { const response = await apiClient.patch('/websites/' + websiteId, input, { headers, authRetrySafe: true }); return read(z.object({ website: websiteSchema }), response.data.data) },
  async status(websiteId, status) { const response = await apiClient.patch('/websites/' + websiteId + '/status', { status }, { headers, authRetrySafe: true }); return read(z.object({ website: websiteSchema }), response.data.data) },
  async archive(websiteId) { const response = await apiClient.delete('/websites/' + websiteId, { headers, authRetrySafe: true }); return read(z.object({ website: websiteSchema }), response.data.data) },
}
