import { describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, mutation, protectedGet, cookieToken } from './helpers/auth.js'
import { RefreshSession } from '../src/models/RefreshSession.js'
import { User } from '../src/models/User.js'
import { hashToken } from '../src/utils/crypto.js'
import { rotateSession } from '../src/services/auth/session.service.js'
import { issueRefreshToken } from '../src/services/auth/token.service.js'

describe.skipIf(!testMongoUri)('persistent sessions and atomic rotation', () => {
  useTestDatabase()
  it('stores only a refresh hash and a TTL index with absolute expiry', async () => {
    const initial = await account()
    const stored = await RefreshSession.findById(initial.sessionId).select('+currentTokenHash').lean()
    expect(stored.currentTokenHash).toBe(hashToken(initial.refreshToken))
    expect(JSON.stringify(stored)).not.toContain(initial.refreshToken)
    const indexes = await RefreshSession.collection.indexes()
    expect(indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0)).toBe(true)
  })
  it('rotates the token and preserves the original session lifetime', async () => {
    const initial = await account()
    const response = await mutation('post', '/api/v1/auth/refresh', { cookie: initial.refreshToken }).send({})
    expect(response.status).toBe(200)
    expect(response.body.data.accessToken).toBeTruthy()
    expect(response.body.data.refreshToken).toBeUndefined()
    expect(cookieToken(response)).not.toBe(initial.refreshToken)
    expect(response.headers['cache-control']).toBe('no-store')
    const stored = await RefreshSession.findById(initial.sessionId)
    expect(stored.rotationCounter).toBe(1)
    expect(stored.expiresAt.getTime()).toBe(initial.expiresAt.getTime())
  })
  it('sets host-only HttpOnly cookies with the required path and SameSite policy', async () => {
    const initial = await account()
    const response = await mutation('post', '/api/v1/auth/refresh', { cookie: initial.refreshToken }).send({})
    const cookie = response.headers['set-cookie'][0]
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Path=/api/v1/auth')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).not.toContain('Domain=')
    expect(cookie).not.toContain('Secure')
  })
  it('detects a stale signed token and revokes the entire session family', async () => {
    const initial = await account()
    const first = await mutation('post', '/api/v1/auth/refresh', { cookie: initial.refreshToken }).send({})
    const replay = await mutation('post', '/api/v1/auth/refresh', { cookie: initial.refreshToken }).send({})
    expect(replay.status).toBe(401)
    expect(replay.body.code).toBe('TOKEN_REUSE_DETECTED')
    expect(replay.headers['set-cookie'][0]).toContain('Expires=Thu, 01 Jan 1970')
    const replacement = await mutation('post', '/api/v1/auth/refresh', { cookie: cookieToken(first) }).send({})
    expect(replacement.status).toBe(401)
    expect((await protectedGet('/api/v1/auth/me', first.body.data.accessToken)).status).toBe(401)
    expect((await RefreshSession.findById(initial.sessionId)).revokeReason).toBe('TOKEN_REUSE')
  })
  it('allows at most one concurrent compare-and-set rotation and fails closed on reuse', async () => {
    const initial = await account()
    const results = await Promise.allSettled([rotateSession(initial.refreshToken), rotateSession(initial.refreshToken)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const stored = await RefreshSession.findById(initial.sessionId)
    expect(stored.rotationCounter).toBe(1)
    expect(stored.revokedAt).toBeInstanceOf(Date)
  })
  it('does not revoke any session for malformed or forged tokens', async () => {
    const initial = await account()
    const response = await mutation('post', '/api/v1/auth/refresh', { cookie: 'forged-token' }).send({})
    expect(response.status).toBe(401)
    expect((await RefreshSession.findById(initial.sessionId)).revokedAt).toBeNull()
  })
  it('does not revoke an unrelated session for a signed identity mismatch', async () => {
    const first = await account()
    const second = await account()
    const mismatch = issueRefreshToken({ userId: first.user.id, sessionId: second.sessionId,
      authVersion: 0, expiresAt: first.expiresAt })
    await expect(rotateSession(mismatch)).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN' })
    expect((await RefreshSession.findById(second.sessionId)).revokedAt).toBeNull()
  })
  it('rejects a missing refresh cookie', async () => {
    expect((await mutation('post', '/api/v1/auth/refresh').send({})).status).toBe(401)
  })
  it('rejects a revoked session', async () => {
    const initial = await account()
    await RefreshSession.updateOne({ _id: initial.sessionId }, { $set: { revokedAt: new Date() } })
    await expect(rotateSession(initial.refreshToken)).rejects.toMatchObject({ code: 'SESSION_REVOKED' })
  })
  it('rejects expired sessions even before TTL cleanup', async () => {
    const initial = await account()
    await RefreshSession.updateOne({ _id: initial.sessionId }, { $set: { expiresAt: new Date(Date.now() - 1) } })
    await expect(rotateSession(initial.refreshToken)).rejects.toMatchObject({ statusCode: 401 })
  })
  it('rejects stale authVersion and disabled accounts', async () => {
    const initial = await account()
    await User.updateOne({ _id: initial.user.id }, { $inc: { authVersion: 1 } })
    await expect(rotateSession(initial.refreshToken)).rejects.toMatchObject({ code: 'SESSION_REVOKED' })
    await User.updateOne({ _id: initial.user.id }, { $set: { status: 'DISABLED' } })
    await expect(rotateSession(initial.refreshToken)).rejects.toMatchObject({ code: 'ACCOUNT_DISABLED' })
  })
  it('revokes the current session, clears its cookie and makes repeated logout safe', async () => {
    const initial = await account()
    const logout = await mutation('post', '/api/v1/auth/logout', { cookie: initial.refreshToken }).send({})
    expect(logout.status).toBe(200)
    expect(logout.headers['set-cookie'][0]).toContain('Expires=Thu, 01 Jan 1970')
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).status).toBe(401)
    expect((await mutation('post', '/api/v1/auth/logout', { cookie: initial.refreshToken }).send({})).status).toBe(200)
    expect((await mutation('post', '/api/v1/auth/logout').send({})).status).toBe(200)
  })
  it('uses a verified access token for logout when no cookie is present', async () => {
    const initial = await account()
    expect((await mutation('post', '/api/v1/auth/logout', { token: initial.accessToken }).send({})).status).toBe(200)
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).status).toBe(401)
  })
  it('keeps independent sessions valid after current-session logout', async () => {
    const initial = await account()
    const { login } = await import('../src/services/auth/auth.service.js')
    const { testPassword } = await import('./helpers/auth.js')
    const second = await login({ email: initial.user.email, password: testPassword })
    await mutation('post', '/api/v1/auth/logout', { cookie: initial.refreshToken }).send({})
    expect((await protectedGet('/api/v1/auth/me', second.accessToken)).status).toBe(200)
  })
  it('logout-all invalidates older sessions without revoking a subsequent login', async () => {
    const initial = await account()
    const { login } = await import('../src/services/auth/auth.service.js')
    const { testPassword } = await import('./helpers/auth.js')
    const second = await login({ email: initial.user.email, password: testPassword })
    expect((await mutation('post', '/api/v1/auth/logout-all', { token: initial.accessToken }).send({})).status).toBe(200)
    expect((await protectedGet('/api/v1/auth/me', second.accessToken)).status).toBe(401)
    const later = await login({ email: initial.user.email, password: testPassword })
    expect((await protectedGet('/api/v1/auth/me', later.accessToken)).status).toBe(200)
  })
})
