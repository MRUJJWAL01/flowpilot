import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, api, mutation } from './helpers/auth.js'
import { websiteAdapter, websiteFixture } from './helpers/auditWebsite.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { Subscription } from '../src/models/Subscription.js'
import { User } from '../src/models/User.js'
import { PLANS } from '../src/constants/plans.js'
import { env, parseEnv } from '../src/config/env.js'
import { enqueueWebsiteAudit, discoverDueAudits } from '../src/services/audit/auditQueue.service.js'
import { auditIntervalMs, nextEligibleAuditAt, retryAt, websiteAuditPolicy } from '../src/services/audit/schedulePolicy.service.js'
import { claimAuditRun, failAuditRun } from '../src/services/audit/auditRun.service.js'
import { createAuditWorker, expireExhaustedRuns, orderedAuditCandidates } from '../src/services/audit/auditWorker.service.js'
import { AuditError } from '../src/services/audit/auditErrors.js'
import { loadAuditIntegration } from '../src/services/audit/integration.service.js'

vi.mock('../src/services/audit/integration.service.js', async (original) => ({
  ...await original(), loadAuditIntegration: vi.fn(),
}))
const setup = async () => {
  const user = await account()
  const site = websiteFixture(user.user.id)
  const sites = [site]
  return { user, site, sites, Website: websiteAdapter(sites) }
}
async function plan(userId, name) {
  await Subscription.updateOne({ userId }, { $set: { plan: name, status: 'ACTIVE',
    currentPeriodEnd: new Date(Date.now() + 86400000) } }, { upsert: true })
}
const network = () => vi.fn(async (url) => ({
  url, statusCode: url.endsWith('/sitemap.xml') ? 404 : 200,
  headers: { 'content-type': url.endsWith('/robots.txt') ? 'text/plain' : 'text/html' },
  body: Buffer.from(url.endsWith('/robots.txt') ? 'User-agent: *\nAllow: /' : '<!doctype html><html lang="en"><head><title>Audit</title></head><body><h1>Audit</h1></body></html>'),
  responseTimeMs: 10,
}))

describe('audit scheduling policy', () => {
  it.each(['FREE', 'PRO', 'BUSINESS'])('enforces the %s interval and permits the first audit immediately', (name) => {
    expect(auditIntervalMs({}, PLANS[name])).toBe(PLANS[name].minAuditIntervalMinutes * 60000)
    expect(nextEligibleAuditAt({}, PLANS[name])).toEqual(new Date(0))
    const last = new Date('2026-12-26T00:00:00Z')
    expect(nextEligibleAuditAt({ lastAuditAt: last }, PLANS[name]).getTime()).toBe(last.getTime() + PLANS[name].minAuditIntervalMinutes * 60000)
    expect(auditIntervalMs({ auditIntervalMinutes: 3000 }, PLANS[name])).toBe(180000000)
  })
  it('validates only used job settings and computes exponential retry times', () => {
    const config = parseEnv({ NODE_ENV: 'test' })
    expect(config.jobs).toEqual({ enabled: true, maxAttempts: 3, retryDelayMs: 30000, concurrency: 2 })
    for (const input of [{ JOB_MAX_ATTEMPTS: '0' }, { JOB_CONCURRENCY: '0' }, { JOB_RETRY_DELAY_MS: '-1' }, { SCHEDULER_ENABLED: 'yes' }]) {
      expect(() => parseEnv({ NODE_ENV: 'test', ...input })).toThrow()
    }
    expect(retryAt({ retryable: true, completedAt: new Date(0), attemptCount: 2 }, config.jobs)).toEqual(new Date(60000))
  })
})

describe.skipIf(!testMongoUri)('durable scheduling with an in-memory website integration adapter', () => {
  useTestDatabase()
  beforeEach(async () => {
    await AuditRun.createIndexes()
    await AuditRun.deleteMany({})
    vi.clearAllMocks()
  })
  it('discovers only due active websites and skips disabled accounts', async () => {
    const { user, site, sites, Website } = await setup()
    sites.push(websiteFixture(user.user.id, { status: 'PAUSED' }))
    sites.push(websiteFixture(user.user.id, { nextAuditAt: new Date(Date.now() + 86400000) }))
    const disabled = await account()
    await User.updateOne({ _id: disabled.user.id }, { $set: { status: 'DISABLED' } })
    sites.push(websiteFixture(disabled.user.id))
    expect((await discoverDueAudits(Website)).queued).toBe(1)
    const run = await AuditRun.findOne()
    expect(String(run.websiteId)).toBe(String(site._id))
    expect(run.trigger).toBe('SCHEDULED')
    expect(site.nextAuditAt.getTime()).toBeGreaterThan(Date.now())
    expect(await AuditRun.countDocuments()).toBe(1)
    expect((await discoverDueAudits(Website)).queued).toBe(0)
  })
  it('deduplicates concurrent scheduled requests and prevents overlapping manual jobs', async () => {
    const { user, site, Website } = await setup()
    const options = { scheduledAt: site.nextAuditAt }
    const key = 'scheduled:' + site._id + ':' + site.nextAuditAt.toISOString()
    const values = await Promise.all([
      enqueueWebsiteAudit(Website, user.user.id, site._id, key, options),
      enqueueWebsiteAudit(Website, user.user.id, site._id, key, options),
    ])
    expect(values[0]).toEqual(values[1])
    expect(await AuditRun.countDocuments()).toBe(1)
    await expect(enqueueWebsiteAudit(Website, user.user.id, site._id, 'different-key')).rejects.toMatchObject({ code: 'AUDIT_ALREADY_ACTIVE' })
  })
  it('replays the original manual receipt after completion and rejects conflicting reuse', async () => {
    const { user, site, sites, Website } = await setup()
    const original = await enqueueWebsiteAudit(Website, user.user.id, site._id, 'manual-key')
    await AuditRun.updateOne({ _id: original.auditId }, { $set: { status: 'COMPLETED' } })
    expect(await enqueueWebsiteAudit(Website, user.user.id, site._id, 'manual-key')).toEqual(original)
    sites.push(websiteFixture(user.user.id))
    await expect(enqueueWebsiteAudit(Website, user.user.id, sites[1]._id, 'manual-key')).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
    await expect(enqueueWebsiteAudit(Website, user.user.id, site._id, 'new-key')).rejects.toMatchObject({ code: 'AUDIT_FREQUENCY_LIMIT' })
  })
  it('allows one claimant, delays transient retries and stops after the maximum attempts', async () => {
    const { user, site, Website } = await setup()
    const receipt = await enqueueWebsiteAudit(Website, user.user.id, site._id, 'retry')
    const claims = await Promise.all([claimAuditRun(user.user.id, receipt.auditId), claimAuditRun(user.user.id, receipt.auditId)])
    expect(claims.filter(Boolean)).toHaveLength(1)
    let claimed = claims.find(Boolean)
    const error = new AuditError('REQUEST_TIMEOUT', 'The website request timed out', true)
    for (let attempt = 1; attempt <= env.jobs.maxAttempts; attempt++) {
      expect(claimed.attemptCount).toBe(attempt)
      expect(await failAuditRun(claimed, error)).toBe(true)
      const stored = await AuditRun.findById(receipt.auditId).lean()
      expect(stored.status).toBe(attempt < env.jobs.maxAttempts ? 'QUEUED' : 'FAILED')
      expect(await claimAuditRun(user.user.id, receipt.auditId)).toBeNull()
      if (attempt < env.jobs.maxAttempts) {
        await AuditRun.updateOne({ _id: receipt.auditId }, { $set: { completedAt: new Date(Date.now() - env.jobs.retryDelayMs * 2 ** (attempt - 1) - 1000) } })
        claimed = await claimAuditRun(user.user.id, receipt.auditId)
      }
    }
    expect(await AuditRun.countDocuments()).toBe(1)
  })
  it('recovers expired leases and finalizes exhausted crashed executions', async () => {
    const { user, site, Website } = await setup()
    const receipt = await enqueueWebsiteAudit(Website, user.user.id, site._id, 'crash')
    const stale = await claimAuditRun(user.user.id, receipt.auditId)
    await AuditRun.updateOne({ _id: receipt.auditId }, { $set: { leaseExpiresAt: new Date(0) } })
    const current = await claimAuditRun(user.user.id, receipt.auditId)
    expect(current.attemptCount).toBe(2)
    expect(await failAuditRun(stale, new AuditError('REQUEST_TIMEOUT', 'Timeout', true))).toBe(false)
    await AuditRun.updateOne({ _id: receipt.auditId }, { $set: { attemptCount: env.jobs.maxAttempts, leaseExpiresAt: new Date(0) } })
    expect(await expireExhaustedRuns()).toBe(1)
    expect((await AuditRun.findById(receipt.auditId)).failureCode).toBe('ATTEMPTS_EXHAUSTED')
  })
  it('prioritizes Business jobs using current subscription state', async () => {
    const ordinary = await setup()
    const business = await setup()
    await enqueueWebsiteAudit(ordinary.Website, ordinary.user.user.id, ordinary.site._id, 'ordinary')
    await plan(business.user.user.id, 'BUSINESS')
    const high = await enqueueWebsiteAudit(business.Website, business.user.user.id, business.site._id, 'business')
    expect(String((await orderedAuditCandidates())[0]._id)).toBe(high.auditId)
    await plan(business.user.user.id, 'FREE')
    expect(String((await orderedAuditCandidates())[0]._id)).not.toBe(high.auditId)
  })
  it('rechecks downgrades, pauses and frequency before worker dispatch', async () => {
    const { user, site, sites, Website } = await setup()
    await plan(user.user.id, 'BUSINESS')
    const extra = websiteFixture(user.user.id)
    sites.push(extra)
    const receipt = await enqueueWebsiteAudit(Website, user.user.id, extra._id, 'downgrade')
    await plan(user.user.id, 'FREE')
    const request = network()
    const worker = createAuditWorker({ Website, request })
    await worker.tick()
    expect(request).not.toHaveBeenCalled()
    expect((await AuditRun.findById(receipt.auditId)).failureCode).toBe('PLAN_WEBSITE_LIMIT')
    site.status = 'PAUSED'
    await expect(websiteAuditPolicy(Website, user.user.id, site._id)).rejects.toMatchObject({ code: 'WEBSITE_INACTIVE' })
    await worker.stop()
  })
  it('continues processing later jobs when an ineligible job cannot save its failure state', async () => {
    const rejected = await setup()
    const healthy = await setup()
    const first = await enqueueWebsiteAudit(rejected.Website, rejected.user.user.id, rejected.site._id, 'rejected')
    const second = await enqueueWebsiteAudit(healthy.Website, healthy.user.user.id, healthy.site._id, 'healthy')
    rejected.site.status = 'PAUSED'
    const Website = websiteAdapter([rejected.site, healthy.site])
    const write = vi.spyOn(AuditRun, 'updateOne').mockRejectedValueOnce(new Error('Temporary state write failure'))
    const worker = createAuditWorker({ Website, request: network() }, { concurrency: 1 })
    try {
      await worker.tick()
      expect((await AuditRun.findById(first.auditId)).status).toBe('QUEUED')
      expect((await AuditRun.findById(second.auditId)).status).toBe('COMPLETED')
    } finally { write.mockRestore(); await worker.stop() }
  })
  it('persists the real engine report and isolates a failing completion callback', async () => {
    const { user, site, Website } = await setup()
    const receipt = await enqueueWebsiteAudit(Website, user.user.id, site._id, 'success')
    const request = network()
    const onCompleted = vi.fn().mockRejectedValue(new Error('AI integration unavailable'))
    const worker = createAuditWorker({ Website, request, onCompleted })
    await worker.tick()
    const result = await AuditRun.findById(receipt.auditId).lean()
    const calls = request.mock.calls.length
    await worker.tick()
    expect(request).toHaveBeenCalledTimes(calls)
    await worker.stop()
    expect(result.status).toBe('COMPLETED')
    expect(result.report.totalPages).toBe(1)
    expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ auditId: receipt.auditId, aiEnabled: false }))
    expect(site.lastAuditAt).toBeInstanceOf(Date)
    expect(site.nextAuditAt.getTime()).toBeGreaterThan(site.lastAuditAt.getTime())
    expect((await AuditRun.findById(receipt.auditId)).status).toBe('COMPLETED')
  })
  it('protects the manual HTTP endpoint and replays duplicate requests without crawling', async () => {
    const { user, site, Website } = await setup()
    const request = network()
    loadAuditIntegration.mockResolvedValue({ Website, request })
    const path = '/api/v1/websites/' + site._id + '/audits/run'
    expect((await api.post(path).send({})).status).toBe(401)
    expect((await mutation('post', path, { token: user.accessToken }).send({})).status).toBe(400)
    expect((await mutation('post', path, { token: user.accessToken }).set('Idempotency-Key', 'http').send({ trigger: 'SCHEDULED' })).status).toBe(400)
    const send = () => mutation('post', path, { token: user.accessToken }).set('Idempotency-Key', 'http').send({})
    const first = await send()
    expect(first.status).toBe(202)
    expect((await send()).body.data).toEqual(first.body.data)
    const other = await account()
    expect((await mutation('post', path, { token: other.accessToken }).set('Idempotency-Key', 'http').send({})).status).toBe(404)
    expect(request).not.toHaveBeenCalled()
  })
})
