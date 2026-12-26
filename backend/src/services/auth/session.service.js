import mongoose from 'mongoose'
import { RefreshSession } from '../../models/RefreshSession.js'
import { User } from '../../models/User.js'
import { ACCOUNT_STATUS } from '../../constants/accountStatus.js'
import { AUTH_ERRORS } from '../../constants/authErrors.js'
import { authConfig } from '../../config/auth.js'
import { logs, logFailure } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'
import { equalHashes, hashToken, tokenId } from '../../utils/crypto.js'
import { issueAccessToken, issueRefreshToken, verifyAccessToken, verifyRefreshToken } from './token.service.js'

export async function createSession(user, userAgent) {
  const issuedAt = new Date(Math.floor(Date.now() / 1000) * 1000)
  const expiresAt = new Date(issuedAt.getTime() + authConfig.refreshSeconds * 1000)
  const sessionId = new mongoose.Types.ObjectId()
  const metadata = { userId: user._id, sessionId, authVersion: user.authVersion, issuedAt,
    jti: tokenId() }
  const refreshToken = issueRefreshToken({ ...metadata, expiresAt, jti: tokenId() })
  try {
    const session = await RefreshSession.create({
      _id: sessionId, userId: user._id, currentTokenHash: hashToken(refreshToken), authVersion: user.authVersion,
      rotationCounter: 0, userAgent: (userAgent || '').slice(0, 256), lastUsedAt: issuedAt, expiresAt,
    })
    const currentUser = await User.findOneAndUpdate(
      { _id: user._id, authVersion: user.authVersion, status: ACCOUNT_STATUS.ACTIVE },
      { $set: { lastLoginAt: new Date() } }, { returnDocument: 'after' }).lean()
    if (!currentUser) {
      await revokeSession(user._id, session._id, 'ACCOUNT_CHANGED')
      throw new ApiError(401, 'Please log in again', AUTH_ERRORS.SESSION_REVOKED)
    }
    logs.info({ userId: String(user._id), sessionId: String(sessionId) }, 'Authentication session created')
    return { accessToken: issueAccessToken(metadata), refreshToken, expiresAt, sessionId }
  } catch (error) {
    logFailure('Authentication session creation failed', error)
    throw error
  }
}

export async function revokeSession(userId, sessionId, reason) {
  await RefreshSession.updateOne({ _id: sessionId, userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokeReason: reason } })
}
export async function revokeOlderSessions(userId, currentVersion, reason) {
  try {
    await RefreshSession.updateMany({ userId, authVersion: { $lt: currentVersion }, revokedAt: null },
      { $set: { revokedAt: new Date(), revokeReason: reason } })
    logs.info({ userId: String(userId) }, 'Older authentication sessions revoked')
  } catch (error) {
    // authVersion is authoritative even when best-effort session cleanup is delayed.
    logFailure('Older session cleanup failed; version invalidation remains effective', error)
  }
}
async function rejectReplay(session) {
  await revokeSession(session.userId, session._id, 'TOKEN_REUSE')
  logs.error({ sessionId: String(session._id), userId: String(session.userId) }, 'Refresh token reuse detected; session family revoked')
  throw new ApiError(401, 'Your session is no longer active. Please log in again.', AUTH_ERRORS.TOKEN_REUSE_DETECTED)
}

export async function rotateSession(token) {
  const claims = verifyRefreshToken(token)
  const now = new Date()
  const [session, user] = await Promise.all([
    RefreshSession.findOne({ _id: claims.sid, userId: claims.sub }).select('+currentTokenHash').lean(),
    User.findById(claims.sub).select('status authVersion').lean(),
  ])
  if (!session || !user) throw new ApiError(401, 'Invalid session. Please log in again.', AUTH_ERRORS.INVALID_REFRESH_TOKEN)
  if (session.revokedAt) throw new ApiError(401, 'Your session has ended. Please log in again.', AUTH_ERRORS.SESSION_REVOKED)
  if (session.expiresAt <= now) throw new ApiError(401, 'Your session has expired. Please log in again.', AUTH_ERRORS.SESSION_EXPIRED)
  if (user.status !== ACCOUNT_STATUS.ACTIVE) throw new ApiError(401, 'Your account is disabled', AUTH_ERRORS.ACCOUNT_DISABLED)
  if (session.authVersion !== claims.ver || user.authVersion !== claims.ver) throw new ApiError(401, 'Please log in again', AUTH_ERRORS.SESSION_REVOKED)
  const suppliedHash = hashToken(token)
  if (session.rotationCounter !== claims.rot || !equalHashes(session.currentTokenHash, suppliedHash)) return rejectReplay(session)
  const replacement = issueRefreshToken({ userId: claims.sub, sessionId: claims.sid, authVersion: claims.ver,
    expiresAt: session.expiresAt, rotationCounter: claims.rot + 1 })
  const rotated = await RefreshSession.findOneAndUpdate({
    _id: session._id, userId: user._id, currentTokenHash: suppliedHash, rotationCounter: claims.rot,
    authVersion: claims.ver, revokedAt: null, expiresAt: { $gt: new Date() },
  }, { $set: { currentTokenHash: hashToken(replacement), lastUsedAt: now }, $inc: { rotationCounter: 1 } },
  { returnDocument: 'after' }).lean()
  if (!rotated) {
    const current = await RefreshSession.findOne({ _id: session._id, userId: user._id }).lean()
    if (current && !current.revokedAt && current.expiresAt > new Date() && current.rotationCounter !== claims.rot) return rejectReplay(current)
    throw new ApiError(401, 'Your session has ended. Please log in again.', AUTH_ERRORS.SESSION_REVOKED)
  }
  const unchangedUser = await User.exists({ _id: user._id, status: ACCOUNT_STATUS.ACTIVE, authVersion: claims.ver })
  if (!unchangedUser) {
    await revokeSession(user._id, session._id, 'ACCOUNT_CHANGED')
    throw new ApiError(401, 'Please log in again', AUTH_ERRORS.SESSION_REVOKED)
  }
  logs.info({ sessionId: claims.sid }, 'Refresh session rotated')
  return { accessToken: issueAccessToken({ userId: claims.sub, sessionId: claims.sid, authVersion: claims.ver }),
    refreshToken: replacement, expiresAt: session.expiresAt }
}

export async function logoutSession({ refreshToken, authorization }) {
  let claims
  try { if (refreshToken) claims = verifyRefreshToken(refreshToken) } catch { /* Invalid cookies are still cleared by the controller. */ }
  if (!claims) {
    const match = /^Bearer ([^\s]+)$/.exec(authorization || '')
    try { if (match) claims = verifyAccessToken(match[1]) } catch { /* Logout remains safe for expired access tokens. */ }
  }
  if (claims) {
    await revokeSession(claims.sub, claims.sid, 'LOGOUT')
    logs.info({ sessionId: claims.sid }, 'Authentication session logged out')
  }
}
