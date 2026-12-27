import mongoose from 'mongoose'
import { beforeAll, beforeEach, afterAll, inject } from 'vitest'
import { Website } from '../../src/models/Website.js'
import { User } from '../../src/models/User.js'
import { RefreshSession } from '../../src/models/RefreshSession.js'
import { Subscription } from '../../src/models/Subscription.js'
import { BillingEvent } from '../../src/models/BillingEvent.js'

export const testMongoUri = inject('testMongoUri')
export function useTestDatabase() {
  beforeAll(async () => {
    if (!testMongoUri) return
    const url = new URL(testMongoUri)
    if (!url.pathname.startsWith('/flowpilot_test_') ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('Unsafe test database')
    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 3000 })
    await Promise.all([User.createIndexes(), RefreshSession.createIndexes(), Subscription.createIndexes(), BillingEvent.createIndexes()])
  })
  beforeEach(async () => {
    if (testMongoUri) await Promise.all([User.deleteMany({}), RefreshSession.deleteMany({}), Subscription.deleteMany({}), BillingEvent.deleteMany({}), Website.deleteMany({})])
  })
  afterAll(async () => { await mongoose.disconnect() })
}
