import { describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { api, mutation, protectedGet, cookieToken, testPassword, uniqueEmail } from './helpers/auth.js'
import { User } from '../src/models/User.js'
import { RefreshSession } from '../src/models/RefreshSession.js'
import { verifyAccessToken } from '../src/services/auth/token.service.js'

describe.skipIf(!testMongoUri)('public authentication HTTP contract', () => {
  useTestDatabase()
  const input = () => ({ name: 'Test User', email: uniqueEmail(), password: testPassword })

  it('registers without a request key and sends refresh credentials only in the cookie', async () => {
    const credentials = input()
    const response = await mutation('post', '/api/v1/auth/register').send({
      ...credentials, name: '  Test User  ', email: credentials.email.toUpperCase(),
    })
    expect(response.status).toBe(201)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(Object.keys(response.body.data).sort()).toEqual(['accessToken', 'expiresIn', 'user'])
    expect(response.body.data.user).toMatchObject({ name: 'Test User', email: credentials.email, role: 'USER', status: 'ACTIVE' })
    expect(Object.keys(response.body.data.user).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role', 'status'])
    expect(response.body.data.expiresIn).toBe(900)
    const refresh = cookieToken(response)
    expect(refresh).toBeTruthy()
    expect(JSON.stringify(response.body)).not.toContain(refresh)
    expect(JSON.stringify(response.body)).not.toContain(credentials.password)
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly')
    expect(response.headers['set-cookie'][0]).toContain('Path=/api/v1/auth')
    expect((await protectedGet('/api/v1/auth/me', response.body.data.accessToken)).status).toBe(200)
  })

  it.each([
    ['name', { name: ' ' }],
    ['email', { email: 'invalid-email' }],
    ['password', { password: 'short' }],
    ['password', { password: '\u00e9'.repeat(37) }],
    ['role', { role: 'ADMIN' }],
    ['status', { status: 'ACTIVE' }],
    ['authVersion', { authVersion: 99 }],
  ])('rejects invalid or privileged registration field %s', async (field, change) => {
    const response = await mutation('post', '/api/v1/auth/register').send({ ...input(), ...change })
    expect(response.status).toBe(400)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors.length).toBeGreaterThan(0)
    if (['name', 'email', 'password'].includes(field)) expect(response.body.errors[0].field).toBe('body.' + field)
    expect(await User.countDocuments()).toBe(0)
  })

  it('requires CSRF verification for registration and login', async () => {
    for (const path of ['register', 'login']) {
      const response = await api.post('/api/v1/auth/' + path).send(input())
      expect(response.status).toBe(403)
      expect(response.body.code).toBe('CSRF_VALIDATION_FAILED')
      expect(response.headers['cache-control']).toBe('no-store')
    }
    expect(await User.countDocuments()).toBe(0)
  })

  it('returns 409 for a repeated registration and stores one account and session', async () => {
    const credentials = input()
    const first = await mutation('post', '/api/v1/auth/register').send(credentials)
    const repeated = await mutation('post', '/api/v1/auth/register').send(credentials)
    expect(first.status).toBe(201)
    expect(repeated.status).toBe(409)
    expect(repeated.body.code).toBe('EMAIL_ALREADY_REGISTERED')
    expect(await User.countDocuments()).toBe(1)
    expect(await RefreshSession.countDocuments()).toBe(1)
  })

  it('enforces uniqueness across concurrent HTTP registrations', async () => {
    const credentials = input()
    const responses = await Promise.all([
      mutation('post', '/api/v1/auth/register').send(credentials),
      mutation('post', '/api/v1/auth/register').send(credentials),
    ])
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409])
    expect(await User.countDocuments()).toBe(1)
    expect(await RefreshSession.countDocuments()).toBe(1)
  })

  it('creates independent sessions for explicit login repetitions', async () => {
    const credentials = input()
    await mutation('post', '/api/v1/auth/register').send(credentials)
    const body = { email: credentials.email, password: credentials.password }
    const first = await mutation('post', '/api/v1/auth/login').send(body)
    const repeated = await mutation('post', '/api/v1/auth/login').send(body)
    expect(first.status).toBe(200)
    expect(repeated.status).toBe(200)
    expect(Object.keys(first.body.data).sort()).toEqual(['accessToken', 'expiresIn', 'user'])
    expect(verifyAccessToken(first.body.data.accessToken).sid).not.toBe(verifyAccessToken(repeated.body.data.accessToken).sid)
    expect(cookieToken(first)).not.toBe(cookieToken(repeated))
    expect(await RefreshSession.countDocuments()).toBe(3)
  })

  it('uses generic login failures and rejects disabled accounts', async () => {
    const credentials = input()
    await mutation('post', '/api/v1/auth/register').send(credentials)
    const wrong = await mutation('post', '/api/v1/auth/login').send({ email: credentials.email, password: 'wrong-password' })
    const missing = await mutation('post', '/api/v1/auth/login').send({ email: uniqueEmail(), password: 'wrong-password' })
    expect(wrong.status).toBe(401)
    expect(missing.status).toBe(401)
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS')
    expect(wrong.body.message).toBe(missing.body.message)
    await User.updateOne({ email: credentials.email }, { $set: { status: 'DISABLED' } })
    const disabled = await mutation('post', '/api/v1/auth/login').send({ email: credentials.email, password: credentials.password })
    expect(disabled.status).toBe(403)
    expect(disabled.body.code).toBe('ACCOUNT_DISABLED')
  })

  it('allows login to recover after account creation succeeds but session creation fails', async () => {
    const credentials = input()
    vi.spyOn(RefreshSession, 'create').mockRejectedValueOnce(new Error('test-only session failure'))
    const response = await mutation('post', '/api/v1/auth/register').send(credentials)
    expect(response.status).toBe(503)
    expect(response.body.code).toBe('REGISTRATION_SESSION_FAILED')
    expect(response.headers['set-cookie']).toBeUndefined()
    expect(await User.countDocuments()).toBe(1)
    const recovered = await mutation('post', '/api/v1/auth/login').send({ email: credentials.email, password: credentials.password })
    expect(recovered.status).toBe(200)
    expect(cookieToken(recovered)).toBeTruthy()
  })
})
