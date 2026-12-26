import { authConfig } from '../config/auth.js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { AUTH_ERRORS } from '../constants/authErrors.js'

export function csrfProtection({ requiresBody = false } = {}) {
  return (req, res, next) => {
    const origin = req.get('Origin')
    if ((origin && !env.frontendOrigins.includes(origin)) ||
        (!origin && req.get('Sec-Fetch-Site')) ||
        req.get(authConfig.csrfHeader) !== authConfig.csrfValue) {
      return next(new ApiError(403, 'Request verification failed', AUTH_ERRORS.CSRF_VALIDATION_FAILED))
    }
    const hasBody = Number(req.get('Content-Length')) > 0 || req.get('Transfer-Encoding')
    if ((requiresBody || hasBody) && !req.is('application/json')) {
      return next(new ApiError(415, 'Use application/json for this request', 'UNSUPPORTED_MEDIA_TYPE'))
    }
    next()
  }
}
export function noStore(req, res, next) {
  res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' })
  next()
}
