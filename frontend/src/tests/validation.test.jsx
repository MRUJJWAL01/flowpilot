import { describe, expect, it } from 'vitest'
import { loginSchema, registerSchema, passwordSchema, emailSchema, nameSchema } from '../features/auth/auth.schemas.js'
import { changePasswordSchema } from '../features/settings/settings.schemas.js'
import { safeRedirect } from '../utils/safeRedirect.js'
import { initials } from '../utils/formatters.js'
import { testPassword } from './helpers.jsx'

describe('account validation', () => {
  it('normalizes email and international names without altering passwords', () => {
    const data = registerSchema.parse({ name: '  李 明  ', email: ' USER@EXAMPLE.TEST ', password: ' long password ', confirmPassword: ' long password ' })
    expect(data).toMatchObject({ name: '李 明', email: 'user@example.test', password: ' long password ' })
  })
  it('enforces required login fields and email format', () => {
    expect(loginSchema.safeParse({ email: '', password: '' }).success).toBe(false)
    expect(emailSchema.safeParse('invalid').success).toBe(false)
    expect(emailSchema.safeParse('a'.repeat(250) + '@example.test').success).toBe(false)
  })
  it('enforces name boundaries while allowing Unicode', () => {
    expect(nameSchema.safeParse(' ').success).toBe(false)
    expect(nameSchema.safeParse('a'.repeat(101)).success).toBe(false)
    expect(nameSchema.parse('علي أحمد')).toBe('علي أحمد')
  })
  it('enforces bcrypt byte boundaries rather than character truncation', () => {
    expect(passwordSchema.safeParse('é'.repeat(36)).success).toBe(true)
    expect(passwordSchema.safeParse('é'.repeat(37)).success).toBe(false)
    expect(passwordSchema.safeParse('short').success).toBe(false)
  })
  it('requires exact password confirmation', () => {
    expect(registerSchema.safeParse({ name: 'Test User', email: 'user@example.test', password: testPassword, confirmPassword: testPassword + ' ' }).success).toBe(false)
  })
  it('rejects an unchanged password and mismatched new password confirmation', () => {
    expect(changePasswordSchema.safeParse({ currentPassword: testPassword, newPassword: testPassword, confirmPassword: testPassword }).success).toBe(false)
    expect(changePasswordSchema.safeParse({ currentPassword: testPassword, newPassword: 'another-password', confirmPassword: 'different-password' }).success).toBe(false)
  })
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/%2f%2fevil.example', '/settings%00', '/settings#fragment', '/login', '/admin/users', '/%zz'])('rejects unsafe redirect %s', (path) => {
    expect(safeRedirect(path)).toBe('/dashboard')
  })
  it('retains an implemented internal destination', () => { expect(safeRedirect('/settings')).toBe('/settings') })
  it('derives initials from actual Unicode names', () => {
    expect(initials('李 明')).toBe('李明')
    expect(initials('Test User')).toBe('TU')
    expect(initials('')).toBe('')
  })
})
