import { Subscription } from '../models/Subscription.js'
import { BillingEvent } from '../models/BillingEvent.js'
import { logs, logFailure } from './logger.js'

export async function ensureBillingIndexes() {
  try {
    await Promise.all([Subscription.createIndexes(), BillingEvent.createIndexes()])
    logs.info('Billing indexes verified')
  } catch (error) {
    logFailure('Billing index initialization failed', error)
    throw error
  }
}
