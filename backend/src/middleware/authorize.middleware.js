import { ApiError } from '../utils/ApiError.js'
import { AUTH_ERRORS } from '../constants/authErrors.js'

export const authorize = (...roles) => (req, res, next) => {
  if (!req.auth) return next(new ApiError(401, 'Please log in to continue', AUTH_ERRORS.AUTH_REQUIRED))
  if (!roles.includes(req.auth.role)) return next(new ApiError(403, 'You do not have permission to access this resource', AUTH_ERRORS.FORBIDDEN))
  next()
}
