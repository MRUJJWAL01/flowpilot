import mongoose from 'mongoose'
import { beforeEach, describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, protectedGet } from './helpers/auth.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { Subscription } from '../src/models/Subscription.js'
import { auditFixture } from './fixtures/ai-audit.js'

describe.skipIf(!testMongoUri)('dashboard ownership and administrative summary', () => {
  useTestDatabase()
  beforeEach(async () => { await AuditRun.createIndexes(); await AuditRun.deleteMany({}) })
  it('reports actual owner counts and averages only the latest completed score per website', async () => {
    const owner = await account()
    const other = await account()
    const site = new mongoose.Types.ObjectId()
    const second = new mongoose.Types.ObjectId()
    const create = (userId, websiteId, key, score, status, time) => AuditRun.create({ ...auditFixture(), userId, websiteId,
      runKey: userId + ':' + key, trigger: 'MANUAL', status, overallScore: score, completedAt: new Date(time) })
    await create(owner.user.id, site, 'old', 10, 'COMPLETED', 1000)
    await create(owner.user.id, site, 'new', 80, 'COMPLETED', 2000)
    await create(owner.user.id, second, 'second', 60, 'COMPLETED', 3000)
    await create(owner.user.id, second, 'failed', undefined, 'FAILED', 4000)
    await create(owner.user.id, site, 'queued', undefined, 'QUEUED', 5000)
    await create(other.user.id, new mongoose.Types.ObjectId(), 'outsider', 100, 'COMPLETED', 6000)
    const response = await protectedGet('/api/v1/dashboard/summary', owner.accessToken)
    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.data.summary.audits).toEqual({ total: 5, completed: 3, failed: 1, queued: 1, running: 0 })
    expect(response.body.data.summary.averageLatestScore).toBe(70)
    expect(response.body.data.summary.websites).toEqual({ total: 0, active: 0, paused: 0 })
    expect(response.body.data.summary.usage.current).toBe(0)
    expect(response.body.data.summary.ai).toMatchObject({ eligible: false, recommendations: null })
    expect(response.body.data.summary.latestScores).toHaveLength(2)
    expect((await protectedGet('/api/v1/dashboard/summary?userId=' + other.user.id, owner.accessToken)).status).toBe(400)
  })
  it('returns meaningful empty states and enforces administrator authorization', async () => {
    const user = await account()
    const summary = await protectedGet('/api/v1/dashboard/summary', user.accessToken)
    expect(summary.body.data.summary.averageLatestScore).toBeNull()
    expect(summary.body.data.summary.recent).toEqual([])
    expect((await protectedGet('/api/v1/admin/dashboard', user.accessToken)).status).toBe(403)
    const admin = await account({ role: 'ADMIN' })
    const response = await protectedGet('/api/v1/admin/dashboard', admin.accessToken)
    expect(response.status).toBe(200)
    expect(response.body.data.summary.users).toEqual({ total: 2, active: 2, disabled: 0 })
    expect(response.body.data.summary.plans).toEqual({ FREE: 2, PRO: 0, BUSINESS: 0 })
    expect(response.body.data.summary.websites).toBe(0)
  })
  it('filters administrative accounts by effective plan and returns only safe account data', async () => {
    const admin = await account({ role: 'ADMIN' })
    const pro = await account()
    const expired = await account()
    await Subscription.create({ userId: pro.user.id, plan: 'PRO', currentPeriodEnd: new Date(Date.now() + 86400000) })
    await Subscription.create({ userId: expired.user.id, plan: 'BUSINESS', currentPeriodEnd: new Date(0) })
    const response = await protectedGet('/api/v1/admin/users?plan=PRO&limit=1', admin.accessToken)
    expect(response.status).toBe(200)
    expect(response.body.data.users).toHaveLength(1)
    expect(response.body.data.users[0]).toMatchObject({ id: pro.user.id, plan: 'PRO', websiteCount: 0 })
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|passwordReset|authVersion|currentTokenHash/)
    const free = await protectedGet('/api/v1/admin/users?plan=FREE', admin.accessToken)
    expect(free.body.data.users.map((value) => value.id)).toContain(expired.user.id)
    expect((await protectedGet('/api/v1/admin/users?plan=UNKNOWN', admin.accessToken)).status).toBe(400)
  })
})
