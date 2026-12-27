import { connectDatabase, isDatabaseReady } from './database.js'
import { ensureAuthIndexes } from './authIndexes.js'
import { ensureBillingIndexes } from './billingIndexes.js'
import { ensureAuditIndexes } from './auditIndexes.js'
import { logs, logFailure } from './logger.js'

let initialization
let indexesReady = false

export async function initializeDatabase() {
  if (indexesReady && isDatabaseReady()) return
  if (!initialization) {
    initialization = (async () => {
      await connectDatabase()
      if (!indexesReady) {
        await ensureAuthIndexes()
        await ensureBillingIndexes()
        await ensureAuditIndexes()
        indexesReady = true
      }
      logs.info('Database initialized for API requests')
    })().catch((error) => {
      logFailure('API database initialization failed', error)
      throw error
    }).finally(() => { initialization = undefined })
  }
  return initialization
}
