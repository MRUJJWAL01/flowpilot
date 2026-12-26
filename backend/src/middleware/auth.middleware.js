import { User } from '../models/User.js'
import { RefreshSession } from '../models/RefreshSession.js'
import { ACCOUNT_STATUS } from '../constants/accountStatus.js'
import { AUTH_ERRORS } from '../constants/authErrors.js'
import { verifyAccessToken } from '../services/auth/token.service.js'
import { ApiError } from '../utils/ApiError.js'

export async function authenticate(req, res, next) {
  try {
    const authorization = req.get('Authorization')
    if (!authorization) throw new ApiError(401, 'Please log in to continue', AUTH_ERRORS.AUTH_REQUIRED)
    const match = /^Bearer ([^\s]+)$/.exec(authorization)
    if (!match) throw new ApiError(401, 'Invalid authentication token', AUTH_ERRORS.INVALID_ACCESS_TOKEN)
    const claims = verifyAccessToken(match[1])
    const [user, session] = await Promise.all([
      User.findById(claims.sub).select('name email role status authVersion createdAt').lean(),
      RefreshSession.findOne({ _id: claims.sid, userId: claims.sub, authVersion: claims.ver, revokedAt: null, expiresAt: { $gt: new Date() } }).lean(),
    ])
    if (!user) throw new ApiError(401, 'Please log in again', AUTH_ERRORS.INVALID_ACCESS_TOKEN)
    if (user.status !== ACCOUNT_STATUS.ACTIVE) throw new ApiError(403, 'Your account is disabled', AUTH_ERRORS.ACCOUNT_DISABLED)
    if (user.authVersion !== claims.ver || !session) throw new ApiError(401, 'Your session is no longer active. Please log in again.', AUTH_ERRORS.SESSION_REVOKED)
    req.auth = Object.freeze({ userId: String(user._id), sessionId: claims.sid, role: user.role, authVersion: user.authVersion })
    req.user = user
    next()
  } catch (error) {
    next(error)
  }
}
