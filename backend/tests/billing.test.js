import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, api, mutation, protectedGet } from './helpers/auth.js'
import { Subscription } from '../src/models/Subscription.js'
import { BillingEvent } from '../src/models/BillingEvent.js'
import { getUserEntitlements, canAddWebsite, validateAuditInterval, canUseAI, getQueuePriority } from '../src/services/billing/entitlement.service.js'
import { mockProvider } from '../src/providers/payment/mock.provider.js'

const base = '/api/v1/billing'
const post = (path, token, body, key = randomUUID()) =>
  mutation('post', base + path, { token }).set('Idempotency-Key', key).send(body)
const checkout = async (token, plan = 'PRO', key) => {
  const response = await post('/checkout', token, { plan }, key)
  expect(response.status, JSON.stringify(response.body)).toBe(201)
  return response.body.data.checkout
}
const finish = (token, item, outcome = 'SUCCEEDED', key) => post('/checkout/' + item.id + '/complete', token, { outcome }, key)
const activate = async (token, plan) => {
  const result = await finish(token, await checkout(token, plan))
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body.data
}

describe.skipIf(!testMongoUri)('core mock billing HTTP and entitlement boundaries', () => {
  useTestDatabase()

  it('gives new and existing users Free without changing authentication records', async () => {
    const user = await account()
    const response = await protectedGet(base + '/subscription', user.accessToken)
    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.data).toMatchObject({ subscription: { plan: 'FREE', status: 'ACTIVE' },
      entitlements: { maxWebsites: 1, minAuditIntervalMinutes: 1440, aiEnabled: false, jobPriority: 'normal' } })
    expect(await Subscription.countDocuments()).toBe(0)
  })

  it('exposes all plans and server-configured integer paisa pricing', async () => {
    const user = await account()
    const response = await protectedGet(base + '/plans', user.accessToken)
    expect(response.status).toBe(200)
    expect(response.body.data.mode).toBe('mock')
    expect(response.body.data.currency).toBe('INR')
    expect(response.body.data.plans.map((plan) => plan.code)).toEqual(['FREE', 'PRO', 'BUSINESS'])
    for (const plan of response.body.data.plans) expect(Number.isSafeInteger(plan.amountPaisa)).toBe(true)
    expect(response.body.data.plans[2].entitlements.maxWebsites).toBeNull()
    const invalid = await protectedGet(base + '/plans?userId=other', user.accessToken)
    expect(invalid.status).toBe(400)
  })

  it('requires authentication, CSRF, a command key and allowlisted input', async () => {
    expect((await api.get(base + '/subscription')).status).toBe(401)
    expect((await post('/checkout', undefined, { plan: 'PRO' })).status).toBe(401)
    const user = await account()
    expect((await api.post(base + '/checkout').set('Authorization', 'Bearer ' + user.accessToken).send({ plan: 'PRO' })).status).toBe(403)
    expect((await mutation('post', base + '/checkout', { token: user.accessToken }).send({ plan: 'PRO' })).body.code).toBe('INVALID_IDEMPOTENCY_KEY')
    for (const body of [{ plan: 'FREE' }, { plan: 'INVALID' }, { plan: 'PRO', amountPaisa: 1 }, { plan: 'PRO', userId: user.user.id }]) {
      expect((await post('/checkout', user.accessToken, body)).status).toBe(400)
    }
    expect(await BillingEvent.countDocuments()).toBe(0)
  })

  it('creates one durable checkout under concurrent matching requests and rejects key reuse', async () => {
    const user = await account()
    const key = randomUUID()
    const responses = await Promise.all([post('/checkout', user.accessToken, { plan: 'PRO' }, key),
      post('/checkout', user.accessToken, { plan: 'PRO' }, key)])
    expect(responses.map((result) => result.status)).toEqual([201, 201])
    expect(responses[0].body.data).toEqual(responses[1].body.data)
    expect(await BillingEvent.countDocuments()).toBe(1)
    expect(await Subscription.countDocuments()).toBe(1)
    const conflict = await post('/checkout', user.accessToken, { plan: 'BUSINESS' }, key)
    expect(conflict.status).toBe(409)
    expect(conflict.body.code).toBe('IDEMPOTENCY_CONFLICT')
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('FREE')
  })

  it('completes once, replays the original response and rejects a changed outcome', async () => {
    const user = await account()
    const item = await checkout(user.accessToken)
    const key = randomUUID()
    const first = await finish(user.accessToken, item, 'SUCCEEDED', key)
    expect(first.status).toBe(200)
    expect(first.body.data.subscription.plan).toBe('PRO')
    await post('/cancel', user.accessToken, {})
    expect((await finish(user.accessToken, item, 'SUCCEEDED', key)).body.data).toEqual(first.body.data)
    expect((await finish(user.accessToken, item, 'SUCCEEDED')).body.data).toEqual(first.body.data)
    expect((await finish(user.accessToken, item, 'FAILED')).status).toBe(409)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('FREE')
  })

  it('serializes concurrent completion and cannot overwrite a newer checkout', async () => {
    const user = await account()
    const [pro, business] = await Promise.all([checkout(user.accessToken, 'PRO'), checkout(user.accessToken, 'BUSINESS')])
    const results = await Promise.all([finish(user.accessToken, pro), finish(user.accessToken, business)])
    expect(results.map((result) => result.status).sort()).toEqual([200, 409])
    expect(results.find((result) => result.status === 409).body.code).toBe('STALE_CHECKOUT')
    expect(await Subscription.countDocuments({ userId: user.user.id })).toBe(1)
    expect((await Subscription.findOne({ userId: user.user.id })).revision).toBe(1)
  })

  it('prevents competing success and failure outcomes for one checkout', async () => {
    const user = await account()
    const item = await checkout(user.accessToken)
    const results = await Promise.all([finish(user.accessToken, item, 'SUCCEEDED'), finish(user.accessToken, item, 'FAILED')])
    expect(results.map((result) => result.status).sort()).toEqual([200, 409])
    const winner = results.find((result) => result.status === 200).body.data
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan)
      .toBe(winner.outcome === 'SUCCEEDED' ? 'PRO' : 'FREE')
  })

  it('upgrades and downgrades through server-confirmed mock checkout', async () => {
    const user = await account()
    expect((await activate(user.accessToken, 'PRO')).subscription.plan).toBe('PRO')
    expect((await activate(user.accessToken, 'BUSINESS')).subscription.plan).toBe('BUSINESS')
    expect((await activate(user.accessToken, 'PRO')).subscription.plan).toBe('PRO')
    expect((await post('/checkout', user.accessToken, { plan: 'PRO' })).body.code).toBe('PLAN_ALREADY_ACTIVE')
  })

  it.each(['FAILED', 'CANCELLED'])('preserves existing paid access after %s checkout', async (outcome) => {
    const user = await account()
    await activate(user.accessToken, 'PRO')
    const result = await finish(user.accessToken, await checkout(user.accessToken, 'BUSINESS'), outcome)
    expect(result.status).toBe(200)
    expect(result.body.data.outcome).toBe(outcome)
    expect(result.body.data.subscription.plan).toBe('PRO')
  })

  it('cancels immediately, retains one record and safely replays cancellation', async () => {
    const user = await account()
    await activate(user.accessToken, 'BUSINESS')
    const key = randomUUID()
    const first = await post('/cancel', user.accessToken, {}, key)
    expect(first.body.data.subscription).toMatchObject({ plan: 'FREE', status: 'CANCELLED', cancelAtPeriodEnd: false })
    expect(first.body.data.entitlements.aiEnabled).toBe(false)
    await activate(user.accessToken, 'PRO')
    expect((await post('/cancel', user.accessToken, {}, key)).body.data).toEqual(first.body.data)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('PRO')
    expect(await Subscription.countDocuments()).toBe(1)
  })

  it('rejects another account and expired checkouts without disclosing ownership', async () => {
    const first = await account()
    const second = await account()
    const item = await checkout(first.accessToken)
    expect((await finish(second.accessToken, item)).body.code).toBe('CHECKOUT_NOT_FOUND')
    expect((await post('/checkout/not-an-id/complete', first.accessToken, { outcome: 'SUCCEEDED' })).status).toBe(400)
    await BillingEvent.updateOne({ _id: item.id }, { $set: { expiresAt: new Date(0) } })
    expect((await finish(first.accessToken, item)).body.code).toBe('CHECKOUT_EXPIRED')
    expect((await protectedGet(base + '/subscription', second.accessToken)).body.data.subscription.plan).toBe('FREE')
  })

  it('fails billing writes safely when the database does not support transactions', async () => {
    const user = await account()
    vi.spyOn(mongoose.connection, 'transaction').mockRejectedValueOnce(Object.assign(new Error('unsupported'), { code: 20 }))
    const response = await post('/checkout', user.accessToken, { plan: 'PRO' })
    expect(response.status).toBe(503)
    expect(response.body.code).toBe('BILLING_REQUIRES_REPLICA_SET')
    expect(await Subscription.countDocuments()).toBe(0)
    expect(await BillingEvent.countDocuments()).toBe(0)
  })
  it('rolls back subscription and checkout changes when receipt persistence fails', async () => {
    const user = await account()
    const item = await checkout(user.accessToken)
    vi.spyOn(BillingEvent, 'create').mockRejectedValueOnce(new Error('simulated storage failure'))
    expect((await finish(user.accessToken, item)).body.code).toBe('BILLING_UNAVAILABLE')
    expect((await Subscription.findOne({ userId: user.user.id })).plan).toBe('FREE')
    expect((await BillingEvent.findById(item.id)).checkoutOutcome).toBeUndefined()
    expect((await finish(user.accessToken, item)).body.data.subscription.plan).toBe('PRO')
  })

  it('applies website, interval, AI and queue policy to every effective plan', async () => {
    const user = await account()
    for (const [plan, limit, interval, ai, priority] of [
      ['FREE', 1, 1440, false, 'normal'], ['PRO', 10, 60, true, 'normal'], ['BUSINESS', null, 15, true, 'high'],
    ]) {
      if (plan !== 'FREE') await activate(user.accessToken, plan)
      expect((await getUserEntitlements(user.user.id)).plan).toBe(plan)
      expect(await canAddWebsite(user.user.id, limit ?? 10000)).toBe(limit === null)
      expect(await canAddWebsite(user.user.id, 0)).toBe(true)
      await expect(validateAuditInterval(user.user.id, interval - 1)).rejects.toMatchObject({ code: 'PLAN_AUDIT_INTERVAL_LIMIT', statusCode: 403 })
      expect(await validateAuditInterval(user.user.id, interval)).toBe(true)
      expect(await canUseAI(user.user.id)).toBe(ai)
      expect(await getQueuePriority(user.user.id)).toBe(priority)
    }
    await expect(canAddWebsite(user.user.id, -1)).rejects.toMatchObject({ code: 'INVALID_WEBSITE_COUNT' })
    await expect(validateAuditInterval(user.user.id, 0)).rejects.toMatchObject({ code: 'INVALID_AUDIT_INTERVAL' })
  })

  it('removes expired/non-active paid entitlements without deleting subscription history', async () => {
    const user = await account()
    await activate(user.accessToken, 'PRO')
    for (const change of [{ status: 'PAST_DUE' }, { status: 'PENDING' }, { status: 'ACTIVE', currentPeriodEnd: new Date(0) }]) {
      await Subscription.updateOne({ userId: user.user.id }, { $set: change })
      expect((await getUserEntitlements(user.user.id)).plan).toBe('FREE')
    }
    expect((await Subscription.findOne({ userId: user.user.id })).plan).toBe('PRO')
  })

  it('does not accept forged external mock events or allow duplicate subscription records', async () => {
    const user = await account()
    await activate(user.accessToken, 'PRO')
    expect(() => mockProvider.verifyWebhook(Buffer.from('{}'), 'forged')).toThrow('External mock events are not accepted')
    expect((await api.post(base + '/webhook/mock').send({ plan: 'BUSINESS' })).status).not.toBe(200)
    await expect(Subscription.create({ userId: user.user.id })).rejects.toMatchObject({ code: 11000 })
    expect((await getUserEntitlements(user.user.id)).plan).toBe('PRO')
  })
})
