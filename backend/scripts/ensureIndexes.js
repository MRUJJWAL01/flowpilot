import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { ensureAuthIndexes } from '../src/config/authIndexes.js'
import { ensureBillingIndexes } from '../src/config/billingIndexes.js'
import { ensureAuditIndexes } from '../src/config/auditIndexes.js'
import { logs, logFailure } from '../src/config/logger.js'

try {
  await connectDatabase()
  await ensureAuthIndexes()
  await ensureBillingIndexes()
  await ensureAuditIndexes()
  logs.info('Required database indexes initialized; existing indexes were preserved')
} catch (error) {
  logFailure('Database index initialization failed', error)
  process.exitCode = 1
} finally {
  try { await disconnectDatabase() } catch (error) {
    logFailure('Database index initialization could not close the connection', error)
    process.exitCode = 1
  }
}
