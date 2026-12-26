import mongoose from 'mongoose'
import { describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, mutation, protectedGet, testPassword, uniqueEmail } from './helpers/auth.js'
import { User } from '../src/models/User.js'
import { RefreshSession } from '../src/models/RefreshSession.js'
import { login } from '../src/services/auth/auth.service.js'
import { createAdministrator } from '../src/services/admin/admin.service.js'

describe.skipIf(!testMongoUri)('administrator user management', () => {
  useTestDatabase()
  it('paginates and filters users with sanitized records', async () => {
    const admin = await account({ role: 'ADMIN' })
    await account({ name: 'First Target' })
    await account({ name: 'Second Target' })
    const response = await protectedGet('/api/v1/admin/users?page=1&limit=1&role=USER&status=ACTIVE', admin.accessToken)
    expect(response.status).toBe(200)
    expect(response.body.data.users).toHaveLength(1)
    expect(response.body.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 })
    expect(response.body.data.users[0]).not.toHaveProperty('passwordHash')
    const second = await protectedGet('/api/v1/admin/users?page=2&limit=1&role=USER', admin.accessToken)
    expect(second.body.data.users[0].id).not.toBe(response.body.data.users[0].id)
  })
  it('treats search expressions literally rather than as executable regular expressions', async () => {
    const admin = await account({ role: 'ADMIN' })
    const literal = await account({ name: 'Literal .* Name' })
    await account({ name: 'Different Person' })
    const response = await protectedGet('/api/v1/admin/users?search=' + encodeURIComponent('.*'), admin.accessToken)
    expect(response.status).toBe(200)
    expect(response.body.data.users.map((user) => user.id)).toEqual([literal.user.id])
  })
  it.each(['page=0', 'limit=101', 'status=UNKNOWN', 'role=OWNER', 'search=' + 'x'.repeat(255), 'unexpected=true'])(
    'validates listing query %s', async (query) => {
      const admin = await account({ role: 'ADMIN' })
      expect((await protectedGet('/api/v1/admin/users?' + query, admin.accessToken)).status).toBe(400)
    })
  it('returns user details and handles invalid or missing identifiers', async () => {
    const admin = await account({ role: 'ADMIN' })
    const user = await account()
    const response = await protectedGet('/api/v1/admin/users/' + user.user.id, admin.accessToken)
    expect(response.status).toBe(200)
    expect(response.body.data.user.email).toBe(user.user.email)
    expect((await protectedGet('/api/v1/admin/users/invalid', admin.accessToken)).status).toBe(400)
    expect((await protectedGet('/api/v1/admin/users/' + new mongoose.Types.ObjectId(), admin.accessToken)).status).toBe(404)
  })
  it('denies regular-user access', async () => {
    const user = await account()
    expect((await protectedGet('/api/v1/admin/users', user.accessToken)).status).toBe(403)
  })
  it('disables users, invalidates sessions and clears outstanding resets', async () => {
    const admin = await account({ role: 'ADMIN' })
    const user = await account()
    await User.updateOne({ _id: user.user.id }, { $set: { passwordReset: { tokenHash: 'test-hash', expiresAt: new Date(Date.now() + 60000) } } })
    const response = await mutation('patch', '/api/v1/admin/users/' + user.user.id + '/status', { token: admin.accessToken }).send({ status: 'DISABLED' })
    expect(response.status).toBe(200)
    expect(response.body.data.user.status).toBe('DISABLED')
    const stored = await User.findById(user.user.id).select('+passwordReset')
    expect(stored.authVersion).toBe(1)
    expect(stored.disabledAt).toBeInstanceOf(Date)
    expect(stored.passwordReset).toBeUndefined()
    expect((await RefreshSession.findById(user.sessionId)).revokedAt).toBeInstanceOf(Date)
    expect((await protectedGet('/api/v1/auth/me', user.accessToken)).body.code).toBe('ACCOUNT_DISABLED')
    await expect(login({ email: user.user.email, password: testPassword })).rejects.toMatchObject({ code: 'ACCOUNT_DISABLED' })
  })
  it('makes identical status changes idempotent', async () => {
    const admin = await account({ role: 'ADMIN' })
    const user = await account()
    const path = '/api/v1/admin/users/' + user.user.id + '/status'
    await mutation('patch', path, { token: admin.accessToken }).send({ status: 'DISABLED' })
    await mutation('patch', path, { token: admin.accessToken }).send({ status: 'DISABLED' })
    expect((await User.findById(user.user.id)).authVersion).toBe(1)
  })
  it('reactivates accounts without restoring old sessions', async () => {
    const admin = await account({ role: 'ADMIN' })
    const user = await account()
    const path = '/api/v1/admin/users/' + user.user.id + '/status'
    await mutation('patch', path, { token: admin.accessToken }).send({ status: 'DISABLED' })
    const enabled = await mutation('patch', path, { token: admin.accessToken }).send({ status: 'ACTIVE' })
    expect(enabled.status).toBe(200)
    expect((await User.findById(user.user.id)).disabledAt).toBeUndefined()
    expect((await protectedGet('/api/v1/auth/me', user.accessToken)).status).toBe(401)
    expect((await RefreshSession.findById(user.sessionId)).revokedAt).toBeInstanceOf(Date)
    const later = await login({ email: user.user.email, password: testPassword })
    expect((await protectedGet('/api/v1/auth/me', later.accessToken)).status).toBe(200)
  })
  it('rejects self-management and changes to any administrative account', async () => {
    const admin = await account({ role: 'ADMIN' })
    const second = await account({ role: 'ADMIN' })
    for (const userId of [admin.user.id, second.user.id]) {
      expect((await mutation('patch', '/api/v1/admin/users/' + userId + '/status', { token: admin.accessToken }).send({ status: 'DISABLED' })).status).toBe(403)
    }
  })
  it('creates administrators only from explicitly supplied validated credentials', async () => {
    const input = { name: 'Explicit Administrator', email: uniqueEmail(), password: testPassword }
    const user = await createAdministrator(input)
    expect(user.role).toBe('ADMIN')
    expect(user.status).toBe('ACTIVE')
    expect(user).not.toHaveProperty('passwordHash')
    await expect(createAdministrator(input)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('never promotes an existing USER during administrator initialization', async () => {
    const user = await account()
    await expect(createAdministrator({ name: 'Administrator', email: user.user.email, password: testPassword }))
      .rejects.toMatchObject({ statusCode: 409 })
    expect((await User.findById(user.user.id)).role).toBe('USER')
  })
})
