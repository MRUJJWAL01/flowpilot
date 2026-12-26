import jwt from 'jsonwebtoken'
import { authConfig } from '../../config/auth.js'
import { tokenId } from '../../utils/crypto.js'
import { ApiError } from '../../utils/ApiError.js'
import { AUTH_ERRORS } from '../../constants/authErrors.js'

export function issueAccessToken({ userId, sessionId, authVersion, issuedAt = new Date(), jti = tokenId() }) {
  const iat = Math.floor(issuedAt.getTime() / 1000)
  return jwt.sign({ sub: String(userId), sid: String(sessionId), ver: authVersion, typ: 'access', jti, iat,
    exp: iat + authConfig.accessSeconds }, authConfig.accessSecret,
  { algorithm: authConfig.algorithm, issuer: authConfig.issuer, audience: authConfig.accessAudience })
}
export function issueRefreshToken({ userId, sessionId, authVersion, expiresAt, rotationCounter = 0, issuedAt = new Date(), jti = tokenId() }) {
  return jwt.sign({ sub: String(userId), sid: String(sessionId), ver: authVersion, typ: 'refresh',
    rot: rotationCounter, jti, iat: Math.floor(issuedAt.getTime() / 1000), exp: Math.floor(expiresAt.getTime() / 1000) },
  authConfig.refreshSecret, { algorithm: authConfig.algorithm, issuer: authConfig.issuer, audience: authConfig.refreshAudience })
}
function verify(token, type) {
  const refresh = type === 'refresh'
  const invalidCode = refresh ? AUTH_ERRORS.INVALID_REFRESH_TOKEN : AUTH_ERRORS.INVALID_ACCESS_TOKEN
  try {
    if (typeof token !== 'string' || token.length > 4096) throw new Error('Invalid token format')
    const payload = jwt.verify(token, refresh ? authConfig.refreshSecret : authConfig.accessSecret, {
      algorithms: [authConfig.algorithm], issuer: authConfig.issuer,
      audience: refresh ? authConfig.refreshAudience : authConfig.accessAudience,
    })
    if (typeof payload !== 'object' || payload.typ !== type ||
        !/^[a-f0-9]{24}$/.test(payload.sub) || !/^[a-f0-9]{24}$/.test(payload.sid) ||
        !Number.isSafeInteger(payload.ver) || payload.ver < 0 ||
        typeof payload.jti !== 'string' || !payload.jti.length ||
        !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp) || payload.exp <= payload.iat ||
        payload.iat > Math.floor(Date.now() / 1000) ||
        (refresh && (!Number.isSafeInteger(payload.rot) || payload.rot < 0))) throw new Error('Invalid token claims')
    return payload
  } catch (error) {
    if (error.name === 'TokenExpiredError') throw new ApiError(401, 'Your session has expired. Please log in again.',
      refresh ? AUTH_ERRORS.SESSION_EXPIRED : AUTH_ERRORS.ACCESS_TOKEN_EXPIRED)
    throw new ApiError(401, 'Invalid authentication token', invalidCode)
  }
}
export const verifyAccessToken = (token) => verify(token, 'access')
export const verifyRefreshToken = (token) => verify(token, 'refresh')
