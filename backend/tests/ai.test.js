import mongoose from 'mongoose'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, mutation, protectedGet } from './helpers/auth.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { Subscription } from '../src/models/Subscription.js'
import { User } from '../src/models/User.js'
import { env } from '../src/config/env.js'
import { ApiError } from '../src/utils/ApiError.js'
import { AIError } from '../src/services/ai/aiErrors.js'
import { processAIAnalysis, readAISuggestions, retryAISuggestions, queueAIForAudit, orderedAICandidates } from '../src/services/ai/ai.service.js'
import { assertAuditWebsiteOwner } from '../src/services/audit/websiteAccess.service.js'
import { auditFixture, suggestionFixture } from './fixtures/ai-audit.js'

vi.mock('../src/services/audit/websiteAccess.service.js', () => ({ assertAuditWebsiteOwner: vi.fn() }))
describe.skipIf(!testMongoUri)('AI persistence, ownership, entitlement and retry controls', () => {
  useTestDatabase()
  beforeEach(async () => {
    await AuditRun.createIndexes()
    await AuditRun.deleteMany({})
    vi.clearAllMocks()
    assertAuditWebsiteOwner.mockResolvedValue({})
  })
  async function setup(plan = 'PRO') {
    const user = await account()
    if (plan !== 'FREE') await Subscription.create({ userId: user.user.id, plan, currentPeriodEnd: new Date(Date.now() + 86400000) })
    const run = await AuditRun.create({ ...auditFixture(), userId: user.user.id, websiteId: new mongoose.Types.ObjectId(),
      runKey: user.user.id + ':ai', trigger: 'MANUAL' })
    assertAuditWebsiteOwner.mockImplementation(async (userId, websiteId) => {
      if (String(userId) !== user.user.id || String(websiteId) !== String(run.websiteId)) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
      return {}
    })
    return { user, run, generate: vi.fn().mockResolvedValue({ ...suggestionFixture(), provider: 'openrouter', model: 'test:free' }) }
  }
  it('selects active Business owners before limiting the AI queue', async () => {
    const disabled = await setup('BUSINESS')
    const ordinary = await setup('PRO')
    const business = await setup('BUSINESS')
    await User.updateOne({ _id: disabled.user.user.id }, { $set: { status: 'DISABLED' } })
    const candidates = await orderedAICandidates(new Date(), 1)
    expect(candidates.map((run) => String(run._id))).toEqual([String(business.run._id)])
    expect(candidates[0].jobPriority).toBe('high')
    expect((await orderedAICandidates()).map((run) => String(run._id)))
      .toEqual([String(business.run._id), String(ordinary.run._id)])
  })
  it.each(['PRO', 'BUSINESS'])('allows %s analysis, atomically prevents duplicate provider calls and hides private fields', async (plan) => {
    const { user, run, generate } = await setup(plan)
    await queueAIForAudit(run._id)
    await Promise.all([processAIAnalysis(run._id, { generate }), processAIAnalysis(run._id, { generate })])
    expect(generate).toHaveBeenCalledTimes(1)
    const stored = await AuditRun.findById(run._id).lean()
    expect(stored.status).toBe('COMPLETED')
    expect(stored.ai.status).toBe('COMPLETED')
    const output = await readAISuggestions(user.user.id, run.websiteId, run._id)
    expect(output.recommendations).toHaveLength(1)
    expect(output).not.toHaveProperty('executionToken')
    expect(output).not.toHaveProperty('retryKeys')
  })
  it('blocks Free and disabled users without calling the provider', async () => {
    const { user, run, generate } = await setup('FREE')
    await processAIAnalysis(run._id, { generate })
    expect(generate).not.toHaveBeenCalled()
    await expect(readAISuggestions(user.user.id, run.websiteId, run._id)).rejects.toMatchObject({ code: 'AI_PLAN_REQUIRED' })
    await Subscription.create({ userId: user.user.id, plan: 'PRO', currentPeriodEnd: new Date(Date.now() + 86400000) })
    await User.updateOne({ _id: user.user.id }, { $set: { status: 'DISABLED' } })
    await processAIAnalysis(run._id, { generate })
    expect(generate).not.toHaveBeenCalled()
  })
  it('keeps the audit completed when AI fails and bounds exponential retries', async () => {
    const { run } = await setup()
    const generate = vi.fn().mockRejectedValue(new AIError('AI_RATE_LIMITED', 'Temporarily limited.', { retryable: true, retryAfterMs: 60000 }))
    for (let attempt = 1; attempt <= env.ai.maxRetries + 1; attempt++) {
      await processAIAnalysis(run._id, { generate })
      const saved = await AuditRun.findById(run._id).lean()
      expect(saved.status).toBe('COMPLETED')
      expect(saved.ai.attemptCount).toBe(attempt)
      if (attempt <= env.ai.maxRetries) {
        expect(saved.ai.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(59000)
        await processAIAnalysis(run._id, { generate })
        expect(generate).toHaveBeenCalledTimes(attempt)
        await AuditRun.updateOne({ _id: run._id }, { $set: { 'ai.nextAttemptAt': new Date(0) } })
      }
    }
    expect((await AuditRun.findById(run._id)).ai.status).toBe('FAILED')
    await processAIAnalysis(run._id, { generate })
    expect(generate).toHaveBeenCalledTimes(env.ai.maxRetries + 1)
  })
  it('restricts old results after downgrade and prevents cross-account reads', async () => {
    const { user, run, generate } = await setup()
    await processAIAnalysis(run._id, { generate })
    const other = await account()
    await expect(readAISuggestions(other.user.id, run.websiteId, run._id)).rejects.toMatchObject({ statusCode: 404 })
    await Subscription.updateOne({ userId: user.user.id }, { $set: { plan: 'FREE' } })
    await expect(readAISuggestions(user.user.id, run.websiteId, run._id)).rejects.toMatchObject({ code: 'AI_PLAN_REQUIRED' })
    expect((await AuditRun.findById(run._id)).ai.recommendations).toHaveLength(1)
  })
  it('protects suggestion endpoints and reports missing configuration without exposing keys', async () => {
    const { user, run } = await setup()
    const base = '/api/v1/websites/' + run.websiteId + '/audits/' + run._id + '/suggestions'
    expect((await protectedGet(base, 'invalid')).status).toBe(401)
    expect((await mutation('post', base + '/retry', { token: user.accessToken }).send({})).status).toBe(400)
    const config = { ...env.ai }
    env.ai.apiKey = ''
    try {
      const response = await protectedGet(base, user.accessToken)
      expect(response.status).toBe(503)
      expect(response.body.code).toBe('AI_NOT_CONFIGURED')
      expect(JSON.stringify(response.body)).not.toContain('apiKey')
    } finally { Object.assign(env.ai, config) }
  })
  it('replays durable manual retry receipts and rejects reuse for another audit', async () => {
    const { user, run } = await setup()
    const config = { ...env.ai }
    env.ai.apiKey = 'test-only-no-network'
    try {
      const results = await Promise.all([retryAISuggestions(user.user.id, run.websiteId, run._id, 'retry-key'),
        retryAISuggestions(user.user.id, run.websiteId, run._id, 'retry-key')])
      expect(results[0]).toEqual(results[1])
      await AuditRun.updateOne({ _id: run._id }, { $set: { 'ai.status': 'COMPLETED' } })
      expect(await retryAISuggestions(user.user.id, run.websiteId, run._id, 'retry-key')).toEqual(results[0])
      const second = await AuditRun.create({ ...auditFixture(), userId: user.user.id, websiteId: run.websiteId, runKey: user.user.id + ':other', trigger: 'MANUAL' })
      await expect(retryAISuggestions(user.user.id, run.websiteId, second._id, 'retry-key')).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
    } finally { Object.assign(env.ai, config) }
  })
})
