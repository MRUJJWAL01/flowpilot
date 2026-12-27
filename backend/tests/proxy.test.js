import express from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { parseEnv } from '../src/config/env.js'
import { createApiRateLimiter } from '../src/middleware/rateLimit.middleware.js'
import { createAuthRateLimiter } from '../src/middleware/authRateLimit.middleware.js'
import { requestId } from '../src/middleware/requestId.middleware.js'
import { errorHandler } from '../src/middleware/error.middleware.js'

const production = { NODE_ENV: 'production', FRONTEND_URL: 'https://app.example.com',
  JWT_ACCESS_SECRET: 'access-test-secret'.repeat(4), JWT_REFRESH_SECRET: 'refresh-test-secret'.repeat(4),
  AUTH_COOKIE_SECURE: 'true' }

describe('proxy environment configuration', () => {
  it('defaults production to one hop and direct development/test connections to false', () => {
    for (const value of [undefined, '', '  ']) {
      expect(parseEnv({ ...production, TRUST_PROXY: value }).trustProxy).toBe(1)
      expect(parseEnv({ NODE_ENV: 'test', TRUST_PROXY: value }).trustProxy).toBe(false)
    }
  })
  it('enforces one hop on Vercel even when an old false value remains configured', () => {
    for (const value of [undefined, '', 'false', '0', '1', 'true']) {
      const config = parseEnv({ ...production, VERCEL: '1', TRUST_PROXY: value })
      expect(config.trustProxy).toBe(1)
      expect(config.proxySource).toBe('vercel')
    }
    expect(() => parseEnv({ ...production, VERCEL: '1', TRUST_PROXY: 'invalid' })).toThrow('TRUST_PROXY')
  })
  it('allows explicit direct mode outside Vercel', () => {
    for (const value of ['0', 'false', ' FALSE ']) {
      expect(parseEnv({ ...production, TRUST_PROXY: value }).trustProxy).toBe(false)
    }
  })
  it('defaults index initialization off in production and permits an explicit override', () => {
    expect(parseEnv(production).database.ensureIndexes).toBe(false)
    expect(parseEnv({ NODE_ENV: 'test' }).database.ensureIndexes).toBe(true)
    expect(parseEnv({ ...production, DB_ENSURE_INDEXES: 'true' }).database.ensureIndexes).toBe(true)
    expect(() => parseEnv({ ...production, DB_ENSURE_INDEXES: 'invalid' })).toThrow('DB_ENSURE_INDEXES')
  })
  it('maps one and true to exactly one proxy hop in production', () => {
    for (const value of ['1', 'true', ' TRUE ', ' 1 ']) {
      expect(parseEnv({ ...production, TRUST_PROXY: value }).trustProxy).toBe(1)
    }
  })
  it('preserves explicit address and CIDR allowlists', () => {
    expect(parseEnv({ ...production, TRUST_PROXY: ' 127.0.0.1, ::1, 10.0.0.0/8 ' }).trustProxy)
      .toEqual(['127.0.0.1', '::1', '10.0.0.0/8'])
  })
  it('rejects unsupported hop counts, malformed addresses and mixed modes', () => {
    for (const value of ['2', '-1', '1.5', '*', 'true,false', 'loopback', 'https://proxy.example', '127.0.0.1:5000', '192.0.2.1/33', '::1/129', ',']) {
      expect(() => parseEnv({ ...production, TRUST_PROXY: value })).toThrow('TRUST_PROXY')
    }
  })
})

function fixture(createLimiter) {
  const app = express()
  app.set('trust proxy', parseEnv(production).trustProxy)
  app.use(requestId, createLimiter({ limit: 1, windowMs: 60000 }))
  app.get('/', (req, res) => res.json({ ip: req.ip }))
  app.use(errorHandler)
  return app
}

for (const [name, createLimiter] of [['API', createApiRateLimiter], ['authentication', createAuthRateLimiter]]) {
  describe(name + ' rate limiting behind one trusted proxy', () => {
    it('resolves the nearest forwarded client and handles both Vercel headers without validation errors', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const app = fixture(createLimiter)
      const first = await request(app).get('/').set('X-Forwarded-For', '198.51.100.1, 203.0.113.10')
        .set('Forwarded', 'for=198.51.100.200;proto=https')
      expect(first.status).toBe(200)
      expect(first.body.ip).toBe('203.0.113.10')
      const second = await request(app).get('/').set('X-Forwarded-For', '198.51.100.2, 203.0.113.10')
        .set('Forwarded', 'for=198.51.100.201;proto=https')
      expect(second.status).toBe(429)
      expect(second.body.code).toBe('RATE_LIMIT_EXCEEDED')
      const anotherClient = await request(app).get('/').set('X-Forwarded-For', '203.0.113.11')
        .set('Forwarded', 'for=203.0.113.11;proto=https')
      expect(anotherClient.status).toBe(200)
      expect(errors).not.toHaveBeenCalled()
    })
    it('ignores Forwarded when Express resolves the socket IP, while still enforcing the quota', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const app = fixture(createLimiter)
      const first = await request(app).get('/').set('Forwarded', 'for=198.51.100.1;proto=https')
      expect(first.status).toBe(200)
      const second = await request(app).get('/').set('Forwarded', 'for=198.51.100.2;proto=https')
        .set('X-Forwarded-For', first.body.ip)
      expect(second.status).toBe(429)
      expect(errors).not.toHaveBeenCalled()
    })
    it('keeps the unexpected X-Forwarded-For validation enabled in direct mode', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const app = fixture(createLimiter)
      app.set('trust proxy', false)
      expect((await request(app).get('/').set('X-Forwarded-For', '203.0.113.1')).status).toBe(200)
      expect(errors.mock.calls.some(([error]) => error.code === 'ERR_ERL_UNEXPECTED_X_FORWARDED_FOR')).toBe(true)
    })
    it('retains the default IPv6 subnet protection', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const app = fixture(createLimiter)
      expect((await request(app).get('/').set('X-Forwarded-For', '2001:db8:1:1::1')).status).toBe(200)
      expect((await request(app).get('/').set('X-Forwarded-For', '2001:db8:1:2::2')).status).toBe(429)
      expect(errors).not.toHaveBeenCalled()
    })
  })
}
