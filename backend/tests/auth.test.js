import { describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { uniqueEmail, testPassword } from './helpers/auth.js'
import { register, login } from '../src/services/auth/auth.service.js'
import { User } from '../src/models/User.js'
import { RefreshSession } from '../src/models/RefreshSession.js'
import { registerSchema } from '../src/validators/auth.validator.js'
import { verifyAccessToken } from '../src/services/auth/token.service.js'

describe.skipIf(!testMongoUri)('registration and login against MongoDB', () => {
  useTestDatabase()
  it('registers a normalized active USER and returns only public user fields', async () => {
    const input = registerSchema.parse({ name: '  李 明  ', email: ' USER@EXAMPLE.TEST ', password: testPassword })
    const result = await register(input)
    expect(result.user).toMatchObject({ name: '李 明', email: 'user@example.test', role: 'USER', status: 'ACTIVE' })
    expect(Object.keys(result.user).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role', 'status'])
    expect(verifyAccessToken(result.accessToken).sub).toBe(result.user.id)
    const user = await User.findById(result.user.id)
    expect(user.passwordHash).toBeUndefined()
    expect(user.toJSON()).not.toHaveProperty('passwordReset')
    const stored = await User.findById(result.user.id).select('+passwordHash')
    expect(stored.passwordHash).not.toBe(testPassword)
    expect(stored.toJSON()).not.toHaveProperty('passwordHash')
  })
  it('rejects duplicate email with HTTP 409 semantics', async () => {
    const input = { name: 'Test User', email: uniqueEmail(), password: testPassword }
    await register(input)
    await expect(register(input)).rejects.toMatchObject({ statusCode: 409, code: 'EMAIL_ALREADY_REGISTERED' })
  })
  it('enforces the unique email index during concurrent registration', async () => {
    const input = { name: 'Test User', email: uniqueEmail(), password: testPassword }
    const results = await Promise.allSettled([register(input), register(input)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(await User.countDocuments({ email: input.email })).toBe(1)
    expect(await RefreshSession.countDocuments()).toBe(1)
  })
  it('leaves a recoverable account when session issuance fails', async () => {
    const input = { name: 'Test User', email: uniqueEmail(), password: testPassword }
    vi.spyOn(RefreshSession, 'create').mockRejectedValueOnce(new Error('test session failure'))
    await expect(register(input)).rejects.toMatchObject({ statusCode: 503, code: 'REGISTRATION_SESSION_FAILED' })
    expect(await User.exists({ email: input.email })).toBeTruthy()
    expect((await login({ email: input.email, password: testPassword })).accessToken).toBeTruthy()
  })
  it('logs in with valid credentials and updates lastLoginAt', async () => {
    const input = { name: 'Test User', email: uniqueEmail(), password: testPassword }
    const initial = await register(input)
    const loggedIn = await login({ email: input.email, password: testPassword })
    expect(loggedIn.user.id).toBe(initial.user.id)
    expect(loggedIn.sessionId).not.toEqual(initial.sessionId)
    expect((await User.findById(initial.user.id)).lastLoginAt).toBeInstanceOf(Date)
    expect(await RefreshSession.countDocuments({ userId: initial.user.id })).toBe(2)
  })
  it('uses the same invalid-credentials response for missing accounts and wrong passwords', async () => {
    const input = { name: 'Test User', email: uniqueEmail(), password: testPassword }
    await register(input)
    const failures = await Promise.allSettled([
      login({ email: input.email, password: 'wrong-password' }),
      login({ email: uniqueEmail(), password: 'wrong-password' }),
    ])
    const errors = failures.map((result) => result.reason)
    expect(errors[0]).toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS', message: errors[1].message })
    expect(errors[1].code).toBe('INVALID_CREDENTIALS')
  })
  it('rejects disabled accounts only after checking their password', async () => {
    const input = { name: 'Test User', email: uniqueEmail(), password: testPassword }
    await register(input)
    await User.updateOne({ email: input.email }, { $set: { status: 'DISABLED' } })
    await expect(login({ email: input.email, password: testPassword })).rejects.toMatchObject({ code: 'ACCOUNT_DISABLED' })
    await expect(login({ email: input.email, password: 'wrong-password' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
  })
})
