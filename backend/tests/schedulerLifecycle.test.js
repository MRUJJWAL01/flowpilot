import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startAuditBackgroundJobs } from '../src/services/audit/scheduler.service.js'
import cron from 'node-cron'
import { env } from '../src/config/env.js'
import { loadAuditIntegration } from '../src/services/audit/integration.service.js'
import { discoverDueAudits } from '../src/services/audit/auditQueue.service.js'
import { createAuditWorker } from '../src/services/audit/auditWorker.service.js'

vi.mock('../src/config/env.js', () => ({ env: { nodeEnv: 'development', database: { ensureIndexes: true }, jobs: { enabled: true, concurrency: 2 } } }))
vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }))
vi.mock('../src/services/audit/integration.service.js', () => ({ loadAuditIntegration: vi.fn(), assertSchedulingSchema: vi.fn() }))
vi.mock('../src/services/audit/auditQueue.service.js', () => ({ discoverDueAudits: vi.fn() }))
vi.mock('../src/services/audit/auditWorker.service.js', () => ({ createAuditWorker: vi.fn() }))
vi.mock('../src/config/logger.js', () => ({ logs: { info: vi.fn(), error: vi.fn() }, logFailure: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  env.nodeEnv = 'development'
  env.database.ensureIndexes = true
  env.jobs.enabled = true
})
afterEach(() => { vi.useRealTimers() })
describe('scheduler startup and shutdown', () => {
  it.each([true, false])('creates one UTC task and respects ensureIndexes=%s before shutdown', async (ensureIndexes) => {
    env.database.ensureIndexes = ensureIndexes
    const task = { stop: vi.fn(), destroy: vi.fn() }
    const worker = { tick: vi.fn().mockResolvedValue(undefined), stop: vi.fn().mockResolvedValue(undefined) }
    cron.schedule.mockReturnValue(task)
    createAuditWorker.mockReturnValue(worker)
    loadAuditIntegration.mockResolvedValue({ Website: { createIndexes: vi.fn().mockResolvedValue(undefined) }, request: vi.fn() })
    discoverDueAudits.mockResolvedValue({})
    const runtime = await startAuditBackgroundJobs()
    const integration = await loadAuditIntegration.mock.results[0].value
    expect(integration.Website.createIndexes).toHaveBeenCalledTimes(ensureIndexes ? 1 : 0)
    expect(cron.schedule).toHaveBeenCalledWith('* * * * *', expect.any(Function), { timezone: 'UTC', noOverlap: true })
    expect(worker.tick).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(worker.tick).toHaveBeenCalledTimes(2)
    await runtime.stop()
    await vi.advanceTimersByTimeAsync(10000)
    expect(worker.tick).toHaveBeenCalledTimes(2)
    expect(task.stop).toHaveBeenCalledTimes(1)
    expect(task.destroy).toHaveBeenCalledTimes(1)
    expect(worker.stop).toHaveBeenCalledTimes(1)
  })
  it('does not launch timers in tests or when disabled and handles missing integration', async () => {
    env.nodeEnv = 'test'
    await startAuditBackgroundJobs()
    env.nodeEnv = 'development'
    env.jobs.enabled = false
    await startAuditBackgroundJobs()
    expect(loadAuditIntegration).not.toHaveBeenCalled()
    env.jobs.enabled = true
    loadAuditIntegration.mockRejectedValue(new Error('Missing website module'))
    const runtime = await startAuditBackgroundJobs()
    await runtime.stop()
    expect(cron.schedule).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
