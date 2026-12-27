import mongoose from 'mongoose'
import dns from 'node:dns'
import { env } from './env.js'
import { logs, logFailure } from './logger.js'

const cacheKey = Symbol.for('flowpilot.mongodb')
const cache = globalThis[cacheKey]?.connection === mongoose.connection ? globalThis[cacheKey] :
  (globalThis[cacheKey] = { connection: mongoose.connection, promise: undefined })
if (!cache.listenersAttached) {
  mongoose.connection.on('connected', () => logs.info('MongoDB connected'))
  mongoose.connection.on('disconnected', () => logs.info('MongoDB disconnected'))
  mongoose.connection.on('error', (error) => logFailure('MongoDB connection error', error))
  cache.listenersAttached = true
}

export function isDatabaseReady() {
  return cache.connection.readyState === 1
}

export async function connectDatabase() {
  if (env.nodeEnv === 'test') {
    logs.error('Database connections are disabled in automated tests')
    throw new Error('Database connections are disabled in automated tests')
  }
  if (isDatabaseReady()) return cache.connection
  if (!cache.promise) {
    if (env.dnsServers.length) {
      dns.setServers(env.dnsServers)
      logs.info({ serverCount: env.dnsServers.length }, 'Configured process DNS servers applied')
    }
    const { ensureIndexes = env.nodeEnv !== 'production', ...options } = env.database
    logs.info('Connecting to MongoDB')
    cache.promise = mongoose.connect(env.mongoUri, { ...options, maxPoolSize: 10, autoIndex: ensureIndexes, autoCreate: ensureIndexes })
      .then(() => cache.connection)
      .catch((error) => {
        logFailure('MongoDB initialization failed', error)
        throw new Error('Database initialization failed')
      }).finally(() => { cache.promise = undefined })
  }
  return cache.promise
}

export async function disconnectDatabase() {
  await mongoose.disconnect()
  cache.promise = undefined
  logs.info('Database connections closed')
}
