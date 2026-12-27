import { resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { env } from '../../config/env.js'
import { logs, logFailure } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'

let integration
export async function loadAuditIntegration() {
  if (!env.audit.integrationModule) {
    logs.info('Built-in website audit integration selected')
    return import('../websites/auditIntegration.js')
  }
  if (!integration) {
    integration = (async () => {
      const root = fileURLToPath(new URL('../../../', import.meta.url))
      const path = resolve(root, env.audit.integrationModule)
      if (!path.startsWith(root.endsWith(sep) ? root : root + sep) || !/\.m?js$/i.test(path)) {
        throw new Error('Audit integration must be a JavaScript module inside backend')
      }
      const value = await import(pathToFileURL(path).href)
      if (!value.Website?.findOne || typeof value.request !== 'function') throw new Error('Audit integration exports are missing')
      logs.info('Existing website audit integration loaded')
      return value
    })().catch((error) => {
      integration = undefined
      logFailure('Website audit integration could not be loaded', error)
      throw new ApiError(503, 'Website auditing is not available', 'AUDIT_INTEGRATION_UNAVAILABLE')
    })
  }
  return integration
}
export function assertSchedulingSchema(Website) {
  const required = ['userId', 'url', 'status', 'nextAuditAt', 'lastAuditAt']
  const missing = required.filter((field) => !Website.schema?.path(field))
  const dueIndex = Website.schema?.indexes().some(([keys]) => keys.status === 1 && keys.nextAuditAt === 1)
  if (missing.length || !dueIndex) {
    logs.error({ missing, dueIndex: Boolean(dueIndex) }, 'Existing website scheduling schema is incomplete')
    throw new ApiError(503, 'Website scheduling is not available', 'WEBSITE_SCHEDULING_UNAVAILABLE')
  }
}
