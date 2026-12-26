import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { logs, logFailure } from '../src/config/logger.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { ensureAuditIndexes } from '../src/config/auditIndexes.js'
import { User } from '../src/models/User.js'
import { executeAuditRun } from '../src/services/audit/auditRun.service.js'

import { loadAuditIntegration, assertSchedulingSchema } from '../src/services/audit/integration.service.js'
import { enqueueWebsiteAudit } from '../src/services/audit/auditQueue.service.js'

class AuditCommandError extends Error {}

const id = z.string().regex(/^[a-fA-F0-9]{24}$/)
const schema = z.strictObject({
  'user-email': z.email().max(254).transform((value) => value.toLowerCase()),
  'website-id': id.optional(), 'audit-id': id.optional(),
  'run-key': z.string().min(1).max(128).regex(/^[\x21-\x7e]+$/).optional(),
  output: z.string().min(1).optional(),
}).refine((value) => value['audit-id'] ? !value['website-id'] && !value['run-key'] : Boolean(value['website-id'] && value['run-key']))
try {
  const { values } = parseArgs({ options: Object.fromEntries(['user-email', 'website-id', 'audit-id', 'run-key', 'output'].map((name) => [name, { type: 'string' }])) })
  const parsed = schema.safeParse(values)
  if (!parsed.success) throw new AuditCommandError('Use --user-email and either --audit-id or both --website-id and --run-key')
  const { Website, request } = await loadAuditIntegration()
  assertSchedulingSchema(Website)
  await connectDatabase()
  await ensureAuditIndexes()
  const input = parsed.data
  const user = await User.findOne({ email: input['user-email'], status: 'ACTIVE' }).select('_id').lean()
  if (!user) throw new AuditCommandError('Active account not found')
  let auditId = input['audit-id']
  if (!auditId) {
    const website = await Website.findOne({ _id: input['website-id'], userId: user._id, status: 'ACTIVE' }).lean()
    if (!website) throw new AuditCommandError('Active owned website not found')
    const run = await enqueueWebsiteAudit(Website, user._id, website._id, input['run-key'])
    auditId = run.auditId
  }
  const report = await executeAuditRun(user._id, auditId, { Website, request })
  if (input.output) await writeFile(resolve(input.output), JSON.stringify(report, null, 2), { flag: 'wx', mode: 0o600 })
  logs.info({ auditId, score: report.overallScore, pages: report.report?.totalPages }, 'Audit command completed')
} catch (error) {
  if (error instanceof AuditCommandError) logs.error(error.message)
  else logFailure('Audit command failed; check the saved run state', error)
  process.exitCode = 1
} finally {
  await disconnectDatabase()
}
