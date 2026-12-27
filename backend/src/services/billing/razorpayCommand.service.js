import { createHash, randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { Subscription } from '../../models/Subscription.js'
import { BillingEvent } from '../../models/BillingEvent.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs, logFailure } from '../../config/logger.js'

export const billingHash = (value) => createHash('sha256').update(value).digest('hex')
export const pendingCheckoutFilter = { provider: 'razorpay', eventType: 'CHECKOUT_CREATED',
  processingStatus: { $in: ['PENDING', 'PROCESSING', 'UNCERTAIN', 'READY'] } }
export async function reserveRazorpayCommand(userId, eventType, key, input, fields = {}) {
  const providerEventId = eventType === 'WEBHOOK' ? 'webhook:' + key : billingHash([String(userId), eventType, key].join(':'))
  const payloadHash = billingHash(JSON.stringify(input))
  const filter = { provider: 'razorpay', providerEventId }
  let event = await BillingEvent.findOne(filter).select('+payloadHash').lean()
  if (!event) {
    try {
      event = (await BillingEvent.create({ ...filter, payloadHash, userId, eventType,
        processingStatus: 'PENDING', receivedAt: new Date(), plan: 'FREE', amountPaisa: 0,
        currency: 'INR', expectedRevision: 0, ...fields })).toObject()
    } catch (error) {
      if (error.code !== 11000) throw error
      event = await BillingEvent.findOne(filter).select('+payloadHash').lean()
      if (!event) throw new ApiError(409, 'Another checkout is pending. Continue or cancel it before selecting another plan.', 'CHECKOUT_ALREADY_PENDING')
    }
  }
  if (event.payloadHash !== payloadHash) throw new ApiError(409, 'Use a new request key for a different billing action.', 'IDEMPOTENCY_CONFLICT')
  return event
}
export async function withBillingLease(userId, eventId, execute) {
  try { await Subscription.updateOne({ userId }, { $setOnInsert: { userId } }, { upsert: true }) }
  catch (error) { if (error.code !== 11000) throw error }
  const token = randomUUID()
  const current = await Subscription.findOneAndUpdate({ userId, $or: [
    { operationExpiresAt: { $exists: false } }, { operationExpiresAt: { $lte: new Date() } },
  ] }, { $set: { operationToken: token, operationExpiresAt: new Date(Date.now() + 120000), operationEventId: eventId } },
  { returnDocument: 'after', runValidators: true }).lean()
  if (!current) throw new ApiError(409, 'Billing is being updated. Refresh shortly and retry the same request.', 'BILLING_BUSY')
  const filter = () => ({ userId, operationToken: token, operationExpiresAt: { $gt: new Date() } })
  const commit = async (work) => {
    try {
      return await mongoose.connection.transaction(async (session) => {
        const owned = await Subscription.findOneAndUpdate(filter(), { $inc: { revision: 1 } }, { session, returnDocument: 'after' }).lean()
        if (!owned) throw new ApiError(409, 'Billing changed. Refresh before continuing.', 'BILLING_LEASE_LOST')
        return work(session, owned)
      }, { writeConcern: { w: 'majority' }, readConcern: { level: 'snapshot' }, maxCommitTimeMS: 5000 })
    } catch (error) {
      if (error instanceof ApiError) throw error
      logFailure('Razorpay database transaction failed', error)
      throw new ApiError(503, 'Billing confirmation could not be saved. Retry the same request.',
        error.code === 20 ? 'BILLING_REQUIRES_REPLICA_SET' : 'BILLING_UNAVAILABLE')
    }
  }
  try {
    logs.info('Razorpay billing lease acquired')
    return await execute({ current, commit, filter })
  } finally {
    await Subscription.updateOne({ userId, operationToken: token },
      { $unset: { operationToken: '', operationExpiresAt: '', operationEventId: '' } })
  }
}
export async function markProviderAttempt(command, phase, subscriptionId) {
  const clearsPreviousId = phase === 'CREATING' && !subscriptionId
  await BillingEvent.updateOne({ _id: command._id }, { $set: { providerStatus: phase,
    ...(subscriptionId ? { providerSubscriptionId: subscriptionId } : {}), externalAttemptedAt: new Date(), processingStatus: 'PROCESSING' },
    ...(clearsPreviousId ? { $unset: { providerSubscriptionId: '' } } : {}) })
  command.providerStatus = phase
  command.externalAttemptedAt = new Date()
  if (subscriptionId) command.providerSubscriptionId = subscriptionId
  else if (clearsPreviousId) delete command.providerSubscriptionId
}
export async function clearProviderAttempt(command, phase) {
  await BillingEvent.updateOne({ _id: command._id }, { $set: { providerStatus: phase }, $unset: { externalAttemptedAt: '' } })
  command.providerStatus = phase
  delete command.externalAttemptedAt
}
export async function recordCommandFailure(command, error) {
  logs.error({ code: error.code || 'BILLING_UNAVAILABLE' }, 'Razorpay billing command failed')
  const rejected = ['RAZORPAY_OPERATION_UNSUPPORTED', 'RAZORPAY_AUTH_FAILED'].includes(error.code)
  if (rejected) delete command.externalAttemptedAt
  await BillingEvent.updateOne({ _id: command._id, processingStatus: { $ne: 'PROCESSED' } },
    { $set: { processingStatus: command.externalAttemptedAt ? 'UNCERTAIN' : error.statusCode >= 400 && error.statusCode < 500 ? 'FAILED' : 'PENDING',
      errorMessage: 'Provider confirmation is required. Retry the same request.' }, ...(rejected ? { $unset: { externalAttemptedAt: '' } } : {}) })
}
