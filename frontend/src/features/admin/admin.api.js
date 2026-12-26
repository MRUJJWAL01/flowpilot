import { z } from 'zod'
import { apiClient, ApiClientError } from '../../api/apiClient.js'
import { logs } from '../../utils/logs.js'
const count = z.number().int().nonnegative()
const user = z.object({ id: z.string(), name: z.string(), email: z.string(), role: z.enum(['USER', 'ADMIN']),
  status: z.enum(['ACTIVE', 'DISABLED']), createdAt: z.iso.datetime(), plan: z.enum(['FREE', 'PRO', 'BUSINESS']).optional(),
  websiteCount: count.nullable().optional() })
const summary = z.object({ users: z.object({ total: count, active: count, disabled: count }),
  plans: z.object({ FREE: count, PRO: count, BUSINESS: count }), websites: count.nullable(),
  audits: z.object({ total: count, completed: count, failed: count, queued: count, running: count }),
  jobs: z.object({ schedulerEnabled: z.boolean(), websiteIntegrationLoaded: z.boolean(), aiPending: count, aiProcessing: count }) })
function parse(response, schema) {
  const result = schema.safeParse(response.data)
  if (!result.success) {
    logs.error('Unexpected admin response', { status: response.status })
    throw new ApiClientError('Unable to load administration data.', { code: 'INVALID_RESPONSE', status: response.status })
  }
  logs.info('Admin request completed', { status: response.status })
  return result.data
}
export const adminApi = {
  dashboard: async (signal) => parse(await apiClient.get('/admin/dashboard', { signal }),
    z.object({ success: z.literal(true), data: z.object({ summary }) })).data.summary,
  users: async (params, signal) => parse(await apiClient.get('/admin/users', { params, signal }),
    z.object({ success: z.literal(true), data: z.object({ users: z.array(user) }),
      meta: z.object({ page: count, limit: count, total: count, totalPages: count }) })),
  user: async (id, signal) => parse(await apiClient.get('/admin/users/' + id, { signal }),
    z.object({ success: z.literal(true), data: z.object({ user }) })).data.user,
  status: async (id, status) => parse(await apiClient.patch('/admin/users/' + id + '/status', { status }, { authRetrySafe: true }),
    z.object({ success: z.literal(true), data: z.object({ user }) })).data.user,
}
