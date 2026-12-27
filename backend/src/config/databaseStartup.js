import { connectDatabase, isDatabaseReady } from './database.js'
import { env } from './env.js'
import { ensureAuthIndexes } from './authIndexes.js'
import { ensureBillingIndexes } from './billingIndexes.js'
import { ensureAuditIndexes } from './auditIndexes.js'
import { logs, logFailure } from './logger.js'

let initialization
let initialized = false

export async function initializeDatabase() {
  if (initialized && isDatabaseReady()) return
  if (!initialization) {
    initialization = (async () => {
      const startedAt = Date.now()
      await connectDatabase()
      if (!initialized && env.database.ensureIndexes) {
        await ensureAuthIndexes()
        await ensureBillingIndexes()
        await ensureAuditIndexes()
      }
      initialized = true
      logs.info({ ensureIndexes: env.database.ensureIndexes, durationMs: Date.now() - startedAt }, 'Database initialized for API requests')
    })().catch((error) => {
      logFailure('API database initialization failed', error)
      throw error
    }).finally(() => { initialization = undefined })
  }
  return initialization
}
