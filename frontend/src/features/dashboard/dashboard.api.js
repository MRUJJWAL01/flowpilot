import { z } from 'zod'
import { apiClient, ApiClientError } from '../../api/apiClient.js'
import { logs } from '../../utils/logs.js'
const count = z.number().int().nonnegative()
const counts = z.object({ total: count, completed: count, failed: count, queued: count, running: count })
export const summarySchema = z.object({
  websites: z.object({ total: count, active: count, paused: count }).nullable(), audits: counts,
  averageLatestScore: z.number().min(0).max(100).nullable(), highPriorityIssues: count,
  subscription: z.object({ plan: z.enum(['FREE', 'PRO', 'BUSINESS']) }),
  entitlements: z.object({ aiEnabled: z.boolean(), maxWebsites: count.nullable(), minAuditIntervalMinutes: count }),
  usage: z.object({ current: count.nullable(), limit: count.nullable() }),
  upcoming: z.array(z.object({ websiteId: z.string(), url: z.string(), nextAuditAt: z.iso.datetime() })).nullable(),
  recent: z.array(z.object({ id: z.string(), websiteId: z.string(), status: z.string(), createdAt: z.iso.datetime(),
    completedAt: z.iso.datetime().nullable(), overallScore: z.number().nullable() })),
  latestScores: z.array(z.object({ auditId: z.string(), websiteId: z.string(), url: z.string().nullable(),
    completedAt: z.iso.datetime().nullable(), overallScore: z.number().nullable() })),
  ai: z.object({ eligible: z.boolean(), recommendations: count.nullable(), highPriority: count.nullable(),
    latest: z.object({ auditId: z.string(), websiteId: z.string(), generatedAt: z.iso.datetime() }).nullable() }),
})
export async function dashboardSummary(signal) {
  const response = await apiClient.get('/dashboard/summary', { signal })
  const result = z.object({ success: z.literal(true), data: z.object({ summary: summarySchema }) }).safeParse(response.data)
  if (!result.success) {
    logs.error('Unexpected dashboard response', { status: response.status })
    throw new ApiClientError('Unable to load the dashboard.', { code: 'INVALID_RESPONSE', status: response.status })
  }
  logs.info('Dashboard retrieved')
  return result.data.data.summary
}
