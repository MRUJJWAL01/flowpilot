import { rateLimit } from 'express-rate-limit'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'

export function createApiRateLimiter(options = {}) {
  return rateLimit({
    // Express resolves bounded X-Forwarded-For; RFC Forwarded is intentionally not an identity source.
    validate: { forwardedHeader: false },
    windowMs: env.rateLimit.windowMs,
    limit: env.rateLimit.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Infrastructure probes must remain available after the general API quota is exhausted.
    skip: (req) => req.method === 'GET' && ['/health', '/ready'].includes(req.path),
    handler: (req, res, next) => next(new ApiError(429, 'Too many requests. Please try again later.', 'RATE_LIMIT_EXCEEDED')),
    ...options,
  })
}
