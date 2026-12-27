import mongoose from 'mongoose'
import { createHash } from 'node:crypto'
import { Website } from '../../models/Website.js'
import { User } from '../../models/User.js'
import { Subscription } from '../../models/Subscription.js'
import { AuditRun } from '../../models/AuditRun.js'
import { PLANS } from '../../constants/plans.js'
import { effectivePlan } from '../billing/entitlement.service.js'
import { reconcileWebsiteEntitlements } from '../billing/websiteEntitlements.service.js'
import { nextEligibleAuditAt } from '../audit/schedulePolicy.service.js'
import { normalizeWebsiteUrl, validatePublicWebsite } from './safeHttp.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { AuditError } from '../audit/auditErrors.js'
import { logs, logFailure } from '../../config/logger.js'
const receipt = (site) => ({ websiteId: String(site._id), accepted: true })
const tx = { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 5000 }
export function serializeWebsite(site) {
  return { id: String(site._id), name: site.name, originalUrl: site.originalUrl, url: site.url, status: site.status,
    auditIntervalMinutes: site.auditIntervalMinutes, lastAuditAt: site.lastAuditAt || null, nextAuditAt: site.nextAuditAt || null,
    validatedAt: site.validatedAt || null, createdAt: site.createdAt, updatedAt: site.updatedAt }
}
async function entitlements(userId, session) {
  const plan = effectivePlan(await Subscription.findOne({ userId }).session(session).lean())
  return { plan, ...PLANS[plan] }
}
async function ownerLock(userId, session) {
  const user = await User.findOne({ _id: userId, status: 'ACTIVE' }).select('updatedAt').session(session).lean()
  if (!user) throw new ApiError(403, 'This account is not active', 'ACCOUNT_DISABLED')
  await User.updateOne({ _id: userId, status: 'ACTIVE' }, { $set: {
    updatedAt: new Date(Math.max(Date.now(), new Date(user.updatedAt).getTime() + 1)) } }, { session, timestamps: false })
}
async function capacity(userId, allowed, session) {
  const count = await Website.countDocuments({ userId, status: 'ACTIVE' }).session(session)
  if (allowed.maxWebsites !== null && count >= allowed.maxWebsites) throw new ApiError(403,
    'Your plan allows ' + allowed.maxWebsites + ' active website(s). Pause one or upgrade your plan.', 'PLAN_WEBSITE_LIMIT')
}
function intervalAllowed(interval, allowed) {
  if (interval < allowed.minAuditIntervalMinutes) throw new ApiError(403,
    'Your plan requires an interval of at least ' + allowed.minAuditIntervalMinutes + ' minutes.', 'PLAN_AUDIT_INTERVAL_LIMIT',
    [{ field: 'auditIntervalMinutes', message: 'Use at least ' + allowed.minAuditIntervalMinutes + ' minutes' }])
}
function normalized(value) {
  try { return normalizeWebsiteUrl(value) }
  catch (error) { if (error instanceof AuditError) throw new ApiError(400, error.message, error.code, [{ field: 'url', message: error.message }]); throw error }
}
async function validated(value) {
  try { return await validatePublicWebsite(value) }
  catch (error) { if (error instanceof AuditError) throw new ApiError(error.code === 'REQUEST_BUSY' ? 503 : 400, error.message, error.code,
    [{ field: 'url', message: error.message }]); throw error }
}
function replay(site, hash) {
  if (site.createPayloadHash !== hash) throw new ApiError(409, 'This key was used with different website details', 'IDEMPOTENCY_CONFLICT')
  return receipt(site)
}
async function owned(userId, websiteId, session = null, includeDeleted = false) {
  const site = await Website.findOne({ _id: websiteId, userId, ...(!includeDeleted ? { status: { $ne: 'DELETED' } } : {}) }).session(session).lean()
  if (!site) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
  return site
}
export async function createWebsite(userId, input, key) {
  const url = normalized(input.url)
  const digest = createHash('sha256').update(JSON.stringify({ name: input.name, url, auditIntervalMinutes: input.auditIntervalMinutes })).digest('hex')
  const previous = await Website.findOne({ userId, createKey: key }).select('+createPayloadHash').lean()
  if (previous) return replay(previous, digest)
  if (await Website.exists({ userId, url, status: { $in: ['ACTIVE', 'PAUSED'] } })) throw new ApiError(409, 'You already monitor this website URL', 'WEBSITE_DUPLICATE')
  const allowed = await entitlements(userId, null)
  intervalAllowed(input.auditIntervalMinutes, allowed)
  await capacity(userId, allowed, null)
  const observation = await validated(url)
  try {
    const result = await mongoose.connection.transaction(async (session) => {
      await ownerLock(userId, session)
      const repeated = await Website.findOne({ userId, createKey: key }).select('+createPayloadHash').session(session).lean()
      if (repeated) return replay(repeated, digest)
      const current = await entitlements(userId, session)
      intervalAllowed(input.auditIntervalMinutes, current)
      await capacity(userId, current, session)
      const [site] = await Website.create([{ userId, name: input.name, originalUrl: input.url, url: observation.url,
        auditIntervalMinutes: input.auditIntervalMinutes, status: 'ACTIVE', validatedAt: observation.validatedAt,
        nextAuditAt: new Date(), createKey: key, createPayloadHash: digest }], { session })
      return receipt(site)
    }, tx)
    logs.info({ websiteId: result.websiteId }, 'Website registered with an immediately due audit')
    return result
  } catch (error) {
    const repeated = await Website.findOne({ userId, createKey: key }).select('+createPayloadHash').lean()
    if (repeated) return replay(repeated, digest)
    if (error.code === 11000) throw new ApiError(409, 'You already monitor this website URL', 'WEBSITE_DUPLICATE')
    logFailure('Website creation failed', error); throw error
  }
}
export async function listWebsites(userId, query) {
  await reconcileWebsiteEntitlements(userId)
  const filter = { userId, status: query.status || { $ne: 'DELETED' } }
  if (query.search) {
    const escaped = query.search.replace(/[^a-zA-Z0-9_\s]/g, '\\$&')
    filter.$or = [{ name: { $regex: escaped, $options: 'i' } }, { url: { $regex: escaped, $options: 'i' } }]
  }
  const [sites, total, active, allowed] = await Promise.all([
    Website.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    Website.countDocuments(filter), Website.countDocuments({ userId, status: 'ACTIVE' }), entitlements(userId, null),
  ])
  const latest = sites.length ? await AuditRun.aggregate([{ $match: { userId: new mongoose.Types.ObjectId(userId), websiteId: { $in: sites.map((site) => site._id) } } },
    { $sort: { createdAt: -1, _id: -1 } }, { $group: { _id: '$websiteId', auditId: { $first: '$_id' }, status: { $first: '$status' },
      overallScore: { $first: '$overallScore' }, createdAt: { $first: '$createdAt' } } }]) : []
  logs.info({ count: sites.length }, 'Owned websites listed')
  return { websites: sites.map((site) => {
    const audit = latest.find((run) => String(run._id) === String(site._id))
    return { ...serializeWebsite(site), latestAudit: audit ? { id: String(audit.auditId), status: audit.status, overallScore: audit.overallScore ?? null, createdAt: audit.createdAt } : null }
  }), entitlements: allowed, usage: { active, limit: allowed.maxWebsites },
  meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } }
}
export async function getWebsite(userId, websiteId) {
  await reconcileWebsiteEntitlements(userId)
  const site = await owned(userId, websiteId)
  logs.info({ websiteId }, 'Owned website details retrieved')
  return { website: serializeWebsite(site), entitlements: await entitlements(userId, null) }
}
export async function updateWebsite(userId, websiteId, input) {
  const observed = await owned(userId, websiteId)
  const url = input.url === undefined ? observed.url : normalized(input.url)
  const changedUrl = url !== observed.url
  const observation = changedUrl ? await validated(url) : null
  try {
    const site = await mongoose.connection.transaction(async (session) => {
      await ownerLock(userId, session)
      const current = await owned(userId, websiteId, session)
      if (current.url !== observed.url) throw new ApiError(409, 'Website changed. Reload and try again.', 'WEBSITE_CHANGED')
      if (changedUrl && await AuditRun.exists({ websiteId, status: { $in: ['QUEUED', 'RUNNING'] } }).session(session)) {
        throw new ApiError(409, 'Wait for the current audit to finish before changing the URL', 'AUDIT_ALREADY_ACTIVE')
      }
      const allowed = await entitlements(userId, session)
      const interval = input.auditIntervalMinutes ?? Math.max(current.auditIntervalMinutes, allowed.minAuditIntervalMinutes)
      intervalAllowed(interval, allowed)
      const latest = await AuditRun.findOne({ userId, websiteId }).sort({ createdAt: -1, _id: -1 }).select('startedAt createdAt').session(session).lean()
      const next = nextEligibleAuditAt({ ...current, auditIntervalMinutes: interval }, allowed, latest)
      return Website.findOneAndUpdate({ _id: websiteId, userId }, { $set: {
        ...(input.name !== undefined ? { name: input.name } : {}), auditIntervalMinutes: interval,
        ...(observation ? { originalUrl: input.url, url: observation.url, validatedAt: observation.validatedAt } : {}),
        nextAuditAt: current.status === 'ACTIVE' ? new Date(Math.max(Date.now(), next.getTime())) : null } },
      { session, returnDocument: 'after', runValidators: true }).lean()
    }, tx)
    logs.info({ websiteId }, 'Website settings updated'); return { website: serializeWebsite(site) }
  } catch (error) { if (error.code === 11000) throw new ApiError(409, 'You already monitor this website URL', 'WEBSITE_DUPLICATE'); logFailure('Website update failed', error); throw error }
}
export async function changeWebsiteStatus(userId, websiteId, status) {
  const site = await mongoose.connection.transaction(async (session) => {
    await ownerLock(userId, session)
    const current = await owned(userId, websiteId, session, status === 'DELETED')
    if (current.status === status) return current
    const allowed = await entitlements(userId, session)
    if (status === 'ACTIVE') await capacity(userId, allowed, session)
    const interval = Math.max(current.auditIntervalMinutes, allowed.minAuditIntervalMinutes)
    const latest = await AuditRun.findOne({ userId, websiteId }).sort({ createdAt: -1, _id: -1 }).select('startedAt createdAt').session(session).lean()
    const next = nextEligibleAuditAt({ ...current, auditIntervalMinutes: interval }, allowed, latest)
    return Website.findOneAndUpdate({ _id: websiteId, userId }, { $set: { status, auditIntervalMinutes: interval,
      nextAuditAt: status === 'ACTIVE' ? new Date(Math.max(Date.now(), next.getTime())) : null } },
    { session, returnDocument: 'after', runValidators: true }).lean()
  }, tx)
  logs.info({ websiteId, status }, 'Website monitoring status changed')
  return { website: serializeWebsite(site) }
}
