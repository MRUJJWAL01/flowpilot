import express from 'express'
import request from 'supertest'
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import pino from 'pino'
import app from '../src/app.js'
import { parseEnv } from '../src/config/env.js'
import { authConfig } from '../src/config/auth.js'
import { loggerOptions, logFailure } from '../src/config/logger.js'
import { csrfProtection } from '../src/middleware/csrf.middleware.js'
import { createAuthRateLimiter } from '../src/middleware/authRateLimit.middleware.js'
import { requestId } from '../src/middleware/requestId.middleware.js'
import { errorHandler } from '../src/middleware/error.middleware.js'
import { refreshCookieOptions } from '../src/utils/cookie.js'

describe('authentication request protections', () => {
  it('requires the explicit anti-CSRF header for cookie mutations', async () => {
    const response = await request(app).post('/api/v1/auth/logout').send({})
    expect(response.status).toBe(403)
    expect(response.body.code).toBe('CSRF_VALIDATION_FAILED')
    expect(response.headers['cache-control']).toBe('no-store')
  })
  it('rejects disallowed origins even when the request header is supplied', async () => {
    const response = await request(app).post('/api/v1/auth/logout').set('Origin', 'https://untrusted.example')
      .set('X-FlowPilot-CSRF', '1').send({})
    expect(response.status).toBe(403)
  })
  it('does not rely on CORS as its only origin check', async () => {
    const fixture = express()
    fixture.use(requestId, csrfProtection())
    fixture.post('/', (req, res) => res.sendStatus(200))
    fixture.use(errorHandler)
    const response = await request(fixture).post('/').set('Origin', 'https://untrusted.example').set('X-FlowPilot-CSRF', '1')
    expect(response.body.code).toBe('CSRF_VALIDATION_FAILED')
  })
  it('rejects form submissions to cookie endpoints', async () => {
    const response = await request(app).post('/api/v1/auth/logout').set('X-FlowPilot-CSRF', '1')
      .type('form').send({ ignored: 'value' })
    expect(response.status).toBe(415)
  })
  it('permits documented headers for trusted browser preflight', async () => {
    const response = await request(app).options('/api/v1/auth/refresh').set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'content-type,x-flowpilot-csrf,authorization')
    expect(response.status).toBe(204)
    expect(response.headers['access-control-allow-headers']).toContain('X-FlowPilot-CSRF')
    expect(response.headers['access-control-allow-headers']).toContain('Authorization')
  })
  it('rate limits failed requests with a retry-after header', async () => {
    const fixture = express()
    fixture.use(requestId, createAuthRateLimiter({ limit: 1, skipSuccessfulRequests: true }))
    fixture.post('/', (req, res) => res.sendStatus(401))
    fixture.use(errorHandler)
    await request(fixture).post('/')
    const response = await request(fixture).post('/')
    expect(response.status).toBe(429)
    expect(response.body.code).toBe('RATE_LIMIT_EXCEEDED')
    expect(response.headers['retry-after']).toBeDefined()
  })
  it('redacts password, reset and session fields from structured logs', () => {
    let output = ''
    const logs = pino({ ...loggerOptions, level: 'info' }, { write: (line) => { output += line } })
    logs.info({ passwordHash: 'hash-secret', token: 'reset-secret', currentPassword: 'old-secret',
      newPassword: 'new-secret', user: { passwordReset: { tokenHash: 'reset-hash-secret' } } }, 'test')
    logs.error({ session: { currentTokenHash: 'session-secret' }, admin: { password: 'admin-secret' } }, 'test')
    for (const secret of ['hash-secret', 'reset-secret', 'old-secret', 'new-secret', 'reset-hash-secret', 'session-secret', 'admin-secret']) {
      expect(output).not.toContain(secret)
    }
  })
  it('omits multiline credential-bearing failure messages and stacks from operational logs', () => {
    let output = ''
    const logs = pino({ ...loggerOptions, level: 'info' }, { write: (line) => { output += line } })
    const failure = new Error('Connection failed\nmongodb://user:private-driver-password@host/database')
    logFailure('Database operation failed', failure, logs)
    expect(output).toContain('Database operation failed')
    expect(output).toContain('"errorType":"Error"')
    expect(output).not.toContain('private-driver-password')
    expect(output).not.toContain('mongodb://')
    expect(output).not.toContain('stackFrames')
  })
  it('logs allowlisted network diagnostics without driver messages or arbitrary fields', () => {
    let output = ''
    const logs = pino({ ...loggerOptions, level: 'info' }, { write: (line) => { output += line } })
    const failure = Object.assign(new Error('private-driver-credential'), { code: 'ECONNREFUSED', syscall: 'querySrv' })
    logFailure('Database initialization failed', failure, logs)
    const entry = JSON.parse(output)
    expect(entry).toMatchObject({ code: 'ECONNREFUSED', operation: 'querySrv' })
    expect(entry.hint).toContain('DNS resolver')
    expect(output).not.toContain('private-driver-credential')
    output = ''
    logFailure('Database initialization failed', { name: 'Error', code: 'private-code', syscall: 'private-operation' }, logs)
    expect(output).not.toContain('private-code')
    expect(output).not.toContain('private-operation')
  })
  it('keeps refresh cookies HttpOnly and scoped to authentication routes', () => {
    expect(refreshCookieOptions()).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/api/v1/auth' })
  })
  it('requires distinct sufficiently long signing secrets outside tests', () => {
    expect(() => parseEnv({ NODE_ENV: 'development' })).toThrow('JWT_ACCESS_SECRET')
    const secret = randomBytes(32).toString('hex')
    expect(() => parseEnv({ NODE_ENV: 'test', JWT_ACCESS_SECRET: secret, JWT_REFRESH_SECRET: secret })).toThrow('JWT_REFRESH_SECRET')
  })
  it('rejects insecure production cookie and console-output configurations', () => {
    const configuration = { NODE_ENV: 'production', FRONTEND_URL: 'https://flowpilot.example',
      JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex') }
    expect(() => parseEnv({ ...configuration, AUTH_COOKIE_SECURE: 'false' })).toThrow('AUTH_COOKIE_SECURE')
    expect(() => parseEnv({ ...configuration, ALLOW_CONSOLE_RESET_LINKS: 'true' })).toThrow('ALLOW_CONSOLE_RESET_LINKS')
    expect(parseEnv(configuration).auth.cookieSecure).toBe(true)
    expect(authConfig.algorithm).toBe('HS256')
  })
})
