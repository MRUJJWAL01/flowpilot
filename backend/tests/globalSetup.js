import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { randomUUID } from 'node:crypto'
import { logs } from '../src/config/logger.js'
import { env } from '../src/config/env.js'

export default async function setup(project) {
  let server
  let uri = env.testMongoUri
  if (uri) {
    const parsed = new URL(uri)
    if (parsed.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) ||
        !/^\/flowpilot_test_[A-Za-z0-9_-]+$/.test(parsed.pathname) || parsed.username || parsed.password) {
      throw new Error('TEST_MONGODB_URI must use an isolated flowpilot_test_ database on loopback without credentials')
    }
  } else {
    try {
      const databaseName = 'flowpilot_test_' + randomUUID().replaceAll('-', '')
      server = await MongoMemoryReplSet.create({ binary: { version: '7.0.14' }, replSet: { count: 1, storageEngine: 'wiredTiger' } })
      uri = server.getUri(databaseName)
    } catch {
      logs.error('Isolated test database unavailable')
      if (process.env.CI) throw new Error('CI requires the isolated MongoDB replica set; database tests cannot be skipped')
      console.error('Isolated MongoDB unavailable: database integration tests will be explicitly skipped')
      uri = null
    }
  }
  if (uri) logs.info('Isolated test database ready')
  project.provide('testMongoUri', uri)
  return async () => { await server?.stop() }
}
