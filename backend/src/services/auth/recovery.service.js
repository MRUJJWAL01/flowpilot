import { User } from '../../models/User.js'
import { ACCOUNT_STATUS } from '../../constants/accountStatus.js'
import { AUTH_ERRORS } from '../../constants/authErrors.js'
import { env } from '../../config/env.js'
import { authConfig } from '../../config/auth.js'
import { logs, logFailure } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'
import { randomToken, hashToken } from '../../utils/crypto.js'
import { emailProvider } from '../../providers/email/email.provider.js'
import { hashPassword, verifyPassword } from './password.service.js'
import { revokeOlderSessions } from './session.service.js'

export async function forgotPassword(email) {
  const token = randomToken()
  const user = await User.findOneAndUpdate({ email, status: ACCOUNT_STATUS.ACTIVE }, {
    $set: { passwordReset: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + authConfig.resetMinutes * 60000) } },
  }, { returnDocument: 'after' }).select('email').lean()
  if (user) {
    const url = new URL('/reset-password', env.frontendUrl)
    url.hash = new URLSearchParams({ token }).toString()
    try {
      await emailProvider.sendPasswordResetEmail({ to: user.email, resetUrl: url.toString() })
    } catch (error) {
      logFailure('Password reset email was not delivered', error)
    }
  }
  logs.info('Password recovery request processed')
}
export async function resetPassword(input) {
  const tokenHash = hashToken(input.token)
  const now = new Date()
  const user = await User.findOne({ status: ACCOUNT_STATUS.ACTIVE,
    'passwordReset.tokenHash': tokenHash, 'passwordReset.expiresAt': { $gt: now } }).select('_id authVersion').lean()
  if (!user) throw new ApiError(400, 'Reset link is invalid or expired', AUTH_ERRORS.INVALID_RESET_TOKEN)
  const passwordHash = await hashPassword(input.password)
  const updated = await User.findOneAndUpdate({
    _id: user._id, status: ACCOUNT_STATUS.ACTIVE, authVersion: user.authVersion,
    'passwordReset.tokenHash': tokenHash, 'passwordReset.expiresAt': { $gt: new Date() },
  }, { $set: { passwordHash, passwordChangedAt: new Date() }, $inc: { authVersion: 1 }, $unset: { passwordReset: '' } },
  { returnDocument: 'after' }).select('_id authVersion').lean()
  if (!updated) throw new ApiError(400, 'Reset link is invalid or expired', AUTH_ERRORS.INVALID_RESET_TOKEN)
  await revokeOlderSessions(updated._id, updated.authVersion, 'PASSWORD_RESET')
  logs.info({ userId: String(updated._id) }, 'Password reset completed')
}
export async function changePassword(auth, input) {
  const user = await User.findOne({ _id: auth.userId, status: ACCOUNT_STATUS.ACTIVE, authVersion: auth.authVersion })
    .select('+passwordHash').lean()
  if (!user) throw new ApiError(401, 'Please log in again', AUTH_ERRORS.SESSION_REVOKED)
  if (!await verifyPassword(input.currentPassword, user.passwordHash)) {
    throw new ApiError(400, 'Current password is incorrect', AUTH_ERRORS.INVALID_CURRENT_PASSWORD)
  }
  if (input.currentPassword === input.newPassword) throw new ApiError(400, 'Choose a different password', AUTH_ERRORS.PASSWORD_UNCHANGED)
  const passwordHash = await hashPassword(input.newPassword)
  const updated = await User.findOneAndUpdate({
    _id: user._id, status: ACCOUNT_STATUS.ACTIVE, authVersion: user.authVersion, passwordHash: user.passwordHash,
  }, { $set: { passwordHash, passwordChangedAt: new Date() }, $inc: { authVersion: 1 }, $unset: { passwordReset: '' } },
  { returnDocument: 'after' }).select('_id authVersion').lean()
  if (!updated) throw new ApiError(409, 'Password changed. Please log in again.', 'PASSWORD_CHANGE_CONFLICT')
  await revokeOlderSessions(updated._id, updated.authVersion, 'PASSWORD_CHANGED')
  logs.info({ userId: auth.userId }, 'Password changed')
}
export async function logoutAll(auth) {
  const user = await User.findOneAndUpdate({ _id: auth.userId, status: ACCOUNT_STATUS.ACTIVE, authVersion: auth.authVersion },
    { $inc: { authVersion: 1 } }, { returnDocument: 'after' }).select('_id authVersion').lean()
  if (!user) throw new ApiError(401, 'Please log in again', AUTH_ERRORS.SESSION_REVOKED)
  await revokeOlderSessions(user._id, user.authVersion, 'LOGOUT_ALL')
  logs.info({ userId: auth.userId }, 'All older sessions invalidated')
}
