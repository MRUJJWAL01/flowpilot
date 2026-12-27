import { randomUUID } from 'node:crypto'
import { performancePending } from '../performance/performance.service.js'
import { AuditRun } from '../../models/AuditRun.js'
import { User } from '../../models/User.js'
import { Subscription } from '../../models/Subscription.js'
import { env } from '../../config/env.js'
import { logs, logFailure } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'
import { getUserEntitlements } from '../billing/entitlement.service.js'
import { assertAuditWebsiteOwner } from '../audit/websiteAccess.service.js'
import { assertAIConfiguration, generateOpenRouterSuggestions } from '../../providers/ai/openrouter.provider.js'
import { AIError } from './aiErrors.js'

const maxAttempts = () => env.ai.maxRetries + 1
const privateFields = '+ai.executionToken +ai.retryKeys'
const receipt = (auditId) => ({ auditId: String(auditId), status: 'PENDING' })
function configError(error) { return new ApiError(503, error.message, error.code) }
async function assertAIAccount(userId) {
  if (!await User.exists({ _id: userId, status: 'ACTIVE' })) throw new ApiError(403, 'This account is not active', 'ACCOUNT_DISABLED')
  const entitlements = await getUserEntitlements(userId)
  if (!entitlements.aiEnabled) throw new ApiError(403, 'AI suggestions require Pro or Business', 'AI_PLAN_REQUIRED')
  return entitlements
}
async function ownedAudit(userId, websiteId, auditId) {
  await assertAuditWebsiteOwner(userId, websiteId)
  const run = await AuditRun.findOne({ _id: auditId, websiteId, userId }).select(privateFields).lean()
  if (!run) throw new ApiError(404, 'Audit not found', 'AUDIT_NOT_FOUND')
  await assertAIAccount(userId)
  if (run.status !== 'COMPLETED') throw new ApiError(409, 'Complete the audit before requesting suggestions', 'AUDIT_INCOMPLETE')
  return run
}
export function serializeAI(run) {
  const ai = run.ai
  return { auditId: String(run._id), status: ai?.status || 'PENDING', summary: ai?.summary || null,
    recommendations: ai?.status === 'COMPLETED' ? ai.recommendations || [] : [],
    provider: ai?.provider || null, model: ai?.model || null, generatedAt: ai?.generatedAt || null,
    attemptCount: ai?.attemptCount || 0, errorCode: ai?.errorCode || null, errorMessage: ai?.errorMessage || null,
    nextAttemptAt: ai?.nextAttemptAt || null,
    canRetry: (!ai || ai.status === 'FAILED' || ai.status === 'NOT_ELIGIBLE' ||
      (ai.status === 'PROCESSING' && ai.leaseExpiresAt <= new Date())) && (ai?.attemptCount || 0) < maxAttempts() }
}
export async function readAISuggestions(userId, websiteId, auditId) {
  const run = await ownedAudit(userId, websiteId, auditId)
  if (run.ai?.status !== 'COMPLETED') {
    try { assertAIConfiguration() } catch (error) { throw configError(error) }
  }
  logs.info({ auditId: String(auditId) }, 'AI suggestions retrieved')
  return serializeAI(run)
}
export async function retryAISuggestions(userId, websiteId, auditId, key) {
  const run = await ownedAudit(userId, websiteId, auditId)
  const existing = await AuditRun.findOne({ userId, 'ai.retryKeys': key }).select('_id').lean()
  if (existing) {
    if (String(existing._id) !== String(auditId)) throw new ApiError(409, 'This key was used for another audit', 'IDEMPOTENCY_CONFLICT')
    return receipt(auditId)
  }
  try { assertAIConfiguration() } catch (error) { throw configError(error) }
  if ((run.ai?.attemptCount || 0) >= maxAttempts()) throw new ApiError(409, 'AI retry attempts are exhausted. Run a new eligible audit.', 'AI_ATTEMPTS_EXHAUSTED')
  const now = new Date()
  let updated
  try {
    if (!run.ai) {
      updated = await AuditRun.findOneAndUpdate({ _id: auditId, userId, status: 'COMPLETED', ai: { $exists: false } },
        { $set: { ai: { status: 'PENDING', attemptCount: 0, provider: 'openrouter', model: env.ai.model,
          retryKeys: [key], nextAttemptAt: now, recommendations: [] } } }, { returnDocument: 'after', runValidators: true })
    } else {
      if (run.ai.nextAttemptAt > now) throw new ApiError(429, 'Next AI attempt available at ' + run.ai.nextAttemptAt.toISOString(), 'AI_RETRY_DELAY')
      updated = await AuditRun.findOneAndUpdate({ _id: auditId, userId, status: 'COMPLETED',
        'ai.attemptCount': { $lt: maxAttempts() }, 'ai.retryKeys': { $ne: key },
        $or: [{ 'ai.status': { $in: ['FAILED', 'NOT_ELIGIBLE'] } }, { 'ai.status': 'PROCESSING', 'ai.leaseExpiresAt': { $lte: now } }] },
      { $set: { 'ai.status': 'PENDING', 'ai.nextAttemptAt': now, 'ai.retryable': false },
        $push: { 'ai.retryKeys': key }, $unset: { 'ai.executionToken': '', 'ai.leaseExpiresAt': '', 'ai.errorCode': '', 'ai.errorMessage': '' } },
      { returnDocument: 'after', runValidators: true })
    }
  } catch (error) {
    if (error.code !== 11000) throw error
    const prior = await AuditRun.findOne({ userId, 'ai.retryKeys': key }).select('_id').lean()
    if (String(prior?._id) === String(auditId)) return receipt(auditId)
    throw new ApiError(409, 'This key was used for another audit', 'IDEMPOTENCY_CONFLICT')
  }
  if (!updated) {
    if (await AuditRun.exists({ _id: auditId, userId, 'ai.retryKeys': key })) return receipt(auditId)
    throw new ApiError(409, 'AI analysis is already queued, processing or completed', 'AI_ALREADY_PROCESSING')
  }
  logs.info({ auditId: String(auditId) }, 'AI analysis queued by user')
  return receipt(auditId)
}
export async function queueAIForAudit(auditId) {
  const run = await AuditRun.findOne({ _id: auditId, status: 'COMPLETED' }).lean()
  if (!run || run.ai?.status === 'COMPLETED') return
  let eligible = false
  try { await assertAIAccount(run.userId); eligible = true } catch (error) {
    if (!['AI_PLAN_REQUIRED', 'ACCOUNT_DISABLED'].includes(error.code)) throw error
  }
  const value = { status: eligible ? 'PENDING' : 'NOT_ELIGIBLE', attemptCount: 0,
    provider: 'openrouter', model: env.ai.model, recommendations: [], retryKeys: [], nextAttemptAt: new Date() }
  await AuditRun.updateOne({ _id: run._id, ai: { $exists: false } }, { $set: { ai: value } }, { runValidators: true })
  if (eligible && run.ai?.status === 'NOT_ELIGIBLE') await AuditRun.updateOne({ _id: run._id, 'ai.status': 'NOT_ELIGIBLE' },
    { $set: { 'ai.status': 'PENDING', 'ai.nextAttemptAt': new Date() } })
  logs.info({ auditId: String(auditId), eligible }, 'AI audit eligibility recorded')
}
export async function orderedAICandidates(now = new Date(), limit = 100) {
  const subscriptions = await Subscription.find({ plan: { $in: ['PRO', 'BUSINESS'] }, status: 'ACTIVE',
    currentPeriodEnd: { $gt: now } }).select('userId plan').lean()
  if (!subscriptions.length) return []
  const active = await User.find({ _id: { $in: subscriptions.map((item) => item.userId) }, status: 'ACTIVE' }).select('_id').lean()
  const eligible = new Set(active.map((user) => String(user._id)))
  const owners = subscriptions.filter((item) => eligible.has(String(item.userId)))
  const business = owners.filter((item) => item.plan === 'BUSINESS').map((item) => item.userId)
  const ordinary = owners.filter((item) => item.plan === 'PRO').map((item) => item.userId)
  const filter = { status: 'COMPLETED', 'performance.status': { $nin: ['PENDING', 'PROCESSING'] }, $or: [
    { ai: { $exists: false } }, { 'ai.status': 'NOT_ELIGIBLE' },
    { 'ai.status': 'PENDING', 'ai.nextAttemptAt': { $lte: now } },
    { 'ai.status': 'PROCESSING', 'ai.leaseExpiresAt': { $lte: now } },
  ] }
  const high = business.length ? await AuditRun.find({ ...filter, userId: { $in: business } })
    .sort({ createdAt: 1, _id: 1 }).limit(limit).lean() : []
  const normal = ordinary.length && high.length < limit ? await AuditRun.find({ ...filter, userId: { $in: ordinary } })
    .sort({ createdAt: 1, _id: 1 }).limit(limit - high.length).lean() : []
  return [...high.map((run) => ({ ...run, jobPriority: 'high' })), ...normal.map((run) => ({ ...run, jobPriority: 'normal' }))]
}
export async function processAIAnalysis(auditId, { generate = generateOpenRouterSuggestions, signal } = {}) {
  await queueAIForAudit(auditId)
  const observed = await AuditRun.findOne({ _id: auditId, status: 'COMPLETED' }).lean()
  if (!observed || observed.ai?.status === 'COMPLETED' || performancePending(observed)) return
  try { await assertAIAccount(observed.userId); await assertAuditWebsiteOwner(observed.userId, observed.websiteId) } catch (error) {
    logs.error({ code: error.code || 'AI_ACCESS_FAILED' }, 'AI processing access check failed')
    return
  }
  const now = new Date()
  const claimed = await AuditRun.findOneAndUpdate({ _id: auditId, status: 'COMPLETED', 'ai.attemptCount': { $lt: maxAttempts() },
    $or: [{ 'ai.status': 'PENDING', 'ai.nextAttemptAt': { $lte: now } }, { 'ai.status': 'PROCESSING', 'ai.leaseExpiresAt': { $lte: now } }] },
  { $set: { 'ai.status': 'PROCESSING', 'ai.executionToken': randomUUID(),
    'ai.leaseExpiresAt': new Date(now.getTime() + env.ai.timeoutMs + 15000) }, $inc: { 'ai.attemptCount': 1 } },
  { returnDocument: 'after', runValidators: true }).select(privateFields).lean()
  if (!claimed) {
    await AuditRun.updateOne({ _id: auditId, 'ai.attemptCount': { $gte: maxAttempts() },
      $or: [{ 'ai.status': 'PENDING' }, { 'ai.status': 'PROCESSING', 'ai.leaseExpiresAt': { $lte: now } }] },
    { $set: { 'ai.status': 'FAILED', 'ai.retryable': false, 'ai.errorCode': 'AI_ATTEMPTS_EXHAUSTED',
      'ai.errorMessage': 'AI retry attempts are exhausted. Run a new eligible audit.' },
      $unset: { 'ai.executionToken': '', 'ai.leaseExpiresAt': '' } })
    return
  }
  const filter = () => ({ _id: auditId, status: 'COMPLETED', 'ai.status': 'PROCESSING',
    'ai.executionToken': claimed.ai.executionToken, 'ai.leaseExpiresAt': { $gt: new Date() } })
  try {
    const result = await generate(claimed, { signal })
    await assertAIAccount(claimed.userId)
    await assertAuditWebsiteOwner(claimed.userId, claimed.websiteId)
    const saved = await AuditRun.updateOne(filter(), { $set: { 'ai.status': 'COMPLETED', 'ai.summary': result.summary,
      'ai.recommendations': result.recommendations, 'ai.provider': result.provider, 'ai.model': result.model,
      'ai.generatedAt': new Date(), 'ai.retryable': false },
      $unset: { 'ai.executionToken': '', 'ai.leaseExpiresAt': '', 'ai.nextAttemptAt': '', 'ai.errorCode': '', 'ai.errorMessage': '' } },
    { runValidators: true })
    if (saved.modifiedCount) logs.info({ auditId: String(auditId) }, 'AI suggestions persisted')
  } catch (error) {
    const known = error instanceof AIError
    const retryable = known && error.retryable && claimed.ai.attemptCount < maxAttempts()
    try {
      await AuditRun.updateOne(filter(), { $set: { 'ai.status': retryable ? 'PENDING' : 'FAILED', 'ai.retryable': retryable,
        'ai.errorCode': known ? error.code : 'AI_GENERATION_FAILED',
        'ai.errorMessage': known ? error.message : 'AI suggestions could not be generated.',
        'ai.nextAttemptAt': new Date(Date.now() + Math.max(30000 * 2 ** (claimed.ai.attemptCount - 1), known ? error.retryAfterMs : 0)) },
      $unset: { 'ai.executionToken': '', 'ai.leaseExpiresAt': '' } }, { runValidators: true })
    } catch (failure) { logFailure('AI failure state could not be saved', failure) }
    logs.error({ auditId: String(auditId), code: known ? error.code : 'AI_GENERATION_FAILED' }, 'AI analysis failed; audit report remains completed')
  }
}
