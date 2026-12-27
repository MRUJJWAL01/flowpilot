import { startAuditBackgroundJobs } from './src/services/audit/scheduler.service.js'
import { createServer } from 'node:http'
import app from './src/app.js'
import { initializeDatabase } from './src/config/databaseStartup.js'
import { env } from './src/config/env.js'
import { disconnectDatabase } from './src/config/database.js'
import { logs, logFailure } from './src/config/logger.js'

let server
let backgroundJobs
let backgroundStartup
let stopping = false
let shutdownPromise

function shutdown(reason, exitCode = 0) {
  if (shutdownPromise) {
    if (exitCode) process.exitCode = exitCode
    return shutdownPromise
  }
  stopping = true
  process.exitCode = exitCode
  logs.info({ reason }, 'Shutting down FlowPilot')
  const deadline = setTimeout(() => {
    logs.error('Graceful shutdown deadline exceeded')
    server?.closeAllConnections()
    process.exit(1)
  }, env.shutdownTimeoutMs)
  shutdownPromise = (async () => {
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
      }
      await backgroundStartup
      await backgroundJobs?.stop()
      await disconnectDatabase()
      logs.info('FlowPilot shutdown complete')
    } catch (error) {
      logFailure('Shutdown failed', error)
      process.exitCode = 1
    } finally {
      clearTimeout(deadline)
    }
  })()
  return shutdownPromise
}

process.on('SIGINT', () => { void shutdown('SIGINT') })
process.on('SIGTERM', () => { void shutdown('SIGTERM') })
process.on('uncaughtException', (error) => {
  logFailure('Uncaught exception', error)
  void shutdown('uncaughtException', 1)
})
process.on('unhandledRejection', (error) => {
  logFailure('Unhandled rejection', error)
  void shutdown('unhandledRejection', 1)
})

try {
  await initializeDatabase()
  if (!stopping) {
    server = createServer(app)
    server.requestTimeout = 30000
    server.headersTimeout = 15000
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(env.port, () => {
        server.removeListener('error', reject)
        resolve()
      })
    })
    server.on('error', (error) => {
      logFailure('HTTP server error', error)
      void shutdown('serverError', 1)
    })
    logs.info({ port: env.port, environment: env.nodeEnv }, 'FlowPilot API listening')
    if (!stopping) {
      backgroundStartup = startAuditBackgroundJobs()
      backgroundJobs = await backgroundStartup
    }
    if (stopping) await backgroundJobs?.stop()
  } else await disconnectDatabase()
} catch (error) {
  logFailure('Application startup failed', error)
  await shutdown('startupFailure', 1)
}
