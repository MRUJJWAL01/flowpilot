import { Website } from '../models/Website.js'
import { AuditRun } from '../models/AuditRun.js'
import { logs, logFailure } from './logger.js'

export async function ensureAuditIndexes() {
  try { await Website.createIndexes(); await AuditRun.createIndexes(); logs.info('Audit indexes verified') }
  catch (error) { logFailure('Audit index initialization failed', error); throw error }
}
