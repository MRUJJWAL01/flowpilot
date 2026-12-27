import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import * as database from '../src/config/database.js'
import { env } from '../src/config/env.js'

describe('database initialization through exported Express app', () => {
  it('keeps liveness independent of database initialization', async () => {
    const initialize = vi.fn().mockRejectedValue(new Error('unavailable'))
    const app = createApp({ initialize })
    expect((await request(app).get('/api/v1/health')).status).toBe(200)
    expect((await request(app).get('/api/v1/health/')).status).toBe(200)
    expect(initialize).not.toHaveBeenCalled()
  })
  it('awaits database initialization before checking readiness', async () => {
    const readiness = vi.spyOn(database, 'isDatabaseReady').mockReturnValue(false)
    const initialize = vi.fn(async () => { readiness.mockReturnValue(true) })
    const response = await request(createApp({ initialize })).get('/api/v1/ready')
    expect(initialize).toHaveBeenCalledTimes(1)
    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('ready')
  })
  it('returns sanitized retryable unavailability instead of entering a disconnected login query', async () => {
    const initialize = vi.fn().mockRejectedValue(new Error('mongodb://private:secret@example.invalid/database'))
    const response = await request(createApp({ initialize })).post('/api/v1/auth/login')
      .set('X-FlowPilot-CSRF', '1').send({ email: 'nobody@example.com', password: 'test-password-123' })
    expect(response.status).toBe(503)
    expect(response.body.code).toBe('DATABASE_UNAVAILABLE')
    expect(JSON.stringify(response.body)).not.toContain('secret')
    expect(response.headers['cache-control']).toBe('no-store')
  })
  it('preserves database-independent CORS preflight', async () => {
    const initialize = vi.fn()
    const response = await request(createApp({ initialize })).options('/api/v1/auth/login')
      .set('Origin', env.frontendOrigins[0]).set('Access-Control-Request-Method', 'POST')
    expect(response.status).toBe(204)
    expect(initialize).not.toHaveBeenCalled()
  })
  it('rejects untrusted browser origins before initialization', async () => {
    const initialize = vi.fn()
    const response = await request(createApp({ initialize })).get('/api/v1/ready').set('Origin', 'https://untrusted.example')
    expect(response.status).toBe(403)
    expect(initialize).not.toHaveBeenCalled()
  })
  it('preserves GET login as a missing route after initialization', async () => {
    const initialize = vi.fn()
    const response = await request(createApp({ initialize })).get('/api/v1/auth/login')
    expect(initialize).toHaveBeenCalledTimes(1)
    expect(response.status).toBe(404)
    expect(response.body.code).toBe('ROUTE_NOT_FOUND')
  })
})
