import { User } from '../../models/User.js'
import { ROLES } from '../../constants/roles.js'
import { ACCOUNT_STATUS } from '../../constants/accountStatus.js'
import { AUTH_ERRORS } from '../../constants/authErrors.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'
import { hashPassword, verifyPassword, performDummyVerification } from './password.service.js'
import { createSession } from './session.service.js'
import { serializeUser } from '../users/user.service.js'

export async function register(input, context = {}) {
  if (await User.exists({ email: input.email })) {
    throw new ApiError(409, 'An account with this email already exists', AUTH_ERRORS.EMAIL_ALREADY_REGISTERED)
  }
  const passwordHash = await hashPassword(input.password)
  let user
  try {
    user = await User.create({ name: input.name, email: input.email, passwordHash,
      role: ROLES.USER, status: ACCOUNT_STATUS.ACTIVE })
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An account with this email already exists', AUTH_ERRORS.EMAIL_ALREADY_REGISTERED)
    throw error
  }
  try {
    const session = await createSession(user, context.userAgent)
    logs.info({ userId: String(user._id) }, 'User registered')
    return { user: serializeUser(user), authVersion: user.authVersion, ...session }
  } catch {
    logs.error({ userId: String(user._id) }, 'Account created but authentication session was not issued')
    throw new ApiError(503, 'Your account was created. Please log in to continue.', AUTH_ERRORS.REGISTRATION_SESSION_FAILED)
  }
}
export async function login(input, context = {}) {
  const user = await User.findOne({ email: input.email }).select('+passwordHash').lean()
  if (!user) {
    await performDummyVerification(input.password)
    throw new ApiError(401, 'Email or password is incorrect', AUTH_ERRORS.INVALID_CREDENTIALS)
  }
  if (!await verifyPassword(input.password, user.passwordHash)) {
    throw new ApiError(401, 'Email or password is incorrect', AUTH_ERRORS.INVALID_CREDENTIALS)
  }
  if (user.status !== ACCOUNT_STATUS.ACTIVE) throw new ApiError(403, 'Your account is disabled', AUTH_ERRORS.ACCOUNT_DISABLED)
  const session = await createSession(user, context.userAgent)
  logs.info({ userId: String(user._id) }, 'User logged in')
  return { user: serializeUser(user), authVersion: user.authVersion, ...session }
}
