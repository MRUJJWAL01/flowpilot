import mongoose from 'mongoose'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, api, protectedGet } from './helpers/auth.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { ApiError } from '../src/utils/ApiError.js'
import { assertAuditWebsiteOwner } from '../src/services/audit/websiteAccess.service.js'

vi.mock('../src/services/audit/websiteAccess.service.js', () => ({ assertAuditWebsiteOwner: vi.fn() }))
describe.skipIf(!testMongoUri)('owner-scoped audit read HTTP contract', () => {
  useTestDatabase()
  beforeEach(async () => { await AuditRun.createIndexes(); await AuditRun.deleteMany({}); vi.clearAllMocks() })
  const owned = (user, websiteId) => {
    assertAuditWebsiteOwner.mockImplementation(async (userId, id) => {
      if (userId !== user.user.id || id !== String(websiteId)) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
      return { _id: websiteId, userId }
    })
  }
  const record = async (user, websiteId, key) => AuditRun.create({ userId: user.user.id, websiteId, trigger: 'MANUAL',
    runKey: user.user.id + ':' + key, status: 'FAILED', executionToken: 'private-token' })

  it('requires authentication and validates identifiers and query inputs', async () => {
    expect((await api.get('/api/v1/websites/' + 'a'.repeat(24) + '/audits')).status).toBe(401)
    const user = await account()
    expect((await protectedGet('/api/v1/websites/not-an-id/audits', user.accessToken)).status).toBe(400)
    expect((await protectedGet('/api/v1/websites/' + 'a'.repeat(24) + '/audits?limit=101', user.accessToken)).status).toBe(400)
    expect((await protectedGet('/api/v1/websites/' + 'a'.repeat(24) + '/audits?userId=other', user.accessToken)).status).toBe(400)
    expect(assertAuditWebsiteOwner).not.toHaveBeenCalled()
  })
  it('returns empty history and latest audit without inventing a score', async () => {
    const user = await account()
    const websiteId = new mongoose.Types.ObjectId()
    owned(user, websiteId)
    const base = '/api/v1/websites/' + websiteId + '/audits'
    const history = await protectedGet(base, user.accessToken)
    expect(history.status).toBe(200)
    expect(history.headers['cache-control']).toBe('no-store')
    expect(history.body.data.audits).toEqual([])
    expect(history.body.meta).toMatchObject({ page: 1, limit: 20, total: 0, totalPages: 0 })
    expect((await protectedGet(base + '/latest', user.accessToken)).body.data.audit).toBeNull()
  })
  it('paginates deterministically and returns one owned report without private execution fields', async () => {
    const user = await account()
    const websiteId = new mongoose.Types.ObjectId()
    owned(user, websiteId)
    const first = await record(user, websiteId, 'first')
    const second = await record(user, websiteId, 'second')
    const base = '/api/v1/websites/' + websiteId + '/audits'
    const page = await protectedGet(base + '?page=1&limit=1', user.accessToken)
    expect(page.body.data.audits).toHaveLength(1)
    expect(page.body.data.audits[0].id).toBe(String(second._id))
    expect(page.body.meta.totalPages).toBe(2)
    const details = await protectedGet(base + '/' + first._id, user.accessToken)
    expect(details.status).toBe(200)
    expect(details.body.data.audit.overallScore).toBeNull()
    expect(JSON.stringify(details.body)).not.toContain('private-token')
    expect(details.body.data.audit).not.toHaveProperty('executionToken')
    expect((await protectedGet(base + '/latest', user.accessToken)).body.data.audit.id).toBe(String(second._id))
  })
  it('rejects another account and cannot read an audit belonging to another website', async () => {
    const owner = await account()
    const other = await account()
    const websiteId = new mongoose.Types.ObjectId()
    owned(owner, websiteId)
    const run = await record(owner, websiteId, 'owned')
    const base = '/api/v1/websites/' + websiteId + '/audits'
    for (const suffix of ['', '/latest', '/' + run._id]) {
      expect((await protectedGet(base + suffix, other.accessToken)).status).toBe(404)
    }
    const otherSite = new mongoose.Types.ObjectId()
    owned(owner, otherSite)
    expect((await protectedGet('/api/v1/websites/' + otherSite + '/audits/' + run._id, owner.accessToken)).status).toBe(404)
  })
})
