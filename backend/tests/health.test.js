import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import * as database from '../src/config/database.js'

describe('health and readiness', () => {
  it.each(['/', '/api/v1', '/api/v1/unknown-route'])('keeps the unknown route envelope for %s', async (path) => {
    const response = await request(app).get(path)
    expect(response.status).toBe(404)
    expect(response.body).toEqual({ success: false, message: 'Route not found', code: 'ROUTE_NOT_FOUND',
      errors: [], requestId: response.headers['x-request-id'] })
  })

  it('returns HTTP 200 without MongoDB', async () => {
    expect(database.isDatabaseReady()).toBe(false)
    const response = await request(app).get('/api/v1/health')
    expect(response.status).toBe(200)
  })

  it('uses the standardized health response', async () => {
    const response = await request(app).get('/api/v1/health')
    expect(response.body).toEqual({
      success: true, message: 'FlowPilot API is healthy',
      data: { service: 'flowpilot-api', version: 'v1', status: 'healthy' },
    })
  })

  it('returns a sanitized 503 when the database is disconnected', async () => {
    const response = await request(app).get('/api/v1/ready')
    expect(response.status).toBe(503)
    expect(response.body).toEqual({
      success: false, message: 'FlowPilot API is not ready', code: 'DATABASE_UNAVAILABLE',
      errors: [], requestId: response.headers['x-request-id'],
    })
  })

  it('returns 200 when the database readiness check passes (mocked state)', async () => {
    vi.spyOn(database, 'isDatabaseReady').mockReturnValue(true)
    const response = await request(app).get('/api/v1/ready')
    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('ready')
  })

  it('generates distinct server-owned request IDs on each request', async () => {
    const first = await request(app).get('/api/v1/health').set('X-Request-ID', 'untrusted')
    const second = await request(app).get('/api/v1/health')
    expect(first.headers['x-request-id']).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/)
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id'])
  })

  it('disables information disclosure and adds security headers', async () => {
    const response = await request(app).get('/api/v1/health')
    expect(response.headers['x-powered-by']).toBeUndefined()
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['content-security-policy']).toBeDefined()
  })

  it('never connects to a database during automated tests', async () => {
    await expect(database.connectDatabase()).rejects.toThrow('disabled in automated tests')
  })
})
