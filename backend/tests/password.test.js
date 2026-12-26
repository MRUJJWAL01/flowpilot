import { describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, mutation, protectedGet, testPassword, uniqueEmail } from './helpers/auth.js'
import { User } from '../src/models/User.js'
import { RefreshSession } from '../src/models/RefreshSession.js'
import { emailProvider } from '../src/providers/email/email.provider.js'
import { forgotPassword, resetPassword, logoutAll } from '../src/services/auth/recovery.service.js'
import { login } from '../src/services/auth/auth.service.js'
import { hashToken } from '../src/utils/crypto.js'
import { revokeOlderSessions } from '../src/services/auth/session.service.js'

async function recoveryToken(user) {
  let link
  vi.spyOn(emailProvider, 'sendPasswordResetEmail').mockImplementation(async ({ resetUrl }) => { link = resetUrl })
  await forgotPassword(user.email)
  return new URLSearchParams(new URL(link).hash.slice(1)).get('token')
}

describe.skipIf(!testMongoUri)('password recovery and version invalidation', () => {
  useTestDatabase()
  it('returns identical generic recovery responses for present and absent accounts', async () => {
    const initial = await account()
    vi.spyOn(emailProvider, 'sendPasswordResetEmail').mockResolvedValue()
    const known = await mutation('post', '/api/v1/auth/forgot-password').send({ email: initial.user.email })
    const absent = await mutation('post', '/api/v1/auth/forgot-password').send({ email: uniqueEmail() })
    expect(known.status).toBe(200)
    expect(known.body).toEqual(absent.body)
    expect(known.body).not.toHaveProperty('token')
  })
  it('stores only a reset hash and builds links from trusted configuration', async () => {
    const initial = await account()
    const token = await recoveryToken(initial.user)
    const stored = await User.findById(initial.user.id).select('+passwordReset +passwordReset.tokenHash +passwordReset.expiresAt').lean()
    expect(stored.passwordReset.tokenHash).toBe(hashToken(token))
    expect(stored.passwordReset.expiresAt.getTime() - Date.now()).toBeGreaterThan(14 * 60000)
    expect(JSON.stringify(stored)).not.toContain(token)
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).body.data.user.passwordReset).toBeUndefined()
  })
  it('never sends recovery links for disabled accounts', async () => {
    const initial = await account()
    const send = vi.spyOn(emailProvider, 'sendPasswordResetEmail').mockResolvedValue()
    await User.updateOne({ _id: initial.user.id }, { $set: { status: 'DISABLED' } })
    await forgotPassword(initial.user.email)
    expect(send).not.toHaveBeenCalled()
  })
  it('keeps the public response generic when the provider fails', async () => {
    const initial = await account()
    vi.spyOn(emailProvider, 'sendPasswordResetEmail').mockRejectedValue(new Error('test provider unavailable'))
    const response = await mutation('post', '/api/v1/auth/forgot-password').send({ email: initial.user.email })
    expect(response.status).toBe(200)
    expect(response.body.message).toContain('If the account exists')
  })
  it('replaces older reset credentials', async () => {
    const initial = await account()
    const first = await recoveryToken(initial.user)
    const second = await recoveryToken(initial.user)
    expect(second).not.toBe(first)
    await expect(resetPassword({ token: first, password: 'replacement-password' })).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' })
  })
  it('changes the password once and invalidates old access/refresh tokens', async () => {
    const initial = await account()
    const token = await recoveryToken(initial.user)
    const response = await mutation('post', '/api/v1/auth/reset-password').send({ token, password: 'replacement-password' })
    expect(response.status).toBe(200)
    expect(response.body.data.accessToken).toBeUndefined()
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).status).toBe(401)
    expect((await mutation('post', '/api/v1/auth/refresh', { cookie: initial.refreshToken }).send({})).status).toBe(401)
    await expect(login({ email: initial.user.email, password: testPassword })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    expect((await login({ email: initial.user.email, password: 'replacement-password' })).accessToken).toBeTruthy()
    await expect(resetPassword({ token, password: 'another-password' })).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' })
    const stored = await User.findById(initial.user.id).select('+passwordReset')
    expect(stored.passwordReset).toBeUndefined()
    expect(stored.authVersion).toBe(1)
    expect(stored.passwordChangedAt).toBeInstanceOf(Date)
  })
  it('does not consume expired reset credentials', async () => {
    const initial = await account()
    const token = await recoveryToken(initial.user)
    await User.updateOne({ _id: initial.user.id }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 1) } })
    await expect(resetPassword({ token, password: 'replacement-password' })).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' })
  })
  it('rejects invalid reset credentials', async () => {
    await expect(resetPassword({ token: 'a'.repeat(64), password: 'replacement-password' })).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' })
  })
  it('allows only one concurrent reset to consume the same credential', async () => {
    const initial = await account()
    const token = await recoveryToken(initial.user)
    const results = await Promise.allSettled([
      resetPassword({ token, password: 'replacement-one' }),
      resetPassword({ token, password: 'replacement-two' }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    expect((await User.findById(initial.user.id)).authVersion).toBe(1)
  })
  it('checks the current password and rejects unchanged passwords', async () => {
    const initial = await account()
    const wrong = await mutation('post', '/api/v1/auth/change-password', { token: initial.accessToken })
      .send({ currentPassword: 'wrong-password', newPassword: 'replacement-password' })
    expect(wrong.body.code).toBe('INVALID_CURRENT_PASSWORD')
    const unchanged = await mutation('post', '/api/v1/auth/change-password', { token: initial.accessToken })
      .send({ currentPassword: testPassword, newPassword: testPassword })
    expect(unchanged.body.code).toBe('PASSWORD_UNCHANGED')
  })
  it('changes the password only for the authenticated user and requires login again', async () => {
    const initial = await account()
    await recoveryToken(initial.user)
    const response = await mutation('post', '/api/v1/auth/change-password', { token: initial.accessToken })
      .send({ currentPassword: testPassword, newPassword: 'replacement-password' })
    expect(response.status).toBe(200)
    expect(response.headers['set-cookie'][0]).toContain('Expires=Thu, 01 Jan 1970')
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).status).toBe(401)
    const stored = await User.findById(initial.user.id).select('+passwordReset')
    expect(stored.passwordReset).toBeUndefined()
  })
  it('does not let two stale password changes succeed', async () => {
    const initial = await account()
    const results = await Promise.all([
      mutation('post', '/api/v1/auth/change-password', { token: initial.accessToken })
        .send({ currentPassword: testPassword, newPassword: 'replacement-one' }),
      mutation('post', '/api/v1/auth/change-password', { token: initial.accessToken })
        .send({ currentPassword: testPassword, newPassword: 'replacement-two' }),
    ])
    expect(results.filter((result) => result.status === 200)).toHaveLength(1)
    expect((await User.findById(initial.user.id)).authVersion).toBe(1)
  })
  it('keeps version-based invalidation effective if session cleanup fails', async () => {
    const initial = await account()
    vi.spyOn(RefreshSession, 'updateMany').mockRejectedValueOnce(new Error('test cleanup failure'))
    await logoutAll({ userId: initial.user.id, authVersion: 0 })
    expect((await protectedGet('/api/v1/auth/me', initial.accessToken)).status).toBe(401)
  })
  it('does not revoke newer sessions during delayed old-version cleanup', async () => {
    const initial = await account()
    await User.updateOne({ _id: initial.user.id }, { $inc: { authVersion: 1 } })
    const later = await login({ email: initial.user.email, password: testPassword })
    await revokeOlderSessions(initial.user.id, 1, 'TEST_OLD_CLEANUP')
    expect((await RefreshSession.findById(later.sessionId)).revokedAt).toBeNull()
    expect((await protectedGet('/api/v1/auth/me', later.accessToken)).status).toBe(200)
  })
})
