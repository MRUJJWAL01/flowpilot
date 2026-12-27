import { parentPort, workerData } from 'node:worker_threads'
import { analyzeHtmlPage } from './html.service.js'
import { AuditError } from './auditErrors.js'
import { logs } from '../../config/logger.js'

try {
  const result = analyzeHtmlPage({ ...workerData, body: Buffer.from(workerData.body) })
  logs.info('HTML analysis worker finished')
  parentPort.postMessage({ result })
} catch (error) {
  const known = error instanceof AuditError
  logs.error({ code: known ? error.code : 'HTML_ANALYSIS_FAILED' }, 'HTML analysis worker rejected the page')
  parentPort.postMessage({ error: { code: known ? error.code : 'HTML_ANALYSIS_FAILED',
    message: known ? error.message : 'The page could not be analyzed within the resource limits' } })
}
