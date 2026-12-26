import { describe, expect, it, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { authConfig } from '../src/config/auth.js'
import { issueAccessToken, issueRefreshToken, verifyAccessToken, verifyRefreshToken } from '../src/services/auth/token.service.js'

const identity = () => ({ userId: new mongoose.Types.ObjectId(), sessionId: new mongoose.Types.ObjectId(), authVersion: 0 })
describe('token purpose and claims', () => {
  it('issues and verifies access tokens with required claims', () => {
    const input = identity()
    const claims = verifyAccessToken(issueAccessToken(input))
    expect(claims).toMatchObject({ sub: String(input.userId), sid: String(input.sessionId), ver: 0, typ: 'access',
      iss: authConfig.issuer, aud: authConfig.accessAudience })
    expect(claims.exp - claims.iat).toBe(900)
    expect(claims.jti).toBeTruthy()
  })
  it('issues distinct secure token identifiers', () => {
    const input = identity()
    expect(verifyAccessToken(issueAccessToken(input)).jti).not.toBe(verifyAccessToken(issueAccessToken(input)).jti)
  })
  it('rejects refresh tokens presented as access tokens', () => {
    const token = issueRefreshToken({ ...identity(), expiresAt: new Date(Date.now() + 60000) })
    expect(() => verifyAccessToken(token)).toThrow(expect.objectContaining({ code: 'INVALID_ACCESS_TOKEN' }))
  })
  it('rejects access tokens presented as refresh tokens', () => {
    expect(() => verifyRefreshToken(issueAccessToken(identity()))).toThrow(expect.objectContaining({ code: 'INVALID_REFRESH_TOKEN' }))
  })
  it('rejects malformed tokens', () => {
    expect(() => verifyAccessToken('invalid')).toThrow(expect.objectContaining({ statusCode: 401 }))
  })
  it('rejects expired access tokens', () => {
    vi.useFakeTimers()
    try {
      const token = issueAccessToken(identity())
      vi.advanceTimersByTime((authConfig.accessSeconds + 1) * 1000)
      expect(() => verifyAccessToken(token)).toThrow(expect.objectContaining({ code: 'ACCESS_TOKEN_EXPIRED' }))
    } finally { vi.useRealTimers() }
  })
  it('rejects an unexpected issuer', () => {
    const input = identity()
    const token = jwt.sign({ sub: String(input.userId), sid: String(input.sessionId), ver: 0, typ: 'access', jti: 'test' },
      authConfig.accessSecret, { algorithm: 'HS256', issuer: 'other-issuer', audience: authConfig.accessAudience, expiresIn: 60 })
    expect(() => verifyAccessToken(token)).toThrow(expect.objectContaining({ code: 'INVALID_ACCESS_TOKEN' }))
  })
  it('rejects an unapproved signing algorithm', () => {
    const token = jwt.sign({ ...identity(), typ: 'access' }, authConfig.accessSecret, { algorithm: 'HS384', expiresIn: 60 })
    expect(() => verifyAccessToken(token)).toThrow(expect.objectContaining({ code: 'INVALID_ACCESS_TOKEN' }))
  })
  it('does not place personal details or permissions in JWT claims', () => {
    const claims = verifyAccessToken(issueAccessToken(identity()))
    for (const key of ['name', 'email', 'password', 'passwordHash', 'role', 'plan']) expect(claims).not.toHaveProperty(key)
  })
})
