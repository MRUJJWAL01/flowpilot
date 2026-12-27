import { rateLimit } from 'express-rate-limit'
import { authConfig } from '../config/auth.js'
import { privateDigest } from '../utils/crypto.js'
import { ApiError } from '../utils/ApiError.js'

export function createAuthRateLimiter({ limit, windowMs = authConfig.rateLimit.windowMs, keyGenerator, skipSuccessfulRequests = false } = {}) {
  return rateLimit({
    // Express resolves bounded X-Forwarded-For; RFC Forwarded is intentionally not an identity source.
    validate: { forwardedHeader: false },
    windowMs, limit, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res, next) => next(new ApiError(429, 'Too many attempts. Please try again later.', 'RATE_LIMIT_EXCEEDED')),
  })
}
const accountKey = (req) => privateDigest(req.validated.body.email)
export const registerLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.registerMax })
export const loginLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.loginMax, skipSuccessfulRequests: true })
export const loginAccountLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.loginMax, keyGenerator: accountKey, skipSuccessfulRequests: true })
export const forgotLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.forgotMax })
export const forgotAccountLimiter = createAuthRateLimiter({ limit: 1, windowMs: authConfig.rateLimit.accountCooldownMs, keyGenerator: accountKey })
export const resetLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.resetMax })
export const refreshLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.refreshMax, windowMs: 60000 })
export const changePasswordLimiter = createAuthRateLimiter({ limit: authConfig.rateLimit.changeMax, keyGenerator: (req) => req.auth.userId })
