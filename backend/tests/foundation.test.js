import { describe, expect, it } from 'vitest'
import express from 'express'
import request from 'supertest'
import { z } from 'zod'
import pino from 'pino'
import app from '../src/app.js'
import { env, parseEnv as parseConfiguration } from '../src/config/env.js'
const parseEnv = (input) => parseConfiguration({ NODE_ENV: 'test', ...input })
import { loggerOptions } from '../src/config/logger.js'
import { validate } from '../src/middleware/validate.middleware.js'
import { requestId } from '../src/middleware/requestId.middleware.js'
import { errorHandler } from '../src/middleware/error.middleware.js'
import { createApiRateLimiter } from '../src/middleware/rateLimit.middleware.js'
import { ApiResponse } from '../src/utils/ApiResponse.js'

describe('security and validation foundation', () => {
  it('uses system DNS by default and accepts explicit IPv4/IPv6 resolvers', () => {
    expect(parseEnv({}).dnsServers).toEqual([])
    expect(parseEnv({DNS_SERVERS:' 1.1.1.1, 2606:4700:4700::1111,8.8.8.8 '}).dnsServers).toEqual(['1.1.1.1','2606:4700:4700::1111','8.8.8.8'])
  })
  it('rejects DNS hostnames, URLs, CIDRs and custom ports before startup', () => {
    for(const value of ['dns.example.com','https://1.1.1.1','1.1.1.1/24','1.1.1.1:53'])expect(()=>parseEnv({DNS_SERVERS:value})).toThrow('DNS_SERVERS')
  })

  it('validates optional Google configuration without requiring provider keys at startup', () => {
    expect(parseEnv({}).pagespeed).toEqual({enabled:true,apiKey:undefined,timeoutMs:60000,cruxApiKey:undefined})
    expect(parseEnv({PAGESPEED_ENABLED:'false',PAGESPEED_TIMEOUT_MS:'120000'}).pagespeed.enabled).toBe(false)
    expect(() => parseEnv({PAGESPEED_TIMEOUT_MS:'120001'})).toThrow('PAGESPEED_TIMEOUT_MS')
    expect(() => parseEnv({PAGESPEED_ENABLED:'invalid'})).toThrow('PAGESPEED_ENABLED')
  })

  it('permits only configured browser origins with credentials', async () => {
    const response = await request(app).get('/api/v1/health').set('Origin', env.frontendOrigins[0])
    expect(response.status).toBe(200)
    expect(response.headers['access-control-allow-origin']).toBe(env.frontendOrigins[0])
    expect(response.headers['access-control-allow-credentials']).toBe('true')
    expect(response.headers['access-control-expose-headers']).toContain('X-Request-ID')
  })

  it('rejects untrusted browser origins', async () => {
    const response = await request(app).get('/api/v1/health').set('Origin', 'https://untrusted.example')
    expect(response.status).toBe(403)
    expect(response.body.code).toBe('CORS_ORIGIN_DENIED')
    expect(response.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('supports preflight for the explicit allowed origin', async () => {
    const response = await request(app).options('/api/v1/health')
      .set('Origin', env.frontendOrigins[0]).set('Access-Control-Request-Method', 'GET')
    expect(response.status).toBe(204)
    expect(response.headers['x-request-id']).toBeTruthy()
  })

  it('does not trust arbitrary proxy headers by default', () => {
    expect(parseEnv({}).trustProxy).toBe(false)
    expect(parseEnv({ TRUST_PROXY: 'true' }).trustProxy).toBe(1)
    expect(parseEnv({ TRUST_PROXY: '1' }).trustProxy).toBe(1)
    expect(parseEnv({ TRUST_PROXY: '127.0.0.1,::1,10.0.0.0/8' }).trustProxy).toEqual(['127.0.0.1', '::1', '10.0.0.0/8'])
  })

  it('validates and transforms body, params and read-only query input', async () => {
    const fixture = express()
    fixture.use(express.json(), requestId)
    fixture.post('/:id', validate({
      body: z.object({ name: z.string().trim() }),
      params: z.object({ id: z.coerce.number().int().positive() }),
      query: z.object({ page: z.coerce.number().int().positive() }),
    }), (req, res) => res.json({ validated: req.validated, originalQuery: req.query }))
    fixture.use(errorHandler)
    const response = await request(fixture).post('/42?page=2').send({ name: '  FlowPilot  ' })
    expect(response.status).toBe(200)
    expect(response.body.validated).toEqual({ body: { name: 'FlowPilot' }, params: { id: 42 }, query: { page: 2 } })
    expect(response.body.originalQuery).toEqual({ page: '2' })
  })

  it('returns all field-level validation errors without raw inputs', async () => {
    const fixture = express()
    fixture.use(express.json(), requestId)
    fixture.post('/:id', validate({
      body: z.object({ email: z.email() }),
      params: z.object({ id: z.coerce.number() }),
      query: z.object({ page: z.coerce.number() }),
    }), (req, res) => res.json(req.validated))
    fixture.use(errorHandler)
    const response = await request(fixture).post('/invalid?page=invalid').send({ email: 'private-input' })
    expect(response.status).toBe(400)
    expect(response.body.errors.map((error) => error.field)).toEqual(['body.email', 'params.id', 'query.page'])
    expect(JSON.stringify(response.body)).not.toContain('private-input')
  })

  it('rate limits requests with standardized errors', async () => {
    const fixture = express()
    fixture.use(requestId, createApiRateLimiter({ limit: 1 }))
    fixture.get('/', (req, res) => res.json({ success: true }))
    fixture.use(errorHandler)
    expect((await request(fixture).get('/')).status).toBe(200)
    const response = await request(fixture).get('/')
    expect(response.status).toBe(429)
    expect(response.body.code).toBe('RATE_LIMIT_EXCEEDED')
    expect(response.body.requestId).toBe(response.headers['x-request-id'])
    expect(response.headers['retry-after']).toBeDefined()
  })

  it('keeps liveness available after the general quota is exhausted', async () => {
    const fixture = express()
    fixture.use(requestId, createApiRateLimiter({ limit: 1 }))
    fixture.get('/', (req, res) => res.sendStatus(200))
    fixture.get('/health', (req, res) => res.sendStatus(200))
    fixture.use(errorHandler)
    await request(fixture).get('/')
    expect((await request(fixture).get('/')).status).toBe(429)
    expect((await request(fixture).get('/health')).status).toBe(200)
  })

  it('redacts sensitive structured log fields', () => {
    let output = ''
    const logs = pino({ ...loggerOptions, level: 'info' }, { write: (line) => { output += line } })
    logs.info({ password: 'password-value', accessToken: 'token-value', apiKey: 'key-value',
      req: { body: { password: 'body-value' }, headers: { authorization: 'bearer-value', cookie: 'cookie-value' } } }, 'Redaction check')
    logs.error({ payment: { secretKey: 'payment-value' } }, 'Redaction error check')
    for (const secret of ['password-value', 'token-value', 'key-value', 'body-value', 'bearer-value', 'cookie-value', 'payment-value']) {
      expect(output).not.toContain(secret)
    }
    expect(output).toContain('[REDACTED]')
  })

  it('supports optional pagination metadata without changing the response envelope', () => {
    expect(new ApiResponse([], 'Done', { page: 1 })).toEqual({ success: true, message: 'Done', data: [], meta: { page: 1 } })
  })
})

describe('environment configuration', () => {
  it('allows mock billing without external credentials', () => {
    const value = parseEnv({ STRIPE_SECRET_KEY: '', OPENROUTER_API_KEY: '' })
    expect(value.billing.provider).toBe('mock')
    expect(value.razorpay.keySecret).toBeUndefined()
    expect(value.ai.apiKey).toBe('')
    expect(value.port).toBe(5000)
  })

  it.each([
    { NODE_ENV: 'invalid' }, { PORT: 'not-a-number' }, { PORT: '65536' },
    { AUDIT_JOB_CONCURRENCY: '0' }, { AUDIT_MAX_RETRIES: '-1' },
    { MONGODB_URI: 'https://invalid.example' }, { CORS_ORIGINS: '*' },
    { FRONTEND_URL: 'https://user:password@example.com' },
  ])('rejects invalid configuration %j', (input) => {
    expect(() => parseEnv(input)).toThrow('Invalid environment configuration')
  })

  it('accepts MongoDB Atlas configuration without returning credentials in errors', () => {
    expect(parseEnv({ MONGODB_URI: 'mongodb+srv://user:password@cluster.example/flowpilot' }).mongoUri)
      .toContain('mongodb+srv://')
    expect(() => parseEnv({ MONGODB_URI: 'secret-value' })).toThrow('Check: MONGODB_URI')
    try { parseEnv({ MONGODB_URI: 'secret-value' }) } catch (error) {
      expect(error.message).not.toContain('secret-value')
    }
  })
})
