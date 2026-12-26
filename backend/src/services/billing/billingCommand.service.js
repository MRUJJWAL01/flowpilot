import { createHash } from 'node:crypto'
import mongoose from 'mongoose'
import { BillingEvent } from '../../models/BillingEvent.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs, logFailure } from '../../config/logger.js'

const hash = (value) => createHash('sha256').update(value).digest('hex')
function checkPayload(event, payloadHash) {
  if (event.payloadHash !== payloadHash) {
    throw new ApiError(409, 'Use a new request key for a different billing action', 'IDEMPOTENCY_CONFLICT')
  }
  return event
}
export async function executeBillingCommand(userId, eventType, key, input, execute) {
  const providerEventId = hash([String(userId), eventType, key].join(':'))
  const payloadHash = hash(JSON.stringify(input))
  const filter = { provider: 'mock', providerEventId }
  const read = () => BillingEvent.findOne(filter).select('+payloadHash').lean()
  try {
    const previous = await read()
    if (previous) return checkPayload(previous, payloadHash)
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const result = await mongoose.connection.transaction(async (session) => {
          const existing = await BillingEvent.findOne(filter).select('+payloadHash').session(session).lean()
          if (existing) return checkPayload(existing, payloadHash)
          const now = new Date()
          const fields = await execute(session, now)
          const [event] = await BillingEvent.create([{ ...fields, ...filter, userId, eventType, payloadHash,
            receivedAt: now, processedAt: now, processingStatus: 'PROCESSED' }], { session })
          return event.toObject()
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 5000 })
        logs.info({ userId: String(userId), eventType }, 'Mock billing command completed')
        return result
      } catch (error) {
        if (error.code === 11000) {
          const existing = await read()
          if (existing) return checkPayload(existing, payloadHash)
          if (attempt === 0) continue
        }
        throw error
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    logFailure('Billing transaction failed', error)
    if (error.code === 20 || error.codeName === 'IllegalOperation') {
      throw new ApiError(503, 'Billing requires a MongoDB replica set. Ask the administrator to configure it.', 'BILLING_REQUIRES_REPLICA_SET')
    }
    throw new ApiError(503, 'Billing is unavailable. Retry the same request when the connection returns.', 'BILLING_UNAVAILABLE')
  }
}
