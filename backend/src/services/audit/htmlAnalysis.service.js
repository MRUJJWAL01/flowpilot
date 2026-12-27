import { Worker } from 'node:worker_threads'
import { logs, logFailure } from '../../config/logger.js'
import { AuditError } from './auditErrors.js'

// CPU-bound parsing must not prevent HTTP deadlines, worker leases or shutdown from running.
export function analyzeHtmlPageSafely(page, { signal, timeoutMs = 5000 } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 5000) throw new TypeError('Invalid HTML analysis timeout')
  if (signal?.aborted) {
    logs.error('HTML analysis cancelled before execution')
    return Promise.reject(new AuditError('REQUEST_TIMEOUT', 'HTML analysis was interrupted', true))
  }
  return new Promise((resolve, reject) => {
    let worker
    let timer
    let settled = false
    async function finish(error, result) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      try { await worker?.terminate() } catch (failure) { logFailure('HTML analysis worker cleanup failed', failure) }
      if (error) {
        logs.error({ code: error.code }, 'Isolated HTML analysis failed')
        reject(error)
      } else {
        logs.info({ checks: result.checks.length }, 'Isolated HTML analysis completed')
        resolve(result)
      }
    }
    const abort = () => { void finish(new AuditError('REQUEST_TIMEOUT', 'HTML analysis was interrupted', true)) }
    try {
      worker = new Worker(new URL('./htmlAnalysis.worker.js', import.meta.url), {
        workerData: { ...page, body: Buffer.from(page.body || '') }, execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
      })
      worker.once('message', (message) => {
        if (message.error) void finish(new AuditError(message.error.code, message.error.message))
        else void finish(null, message.result)
      })
      worker.once('error', () => { void finish(new AuditError('HTML_ANALYSIS_FAILED', 'The page could not be analyzed within the resource limits')) })
      worker.once('exit', () => { if (!settled) void finish(new AuditError('HTML_ANALYSIS_FAILED', 'The page analysis stopped unexpectedly')) })
      timer = setTimeout(() => { void finish(new AuditError('HTML_ANALYSIS_LIMIT', 'The page exceeded the HTML analysis time limit')) }, timeoutMs)
      signal?.addEventListener('abort', abort, { once: true })
      if (signal?.aborted) abort()
    } catch { void finish(new AuditError('HTML_ANALYSIS_FAILED', 'The page analysis could not be started')) }
  })
}
