import { beforeEach, describe, expect, it, vi } from 'vitest'
const configuration = vi.hoisted(() => ({ database: { ensureIndexes: true } }))
vi.mock('../src/config/env.js', () => ({ env: configuration }))
const dependencies = vi.hoisted(() => ({ connect: vi.fn(), ready: vi.fn(), auth: vi.fn(), billing: vi.fn(), audit: vi.fn(), info: vi.fn(), failure: vi.fn() }))
vi.mock('../src/config/database.js', () => ({ connectDatabase: dependencies.connect, isDatabaseReady: dependencies.ready }))
vi.mock('../src/config/authIndexes.js', () => ({ ensureAuthIndexes: dependencies.auth }))
vi.mock('../src/config/billingIndexes.js', () => ({ ensureBillingIndexes: dependencies.billing }))
vi.mock('../src/config/auditIndexes.js', () => ({ ensureAuditIndexes: dependencies.audit }))
vi.mock('../src/config/logger.js', () => ({ logs: { info: dependencies.info }, logFailure: dependencies.failure }))

beforeEach(() => {
  configuration.database.ensureIndexes = true
  vi.resetModules()
  vi.resetAllMocks()
  dependencies.ready.mockReturnValue(false)
  dependencies.connect.mockResolvedValue(undefined)
})
describe('shared API database startup', () => {
  it('skips all index operations on cold and warm production requests when disabled', async () => {
    configuration.database.ensureIndexes = false
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    await initializeDatabase()
    dependencies.ready.mockReturnValue(true)
    await initializeDatabase()
    expect(dependencies.connect).toHaveBeenCalledTimes(1)
    for (const check of [dependencies.auth, dependencies.billing, dependencies.audit]) expect(check).not.toHaveBeenCalled()
    expect(dependencies.info).toHaveBeenCalledWith({ ensureIndexes: false, durationMs: expect.any(Number) }, 'Database initialized for API requests')
  })
  it('connects before initializing every required index', async () => {
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    await initializeDatabase()
    for (const check of [dependencies.auth, dependencies.billing, dependencies.audit]) {
      expect(check).toHaveBeenCalledTimes(1)
      expect(dependencies.connect.mock.invocationCallOrder[0]).toBeLessThan(check.mock.invocationCallOrder[0])
    }
    expect(dependencies.info).toHaveBeenCalled()
  })
  it('shares one initialization across simultaneous cold requests', async () => {
    let release
    dependencies.connect.mockReturnValue(new Promise(resolve => { release = resolve }))
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    const pending = Array.from({ length: 10 }, () => initializeDatabase())
    expect(dependencies.connect).toHaveBeenCalledTimes(1)
    expect(dependencies.auth).not.toHaveBeenCalled()
    release()
    await Promise.all(pending)
    expect(dependencies.auth).toHaveBeenCalledTimes(1)
  })
  it('reuses the ready connection without repeating index writes', async () => {
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    await initializeDatabase()
    dependencies.ready.mockReturnValue(true)
    await initializeDatabase()
    expect(dependencies.connect).toHaveBeenCalledTimes(1)
    expect(dependencies.audit).toHaveBeenCalledTimes(1)
  })
  it('allows a later request to recover from connection failure', async () => {
    const error = new Error('private connection diagnostic')
    dependencies.connect.mockRejectedValueOnce(error)
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    await expect(initializeDatabase()).rejects.toBe(error)
    expect(dependencies.failure).toHaveBeenCalledWith('API database initialization failed', error)
    await expect(initializeDatabase()).resolves.toBeUndefined()
    expect(dependencies.connect).toHaveBeenCalledTimes(2)
    expect(dependencies.auth).toHaveBeenCalledTimes(1)
  })
  it('does not mark startup ready when required index initialization fails', async () => {
    dependencies.billing.mockRejectedValueOnce(new Error('index creation failed'))
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    await expect(initializeDatabase()).rejects.toThrow('index creation failed')
    expect(dependencies.audit).not.toHaveBeenCalled()
    await initializeDatabase()
    expect(dependencies.billing).toHaveBeenCalledTimes(2)
    expect(dependencies.audit).toHaveBeenCalledTimes(1)
  })
  it('reconnects after disconnect without rewriting verified indexes', async () => {
    const { initializeDatabase } = await import('../src/config/databaseStartup.js')
    await initializeDatabase()
    await initializeDatabase()
    expect(dependencies.connect).toHaveBeenCalledTimes(2)
    expect(dependencies.auth).toHaveBeenCalledTimes(1)
  })
})
