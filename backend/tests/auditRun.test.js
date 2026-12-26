import mongoose from 'mongoose'
import { beforeEach, describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, protectedGet } from './helpers/auth.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { queueAuditRun, claimAuditRun, failAuditRun } from '../src/services/audit/auditRun.service.js'
import { AuditError } from '../src/services/audit/auditErrors.js'

describe.skipIf(!testMongoUri)('audit run ownership, persistence and atomic claims', () => {
  useTestDatabase()
  beforeEach(async () => { await AuditRun.createIndexes(); await AuditRun.deleteMany({}) })
  const website = (userId) => ({ _id: new mongoose.Types.ObjectId(), userId, status: 'ACTIVE', url: 'https://audit.example/' })

  it('reports the missing website integration without trusting a client-supplied website ID', async () => {
    const user = await account()
    const response = await protectedGet('/api/v1/websites/' + new mongoose.Types.ObjectId() + '/audits/latest', user.accessToken)
    expect(response.status).toBe(503)
    expect(response.body.code).toBe('WEBSITE_MODULE_UNAVAILABLE')
    expect(response.headers['cache-control']).toBe('no-store')
  })
  it('deduplicates matching run keys and rejects a different logical request', async () => {
    const user = await account()
    const site = website(user.user.id)
    const runs = await Promise.all([queueAuditRun(user.user.id, site, { runKey: 'same-run' }),
      queueAuditRun(user.user.id, site, { runKey: 'same-run' })])
    expect(String(runs[0]._id)).toBe(String(runs[1]._id))
    expect(await AuditRun.countDocuments()).toBe(1)
    await expect(queueAuditRun(user.user.id, website(user.user.id), { runKey: 'same-run' })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
  })
  it('rejects another owner and inactive websites before creating a run', async () => {
    const user = await account()
    const other = await account()
    await expect(queueAuditRun(other.user.id, website(user.user.id), { runKey: 'other-owner' })).rejects.toMatchObject({ statusCode: 404 })
    await expect(queueAuditRun(user.user.id, { ...website(user.user.id), status: 'PAUSED' }, { runKey: 'paused' })).rejects.toMatchObject({ code: 'WEBSITE_INACTIVE' })
    expect(await AuditRun.countDocuments()).toBe(0)
  })
  it('allows only one claimant and prevents a different user claiming the run', async () => {
    const user = await account()
    const other = await account()
    const run = await queueAuditRun(user.user.id, website(user.user.id), { runKey: 'claim-race' })
    expect(await claimAuditRun(other.user.id, run._id)).toBeNull()
    const claims = await Promise.all([claimAuditRun(user.user.id, run._id), claimAuditRun(user.user.id, run._id)])
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect(claims.find(Boolean).attemptCount).toBe(1)
    expect(claims.find(Boolean).executionToken).toBeTruthy()
  })
  it('reclaims an expired execution and rejects the stale execution token', async () => {
    const user = await account()
    const run = await queueAuditRun(user.user.id, website(user.user.id), { runKey: 'expired-lease' })
    const old = await claimAuditRun(user.user.id, run._id)
    await AuditRun.updateOne({ _id: run._id }, { $set: { leaseExpiresAt: new Date(0) } })
    const current = await claimAuditRun(user.user.id, run._id)
    expect(current.attemptCount).toBe(2)
    expect(await failAuditRun(old, new AuditError('REQUEST_TIMEOUT', 'The website request timed out', true))).toBe(false)
    expect((await AuditRun.findById(run._id)).status).toBe('RUNNING')
    expect(await failAuditRun(current, new AuditError('ROBOTS_RESTRICTED', 'The website restricts crawling'))).toBe(true)
    expect(await claimAuditRun(user.user.id, run._id)).toBeNull()
  })
  it('sanitizes unexpected failures and never serializes private execution tokens', async () => {
    const user = await account()
    const run = await queueAuditRun(user.user.id, website(user.user.id), { runKey: 'failure' })
    const claimed = await claimAuditRun(user.user.id, run._id)
    await failAuditRun(claimed, new Error('secret-provider-detail'))
    const stored = await AuditRun.findById(run._id).select('+executionToken')
    expect(stored.errorMessage).toBe('The audit could not be completed')
    expect(stored.failureCode).toBe('UNEXPECTED_AUDIT_ERROR')
    expect(JSON.stringify(stored)).not.toContain('secret-provider-detail')
    expect(stored.toJSON()).not.toHaveProperty('executionToken')
  })
})
