import mongoose from 'mongoose'
import { getUserEntitlements } from '../billing/entitlement.service.js'
import { effectivePlanStages } from '../dashboard/summary.service.js'
import { User } from '../../models/User.js'
import { ROLES } from '../../constants/roles.js'
import { ACCOUNT_STATUS } from '../../constants/accountStatus.js'
import { AUTH_ERRORS } from '../../constants/authErrors.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'
import { serializeUser } from '../users/user.service.js'
import { revokeOlderSessions } from '../auth/session.service.js'
import { hashPassword } from '../auth/password.service.js'
import { registerSchema } from '../../validators/auth.validator.js'

export async function listUsers(query) {
  const filter = {}
  if (query.status) filter.status = query.status
  if (query.role) filter.role = query.role
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    filter.$or = [{ name: { $regex: escaped, $options: 'i' } }, { email: { $regex: escaped, $options: 'i' } }]
  }
  const [result] = await User.aggregate([{ $match: filter }, ...effectivePlanStages(),
    ...(query.plan ? [{ $match: { plan: query.plan } }] : []),
    { $facet: { users: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (query.page - 1) * query.limit },
      { $limit: query.limit }, { $project: { name: 1, email: 1, role: 1, status: 1, createdAt: 1, updatedAt: 1,
        lastLoginAt: 1, passwordChangedAt: 1, plan: 1 } }], total: [{ $count: 'count' }] } }])
  const Website = mongoose.models.Website
  const ids = result.users.map((user) => user._id)
  const counts = Website ? await Website.aggregate([{ $match: { userId: { $in: ids }, status: { $ne: 'DELETED' } } },
    { $group: { _id: '$userId', count: { $sum: 1 } } }]) : null
  const users = result.users.map((user) => ({ ...serializeUser(user), plan: user.plan,
    websiteCount: counts ? counts.find((value) => String(value._id) === String(user._id))?.count || 0 : null }))
  const total = result.total[0]?.count || 0
  logs.info({ count: users.length }, 'Administrative users listed')
  return { users, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } }
}
export async function getUser(userId) {
  const user = await User.findById(userId).lean()
  if (!user) throw new ApiError(404, 'User not found', AUTH_ERRORS.USER_NOT_FOUND)
  const Website = mongoose.models.Website
  const [entitlements, websiteCount] = await Promise.all([getUserEntitlements(userId),
    Website ? Website.countDocuments({ userId, status: { $ne: 'DELETED' } }) : null])
  logs.info('Administrative account details retrieved')
  return { ...serializeUser(user), plan: entitlements.plan, websiteCount }
}

export async function changeAccountStatus(actor, userId, status) {
  const current = await User.findById(userId).lean()
  if (!current) throw new ApiError(404, 'User not found', AUTH_ERRORS.USER_NOT_FOUND)
  if (current.role !== ROLES.USER || userId === actor.userId) {
    throw new ApiError(403, 'Administrative accounts cannot be changed through this endpoint', AUTH_ERRORS.FORBIDDEN)
  }
  if (current.status === status) return serializeUser(current)
  const disabled = status === ACCOUNT_STATUS.DISABLED
  const update = disabled
    ? { $set: { status, disabledAt: new Date() }, $inc: { authVersion: 1 }, $unset: { passwordReset: '' } }
    : { $set: { status }, $unset: { disabledAt: '' } }
  const user = await User.findOneAndUpdate({
    _id: userId, role: ROLES.USER, status: current.status, authVersion: current.authVersion,
  }, update, { returnDocument: 'after' }).lean()
  if (!user) {
    const latest = await User.findById(userId).lean()
    if (latest?.role === ROLES.USER && latest.status === status) return serializeUser(latest)
    throw new ApiError(409, 'Account changed. Please reload and try again.', 'ACCOUNT_CHANGED')
  }
  if (disabled) await revokeOlderSessions(user._id, user.authVersion, 'ACCOUNT_DISABLED')
  logs.info({ userId, status }, 'User account status updated')
  return serializeUser(user)
}
export async function createAdministrator(input) {
  const parsed = registerSchema.safeParse(input)
  if (!parsed.success) throw new ApiError(400, 'Check administrator name, email and password', 'VALIDATION_ERROR')
  const passwordHash = await hashPassword(parsed.data.password)
  try {
    const user = await User.create({ name: parsed.data.name, email: parsed.data.email, passwordHash,
      role: ROLES.ADMIN, status: ACCOUNT_STATUS.ACTIVE })
    logs.info({ userId: String(user._id) }, 'Administrator created')
    return serializeUser(user)
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An account with this email already exists', AUTH_ERRORS.EMAIL_ALREADY_REGISTERED)
    throw error
  }
}
