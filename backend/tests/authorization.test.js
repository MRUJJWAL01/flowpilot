import { describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, api, mutation, protectedGet } from './helpers/auth.js'
import { User } from '../src/models/User.js'
import { RefreshSession } from '../src/models/RefreshSession.js'
import { issueAccessToken } from '../src/services/auth/token.service.js'

describe.skipIf(!testMongoUri)('live account and session authorization', () => {
  useTestDatabase()
  it('requires a bearer token', async () => {
    const response = await api.get('/api/v1/auth/me')
    expect(response.status).toBe(401)
    expect(response.body.code).toBe('AUTH_REQUIRED')
  })
  it('rejects invalid bearer header syntax and malformed tokens', async () => {
    expect((await api.get('/api/v1/auth/me').set('Authorization', 'Basic credentials')).status).toBe(401)
    expect((await protectedGet('/api/v1/auth/me', 'invalid')).status).toBe(401)
  })
  it('rejects an expired access token', async () => {
    const initial = await account()
    const token = issueAccessToken({ userId: initial.user.id, sessionId: initial.sessionId, authVersion: 0,
      issuedAt: new Date(Date.now() - 3600000) })
    expect((await protectedGet('/api/v1/auth/me', token)).body.code).toBe('ACCESS_TOKEN_EXPIRED')
  })
  it('rejects refresh tokens in the access-token header', async () => {
    const initial = await account()
    expect((await protectedGet('/api/v1/auth/me', initial.refreshToken)).body.code).toBe('INVALID_ACCESS_TOKEN')
  })
  it('returns only the public user representation', async () => {
    const initial = await account()
    const response = await protectedGet('/api/v1/auth/me', initial.accessToken)
    expect(response.status).toBe(200)
    expect(Object.keys(response.body.data.user).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role', 'status'])
    expect(response.headers['cache-control']).toBe('no-store')
  })
  it('enforces revocation immediately for existing access tokens', async () => {
    const initial = await account()
    await RefreshSession.updateOne({ _id: initial.sessionId }, { $set: { revokedAt: new Date() } })
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).status).toBe(401)
  })
  it('enforces disabled account status on every request', async () => {
    const initial = await account()
    await User.updateOne({ _id: initial.user.id }, { $set: { status: 'DISABLED' } })
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).body.code).toBe('ACCOUNT_DISABLED')
  })
  it('loads administrator privileges from current database state', async () => {
    const initial = await account()
    expect((await protectedGet('/api/v1/admin/users', initial.accessToken)).status).toBe(403)
    await User.updateOne({ _id: initial.user.id }, { $set: { role: 'ADMIN' } })
    expect((await protectedGet('/api/v1/admin/users', initial.accessToken)).status).toBe(200)
  })
  it('updates only the current user name', async () => {
    const initial = await account()
    const response = await mutation('patch', '/api/v1/users/me', { token: initial.accessToken }).send({ name: '  Updated Name  ' })
    expect(response.status).toBe(200)
    expect(response.body.data.user.name).toBe('Updated Name')
  })
  it.each([{}, { role: 'ADMIN' }, { status: 'DISABLED' }, { authVersion: 7 }, { email: 'another@example.test' }])(
    'rejects empty and prohibited profile updates %j', async (body) => {
      const initial = await account()
      expect((await mutation('patch', '/api/v1/users/me', { token: initial.accessToken }).send(body)).status).toBe(400)
    })
})
