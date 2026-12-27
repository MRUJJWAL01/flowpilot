import cron from 'node-cron'
import { orderedPerformanceCandidates, processPerformance } from '../performance/performance.service.js'
import { queueAIForAudit, orderedAICandidates, processAIAnalysis } from '../ai/ai.service.js'
import { env } from '../../config/env.js'
import { logs, logFailure } from '../../config/logger.js'
import { loadAuditIntegration, assertSchedulingSchema } from './integration.service.js'
import { discoverDueAudits } from './auditQueue.service.js'
import { createAuditWorker } from './auditWorker.service.js'

export async function startAuditBackgroundJobs() {
  if (env.nodeEnv === 'test' || !env.jobs.enabled) {
    logs.info('Background audits disabled for this process')
    return { stop: async () => {} }
  }
  let integration
  try {
    integration = await loadAuditIntegration()
    assertSchedulingSchema(integration.Website)
    if (env.database.ensureIndexes) await integration.Website.createIndexes()
  } catch (error) {
    logFailure('Background audits unavailable; website integration is required', error)
    return { stop: async () => {} }
  }
  const worker = createAuditWorker({ ...integration,
    onCompleted: async (event) => { await queueAIForAudit(event.auditId); await integration.onCompleted?.(event) },
    ai: { candidates: orderedAICandidates, process: processAIAnalysis },
    performance: { candidates: orderedPerformanceCandidates, process: processPerformance },
  })
  let stopped = false
  let discovery
  function discover() {
    if (stopped) return Promise.resolve()
    if (!discovery) discovery = discoverDueAudits(integration.Website)
      .catch((error) => { logFailure('Audit scheduler discovery failed', error) })
      .finally(() => { discovery = undefined })
    return discovery
  }
  const task = cron.schedule('* * * * *', discover, { timezone: 'UTC', noOverlap: true })
  const timer = setInterval(() => { void worker.tick() }, 5000)
  void discover()
  void worker.tick()
  logs.info({ concurrency: env.jobs.concurrency }, 'Audit scheduler and worker started')
  return {
    async stop() {
      stopped = true
      task.stop()
      task.destroy()
      clearInterval(timer)
      await Promise.all([discovery, worker.stop()])
      logs.info('Audit scheduler stopped')
    },
  }
}
