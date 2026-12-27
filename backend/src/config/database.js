import mongoose from 'mongoose'
import dns from 'node:dns'
import { env } from './env.js'
import { logs, logFailure } from './logger.js'

let connectionPromise
mongoose.connection.on('connected', () => logs.info('MongoDB connected'))
mongoose.connection.on('disconnected', () => logs.info('MongoDB disconnected'))
mongoose.connection.on('error', (error) => logFailure('MongoDB connection error', error))

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1
}

export async function connectDatabase() {
  if (env.nodeEnv === 'test') {
    logs.error('Database connections are disabled in automated tests')
    throw new Error('Database connections are disabled in automated tests')
  }
  if (isDatabaseReady()) return mongoose.connection
  if (!connectionPromise) {
    if (env.dnsServers.length) {
      dns.setServers(env.dnsServers)
      logs.info({ serverCount: env.dnsServers.length }, 'Configured process DNS servers applied')
    }
    logs.info('Connecting to MongoDB')
    connectionPromise = mongoose.connect(env.mongoUri, { ...env.database, maxPoolSize: 10, autoIndex: env.nodeEnv !== 'production' })
      .then(() => mongoose.connection)
      .catch((error) => {
        logFailure('MongoDB initialization failed', error)
        throw new Error('Database initialization failed')
      }).finally(() => { connectionPromise = undefined })
  }
  return connectionPromise
}

export async function disconnectDatabase() {
  await mongoose.disconnect()
  logs.info('Database connections closed')
}
