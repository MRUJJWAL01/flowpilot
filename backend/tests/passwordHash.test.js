import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../src/services/auth/password.service.js'
import { registerSchema, passwordSchema } from '../src/validators/auth.validator.js'

describe('password storage and input rules', () => {
  it('hashes asynchronously and verifies correct credentials', async () => {
    const password = ' spaces and symbols ! '
    const hash = await hashPassword(password)
    expect(hash).not.toBe(password)
    expect(await verifyPassword(password, hash)).toBe(true)
    expect(await verifyPassword(password.trim(), hash)).toBe(false)
  })
  it('uses independent bcrypt salts', async () => {
    expect(await hashPassword('a-long-password')).not.toBe(await hashPassword('a-long-password'))
  })
  it('rejects short passwords', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false)
  })
  it('rejects passwords exceeding 72 UTF-8 bytes', async () => {
    expect(passwordSchema.safeParse('é'.repeat(37)).success).toBe(false)
    await expect(hashPassword('é'.repeat(37))).rejects.toMatchObject({ statusCode: 400 })
  })
  it('allows exactly 72 UTF-8 bytes without truncation', () => {
    expect(passwordSchema.safeParse('é'.repeat(36)).success).toBe(true)
  })
  it('handles malformed stored hashes safely', async () => {
    expect(await verifyPassword('a-long-password', 'invalid')).toBe(false)
  })
  it('normalizes names/email and preserves password bytes', () => {
    const result = registerSchema.parse({ name: '  李 明  ', email: ' USER@EXAMPLE.COM ', password: ' long password ' })
    expect(result).toEqual({ name: '李 明', email: 'user@example.com', password: ' long password ' })
  })
  it.each(['role', 'status', 'authVersion', 'passwordHash', 'plan'])('rejects privileged registration field %s', (field) => {
    expect(registerSchema.safeParse({ name: 'Valid User', email: 'user@example.com', password: 'valid-password', [field]: 'injected' }).success).toBe(false)
  })
})
