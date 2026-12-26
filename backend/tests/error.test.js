import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import express from 'express'
import mongoose from 'mongoose'
import request from 'supertest'
import { z } from 'zod'
import app from '../src/app.js'
import { errorHandler } from '../src/middleware/error.middleware.js'
import { requestId } from '../src/middleware/requestId.middleware.js'
import { ApiError } from '../src/utils/ApiError.js'
import { asyncHandler } from '../src/utils/asyncHandler.js'

function errorApp(error, asynchronous = false) {
  const fixture = express()
  fixture.use(requestId)
  const handler = () => { throw error }
  fixture.get('/', asynchronous ? asyncHandler(handler) : handler)
  fixture.use(errorHandler)
  return fixture
}

describe('centralized error responses', () => {
  it('returns structured 404 for undefined routes', async () => {
    const response = await request(app).get('/api/v1/missing')
    expect(response.status).toBe(404)
    expect(response.body).toEqual({
      success: false, message: 'Route not found', code: 'ROUTE_NOT_FOUND', errors: [],
      requestId: response.headers['x-request-id'],
    })
  })

  it('returns structured 400 for invalid JSON without echoing it', async () => {
    const response = await request(app).post('/api/v1/missing')
      .set('Content-Type', 'application/json').send('{"password":"sensitive"')
    expect(response.status).toBe(400)
    expect(response.body.code).toBe('INVALID_JSON')
    expect(JSON.stringify(response.body)).not.toContain('sensitive')
  })

  it('returns 413 for bodies beyond the configured limit', async () => {
    const response = await request(app).post('/api/v1/missing').send({ value: 'x'.repeat(1048577) })
    expect(response.status).toBe(413)
    expect(response.body.code).toBe('PAYLOAD_TOO_LARGE')
  })

  it('sanitizes Zod validation failures', async () => {
    const result = z.object({ email: z.email() }).safeParse({ email: 'private-input' })
    const response = await request(errorApp(result.error)).get('/')
    expect(response.status).toBe(400)
    expect(response.body.errors[0]).toMatchObject({ field: 'email', message: 'Invalid value' })
    expect(JSON.stringify(response.body)).not.toContain('private-input')
  })

  it('sanitizes Mongoose validation messages', async () => {
    const failure = new mongoose.Error.ValidationError()
    failure.addError('email', new mongoose.Error.ValidatorError({ message: 'private-input', path: 'email' }))
    const response = await request(errorApp(failure)).get('/')
    expect(response.status).toBe(400)
    expect(response.body.errors).toEqual([{ field: 'email', message: 'Invalid value' }])
  })

  it('maps invalid ObjectIds to HTTP 400', async () => {
    const response = await request(errorApp(new mongoose.Error.CastError('ObjectId', 'private-input', '_id'))).get('/')
    expect(response.status).toBe(400)
    expect(response.body.code).toBe('INVALID_ID')
  })

  it('maps duplicate keys to HTTP 409 without exposing values', async () => {
    const failure = Object.assign(new Error('private-input'), { code: 11000 })
    const response = await request(errorApp(failure)).get('/')
    expect(response.status).toBe(409)
    expect(response.body.code).toBe('DUPLICATE_KEY')
    expect(JSON.stringify(response.body)).not.toContain('private-input')
  })

  it('preserves intentional application errors', async () => {
    const response = await request(errorApp(new ApiError(403, 'Access denied', 'ACCESS_DENIED'))).get('/')
    expect(response.status).toBe(403)
    expect(response.body.message).toBe('Access denied')
    expect(response.body.code).toBe('ACCESS_DENIED')
  })

  it('handles unknown server errors without leaking internals', async () => {
    const response = await request(errorApp(new Error('mongodb://secret:password@host/db'))).get('/')
    expect(response.status).toBe(500)
    expect(response.body.code).toBe('INTERNAL_SERVER_ERROR')
    expect(response.body.stack).toBeUndefined()
    expect(JSON.stringify(response.body)).not.toContain('password')
  })

  it('forwards synchronous errors through asyncHandler', async () => {
    const response = await request(errorApp(new Error('secret'), true)).get('/')
    expect(response.status).toBe(500)
    expect(response.body.code).toBe('INTERNAL_SERVER_ERROR')
  })

  it('forwards rejected asynchronous handlers', async () => {
    const fixture = express()
    fixture.use(requestId)
    fixture.get('/', asyncHandler(async () => { throw new Error('secret') }))
    fixture.use(errorHandler)
    const response = await request(fixture).get('/')
    expect(response.status).toBe(500)
  })

  it('omits stack traces and credentials with real production configuration', () => {
    const source = [
      "import express from 'express'; import request from 'supertest';",
      "import { requestId } from './src/middleware/requestId.middleware.js';",
      "import { errorHandler } from './src/middleware/error.middleware.js';",
      "const fixture = express(); fixture.use(requestId);",
      "fixture.get('/', () => { throw new Error('super-secret-credential') });",
      "fixture.use(errorHandler); const response = await request(fixture).get('/');",
      "console.log(JSON.stringify({ status: response.status, body: response.body }));",
    ].join('\n')
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, NODE_ENV: 'production', LOG_LEVEL: 'silent', BCRYPT_ROUNDS: '12',
        AUTH_COOKIE_SECURE: 'true', AUTH_COOKIE_SAME_SITE: 'lax', ALLOW_CONSOLE_RESET_LINKS: 'false', CORS_ORIGINS: '', FRONTEND_URL: 'https://flowpilot.example', JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex') },
      encoding: 'utf8', timeout: 8000,
    })
    expect(child.status).toBe(0)
    const response = JSON.parse(child.stdout.trim().split('\n').at(-1))
    expect(response.status).toBe(500)
    expect(response.body.stack).toBeUndefined()
    expect(JSON.stringify(response.body)).not.toContain('super-secret-credential')
    expect(response.body.requestId).toBeTruthy()
  })
})
