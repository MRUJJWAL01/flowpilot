import express from 'express'
import { webhook } from './controllers/billing.controller.js'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import pinoHttp from 'pino-http'
import { env } from './config/env.js'
import { initializeDatabase } from './config/databaseStartup.js'
import { logs } from './config/logger.js'
import routes from './routes/index.js'
import { requestId } from './middleware/requestId.middleware.js'
import { createApiRateLimiter } from './middleware/rateLimit.middleware.js'
import { notFound } from './middleware/notFound.middleware.js'
import { errorHandler } from './middleware/error.middleware.js'
import { ApiError } from './utils/ApiError.js'
import { noStore } from './middleware/csrf.middleware.js'

export function createApp({ initialize = env.nodeEnv === 'test' ? undefined : initializeDatabase } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', env.trustProxy)
  if (env.nodeEnv !== 'test') logs.info({ trustProxy: env.trustProxy, source: env.proxySource }, 'HTTP proxy trust configured')
  app.use(requestId)
  app.use(pinoHttp({
    logger: logs,
    genReqId: (req) => req.id,
    customProps: (req) => ({ requestId: req.id }),
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, path: req.url?.split('?')[0] }),
      res: (res) => ({ statusCode: res.statusCode }),
      err: () => ({ message: 'Request processing failed' }),
    },
    customLogLevel: (req, res, error) => error || res.statusCode >= 500 ? 'error' : 'info',
  }))
  app.use(['/api/v1/auth', '/api/v1/users', '/api/v1/admin', '/api/v1/billing', '/api/v1/websites', '/api/v1/dashboard'], noStore)
  app.use(helmet())
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || env.frontendOrigins.includes(origin)) return callback(null, true)
      callback(new ApiError(403, 'Origin is not allowed', 'CORS_ORIGIN_DENIED'))
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-FlowPilot-CSRF', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-ID'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }))
  app.use(cookieParser())
  app.use('/api/v1', createApiRateLimiter())
  if (initialize) {
    app.use('/api/v1', async (req, res, next) => {
      if (req.path === '/health' || req.path === '/health/') return next()
      try {
        await initialize()
        next()
      } catch {
        next(new ApiError(503, 'FlowPilot API is not ready', 'DATABASE_UNAVAILABLE'))
      }
    })
  }
  app.post('/api/v1/billing/webhooks/razorpay', express.raw({ type: 'application/json', limit: env.bodyLimitBytes }), webhook)
  app.use(express.json({ limit: env.bodyLimitBytes }))
  app.use(express.urlencoded({ extended: false, limit: env.bodyLimitBytes, parameterLimit: 100 }))
  app.use('/api/v1', routes)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

export default createApp()
