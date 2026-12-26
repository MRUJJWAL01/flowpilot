import { User } from '../../models/User.js'
import { ACCOUNT_STATUS } from '../../constants/accountStatus.js'
import { ApiError } from '../../utils/ApiError.js'
import { AUTH_ERRORS } from '../../constants/authErrors.js'
import { logs } from '../../config/logger.js'

export function serializeUser(user) {
  return { id: String(user._id || user.id), name: user.name, email: user.email, role: user.role,
    status: user.status, createdAt: new Date(user.createdAt).toISOString() }
}
export async function updateProfile(auth, input) {
  const user = await User.findOneAndUpdate({ _id: auth.userId, authVersion: auth.authVersion, status: ACCOUNT_STATUS.ACTIVE },
    { $set: { name: input.name } }, { returnDocument: 'after', runValidators: true }).lean()
  if (!user) throw new ApiError(401, 'Please log in again', AUTH_ERRORS.SESSION_REVOKED)
  logs.info({ userId: auth.userId }, 'User profile updated')
  return serializeUser(user)
}
