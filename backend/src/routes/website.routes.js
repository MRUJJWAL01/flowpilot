import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/auth.middleware.js'
import { csrfProtection, noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { createApiRateLimiter } from '../middleware/rateLimit.middleware.js'
import { auditKeySchema } from '../services/audit/auditQueue.service.js'
import { ApiError } from '../utils/ApiError.js'
import { logs } from '../config/logger.js'
import { createWebsiteSchema, updateWebsiteSchema, websiteParams, websiteQuery } from '../validators/website.validator.js'
import { list, create, details, update, status, archive } from '../controllers/website.controller.js'
const router = Router()
const empty = z.strictObject({})
router.use(noStore, authenticate)
const expensive = createApiRateLimiter({ windowMs: 60000, limit: 20, keyGenerator: (req) => req.auth.userId })
router.get('/', validate({ query: websiteQuery }), list)
router.post('/', csrfProtection({ requiresBody: true }), expensive, validate({ body: createWebsiteSchema, query: empty }), (req, _res, next) => {
  const key = auditKeySchema.safeParse(req.get('Idempotency-Key'))
  if (!key.success) { logs.error('Invalid website idempotency key'); return next(new ApiError(400, 'Provide a valid Idempotency-Key header', 'INVALID_IDEMPOTENCY_KEY')) }
  req.websiteKey = key.data
  logs.info('Website creation request validated')
  next()
}, create)
router.get('/:websiteId', validate({ params: websiteParams, query: empty }), details)
router.patch('/:websiteId', csrfProtection({ requiresBody: true }), expensive,
  validate({ params: websiteParams, query: empty, body: updateWebsiteSchema }), update)
router.patch('/:websiteId/status', csrfProtection({ requiresBody: true }),
  validate({ params: websiteParams, query: empty, body: z.strictObject({ status: z.enum(['ACTIVE', 'PAUSED']) }) }), status)
router.delete('/:websiteId', csrfProtection(), validate({ params: websiteParams, query: empty, body: empty.optional() }), archive)
export default router
