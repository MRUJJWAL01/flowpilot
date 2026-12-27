import { websiteAdapter, websiteFixture } from './helpers/auditWebsite.js'
import { reconcileWebsiteEntitlements } from '../src/services/billing/websiteEntitlements.service.js'
import { createHmac, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, api, mutation, protectedGet } from './helpers/auth.js'
import { env, parseEnv as parseConfiguration } from '../src/config/env.js'
import { Subscription } from '../src/models/Subscription.js'
import { BillingEvent } from '../src/models/BillingEvent.js'
import { canAddWebsite, validateAuditInterval, canUseAI, getQueuePriority } from '../src/services/billing/entitlement.service.js'

const sdk = vi.hoisted(() => ({ plans: { fetch: vi.fn() }, subscriptions: { create: vi.fn(), fetch: vi.fn(),
  all: vi.fn(), update: vi.fn(), pendingUpdate: vi.fn(), cancel: vi.fn() }, payments: { fetch: vi.fn() },
  invoices: { fetch: vi.fn(), all: vi.fn() } }))
vi.mock('razorpay', () => ({ default: class { constructor() { return sdk } } }))
const parseEnv = (input) => parseConfiguration({ NODE_ENV: 'test', ...input })
const base = '/api/v1/billing'
const post = (path, token, body = {}, key = randomUUID()) => mutation('post', base + path, { token }).set('Idempotency-Key', key).send(body)
const secret = 'test-only-razorpay-secret'
const sign = (body, key = secret) => createHmac('sha256', key).update(body).digest('hex')
const original = { billing: { ...env.billing }, razorpay: { ...env.razorpay } }
let subscriptions, invoices, payments

beforeEach(() => {
  Object.assign(env.billing, { provider: 'razorpay' })
  Object.assign(env.razorpay, { keyId: 'rzp_test_FlowPilot', keySecret: secret, webhookSecret: 'test-only-webhook-secret',
    plans: { PRO: 'plan_Pro', BUSINESS: 'plan_Business' }, totalCount: 12, currency: 'INR' })
  subscriptions = new Map(); invoices = new Map(); payments = new Map()
  Object.values(sdk).forEach((group) => Object.values(group).forEach((fn) => fn.mockReset()))
  sdk.plans.fetch.mockImplementation(async (id) => ({ id, period: 'monthly', interval: 1,
    item: { currency: 'INR', amount: id === 'plan_Pro' ? env.billing.proAmountPaisa : env.billing.businessAmountPaisa } }))
  sdk.subscriptions.create.mockImplementation(async (input) => {
    const remote = { ...input, id: 'sub_' + randomUUID().replaceAll('-', ''), status: 'created', current_start: null, current_end: null }
    subscriptions.set(remote.id, remote)
    return structuredClone(remote)
  })
  sdk.subscriptions.fetch.mockImplementation(async (id) => structuredClone(subscriptions.get(id)))
  sdk.subscriptions.all.mockImplementation(async () => ({ items: [...subscriptions.values()].map((item) => structuredClone(item)) }))
  sdk.subscriptions.cancel.mockImplementation(async (id) => { subscriptions.get(id).status = 'cancelled'; return structuredClone(subscriptions.get(id)) })
  sdk.subscriptions.update.mockImplementation(async (id, input) => {
    subscriptions.get(id).has_scheduled_changes = true
    subscriptions.get(id).scheduled = input
    return structuredClone(subscriptions.get(id))
  })
  sdk.subscriptions.pendingUpdate.mockImplementation(async (id) => structuredClone(subscriptions.get(id).scheduled))
  sdk.payments.fetch.mockImplementation(async (id) => structuredClone(payments.get(id)))
  sdk.invoices.fetch.mockImplementation(async (id) => structuredClone(invoices.get(id)))
  sdk.invoices.all.mockImplementation(async ({ subscription_id }) => ({ items: [...invoices.values()].filter((item) => item.subscription_id === subscription_id) }))
})
afterEach(() => { Object.assign(env.billing, original.billing); Object.assign(env.razorpay, original.razorpay) })

describe('Razorpay conditional environment validation', () => {
  it('keeps mock mode independent and requires distinct test plans and test credentials', () => {
    expect(parseEnv({ BILLING_PROVIDER: 'mock' }).billing.provider).toBe('mock')
    expect(() => parseEnv({ BILLING_PROVIDER: 'razorpay' })).toThrow('RAZORPAY_KEY_ID')
    const configured = { BILLING_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_valid', RAZORPAY_KEY_SECRET: secret,
      RAZORPAY_WEBHOOK_SECRET: secret, RAZORPAY_PRO_PLAN_ID: 'plan_Pro', RAZORPAY_BUSINESS_PLAN_ID: 'plan_Business' }
    expect(parseEnv(configured).razorpay.totalCount).toBe(12)
    expect(() => parseEnv({ ...configured, RAZORPAY_KEY_ID: 'rzp_live_forbidden' })).toThrow('RAZORPAY_KEY_ID')
    expect(() => parseEnv({ ...configured, RAZORPAY_BUSINESS_PLAN_ID: 'plan_Pro' })).toThrow('RAZORPAY_BUSINESS_PLAN_ID')
    expect(parseEnv({ BILLING_PROVIDER: 'mock', PAYMENT_PROVIDER: 'stripe' }).billing.provider).toBe('mock')
  })
})

describe.skipIf(!testMongoUri)('Razorpay billing HTTP, persistence and provider reconciliation', () => {
  useTestDatabase()
  beforeEach(async () => { await BillingEvent.createIndexes(); await Subscription.createIndexes() })
  async function checkout(user, plan = 'PRO', key) {
    const response = await post('/checkout', user.accessToken, { plan }, key)
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    return response.body.data.checkout
  }
  function paid(item, { paymentStatus = 'captured', amount = item.amountPaisa, start, end } = {}) {
    const remote = subscriptions.get(item.subscriptionId)
    const now = Math.floor(Date.now() / 1000)
    Object.assign(remote, { status: paymentStatus === 'captured' ? 'active' : 'pending', current_start: start || now - 5,
      current_end: end || now + 2592000, paid_count: paymentStatus === 'captured' ? 1 : 0 })
    const payment = { id: 'pay_' + randomUUID().replaceAll('-', ''), invoice_id: 'inv_' + randomUUID().replaceAll('-', ''),
      status: paymentStatus, captured: paymentStatus === 'captured', amount, currency: 'INR', amount_refunded: 0 }
    const invoice = { id: payment.invoice_id, subscription_id: remote.id, payment_id: payment.id, type: 'invoice',
      status: paymentStatus === 'captured' ? 'paid' : 'issued', amount, amount_paid: paymentStatus === 'captured' ? amount : 0,
      currency: 'INR', billing_start: remote.current_start, billing_end: remote.current_end, paid_at: now }
    payments.set(payment.id, payment); invoices.set(invoice.id, invoice)
    return { checkoutId: item.id, razorpay_payment_id: payment.id, razorpay_subscription_id: remote.id,
      razorpay_signature: sign(payment.id + '|' + remote.id) }
  }
  const webhook = (item, event = 'subscription.charged', id = randomUUID(), options = {}) => {
    const body = JSON.stringify({ entity: 'event', event, payload: { subscription: { entity: { id: item.subscriptionId, status: 'pending',
      notes: subscriptions.get(item.subscriptionId)?.notes } } }, created_at: 1 })
    return api.post(base + '/webhooks/razorpay').set('Content-Type', 'application/json')
      .set('x-razorpay-event-id', id).set('X-Razorpay-Signature', options.invalid ? '0'.repeat(64) : sign(body, env.razorpay.webhookSecret)).send(body)
  }
  it('provides Free without contacting Razorpay and guards every protected billing operation', async () => {
    const user = await account()
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('FREE')
    expect(sdk.subscriptions.create).not.toHaveBeenCalled()
    expect((await api.get(base + '/history')).status).toBe(401)
    expect((await post('/checkout', undefined, { plan: 'PRO' })).status).toBe(401)
    expect((await post('/checkout', user.accessToken, { plan: 'FREE' })).status).toBe(400)
    expect((await post('/checkout', user.accessToken, { plan: 'PRO', amountPaisa: 1 })).status).toBe(400)
    expect((await api.post(base + '/reconcile').send({})).status).toBe(401)
  })
  it.each(['PRO', 'BUSINESS'])('creates %s once and activates only after verified captured payment', async (plan) => {
    const user = await account(), key = randomUUID()
    const item = await checkout(user, plan, key)
    expect((await checkout(user, plan, key)).id).toBe(item.id)
    expect(sdk.subscriptions.create).toHaveBeenCalledTimes(1)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('FREE')
    const input = paid(item)
    const result = await post('/verify', user.accessToken, input)
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    expect(result.body.data.subscription.plan).toBe(plan)
    expect(await canUseAI(user.user.id)).toBe(true)
    expect(await getQueuePriority(user.user.id)).toBe(plan === 'BUSINESS' ? 'high' : 'normal')
    if (plan === 'PRO') { expect(await canAddWebsite(user.user.id, 10)).toBe(false); await expect(validateAuditInterval(user.user.id, 15)).rejects.toMatchObject({ code: 'PLAN_AUDIT_INTERVAL_LIMIT' }) }
    const history = await protectedGet(base + '/history', user.accessToken)
    expect(history.body.data.events.filter((event) => event.eventType === 'PAYMENT_CONFIRMED')).toHaveLength(1)
    expect(JSON.stringify(result.body)).not.toContain(secret)
  })
  it('rejects invalid signatures, foreign checkout/payment associations and mock outcome bypass', async () => {
    const user = await account(), other = await account(), item = await checkout(user)
    const input = paid(item)
    expect((await post('/verify', user.accessToken, { ...input, razorpay_signature: '0'.repeat(64) })).status).toBe(400)
    expect((await post('/verify', other.accessToken, input)).status).toBe(404)
    expect((await protectedGet(base + '/checkout/' + item.id, other.accessToken)).status).toBe(404)
    invoices.get(payments.get(input.razorpay_payment_id).invoice_id).subscription_id = 'sub_other'
    expect((await post('/verify', user.accessToken, input)).status).toBe(409)
    expect((await post('/checkout/' + item.id + '/complete', user.accessToken, { outcome: 'SUCCEEDED' })).status).toBe(409)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('FREE')
  })
  it('does not grant access for failed, authorized-only, nominal or old-cycle payments', async () => {
    const user = await account(), item = await checkout(user)
    for (const options of [{ paymentStatus: 'failed' }, { paymentStatus: 'authorized' }, { amount: 100 }]) {
      const input = paid(item, options)
      expect((await post('/verify', user.accessToken, input)).status).toBe(409)
      expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('FREE')
    }
    const input = paid(item)
    invoices.get(payments.get(input.razorpay_payment_id).invoice_id).billing_end -= 100
    expect((await post('/verify', user.accessToken, input)).status).toBe(409)
  })
  it('accepts future mandate authorization without treating its nominal payment as a paid billing cycle', async () => {
    const user = await account(), item = await checkout(user)
    const input = paid(item, { amount: 100 })
    Object.assign(subscriptions.get(item.subscriptionId), { status: 'authenticated', current_start: null, current_end: null,
      start_at: Math.floor(Date.now() / 1000) + 86400 })
    const response = await post('/verify', user.accessToken, input)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    expect(response.body.data.subscription.plan).toBe('FREE')
    expect(await BillingEvent.countDocuments({ eventType: 'PAYMENT_CONFIRMED' })).toBe(0)
  })
  it('recovers an accepted create timeout without sending another create and prevents concurrent pending checkouts', async () => {
    const user = await account(), key = randomUUID()
    const create = sdk.subscriptions.create.getMockImplementation()
    sdk.subscriptions.create.mockImplementationOnce(async (input) => { await create(input); throw new Error('timeout') })
    expect((await post('/checkout', user.accessToken, { plan: 'PRO' }, key)).status).toBe(503)
    expect((await post('/checkout', user.accessToken, { plan: 'BUSINESS' })).status).toBe(409)
    const recovered = await checkout(user, 'PRO', key)
    expect(recovered.subscriptionId).toBe([...subscriptions.keys()][0])
    expect(sdk.subscriptions.create).toHaveBeenCalledTimes(1)
    expect((await post('/checkout', user.accessToken, { plan: 'BUSINESS' }, key)).body.code).toBe('IDEMPOTENCY_CONFLICT')
  })
  it('serializes concurrent creates and preserves uncertain state when the provider is unavailable', async () => {
    const user = await account(), key = randomUUID()
    const results = await Promise.all([post('/checkout', user.accessToken, { plan: 'PRO' }, key), post('/checkout', user.accessToken, { plan: 'PRO' }, key)])
    expect(results.every((result) => [201, 409].includes(result.status))).toBe(true)
    expect(results.some((result) => result.status === 201)).toBe(true)
    expect(sdk.subscriptions.create).toHaveBeenCalledTimes(1)
    const other = await account()
    sdk.subscriptions.create.mockRejectedValueOnce(new Error('timeout before confirmation'))
    expect((await post('/checkout', other.accessToken, { plan: 'PRO' }, 'uncertain')).status).toBe(503)
    expect((await post('/checkout', other.accessToken, { plan: 'PRO' }, 'uncertain')).status).toBe(503)
    expect(sdk.subscriptions.create).toHaveBeenCalledTimes(2)
  })
  it('rejects invalid webhook signatures and deduplicates/out-of-order events using authoritative current invoices', async () => {
    const user = await account(), item = await checkout(user)
    paid(item)
    expect((await webhook(item, 'subscription.charged', randomUUID(), { invalid: true })).status).toBe(400)
    const key = randomUUID()
    expect((await webhook(item, 'subscription.charged', key)).status).toBe(200)
    expect((await webhook(item, 'subscription.charged', key)).body.data.duplicate).toBe(true)
    expect((await webhook(item, 'subscription.pending')).status).toBe(200)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('PRO')
    expect(await BillingEvent.countDocuments({ eventType: 'PAYMENT_CONFIRMED' })).toBe(1)
    const remote = subscriptions.get(item.subscriptionId)
    const priorEnd = remote.current_end
    paid(item, { start: priorEnd - 5, end: priorEnd + 2592000 })
    // Advance the simulated cycle start into the present; invoice and provider stay aligned.
    remote.current_start = Math.floor(Date.now() / 1000) - 1
    for (const invoice of invoices.values()) if (invoice.billing_end === remote.current_end) invoice.billing_start = remote.current_start
    expect((await webhook(item, 'subscription.charged')).status).toBe(200)
    expect(new Date((await Subscription.findOne({ userId: user.user.id })).currentPeriodEnd).getTime()).toBe(remote.current_end * 1000)
  })
  it('does not let an old uncharged mandate replace the current subscription after access expires', async () => {
    const user = await account(), old = await checkout(user)
    await post('/cancel', user.accessToken)
    const newer = await checkout(user, 'BUSINESS')
    await post('/verify', user.accessToken, paid(newer))
    await Subscription.updateOne({ userId: user.user.id }, { $set: { currentPeriodEnd: new Date(0) } })
    expect((await webhook(old, 'subscription.cancelled')).status).toBe(200)
    const stored = await Subscription.findOne({ userId: user.user.id }).lean()
    expect(stored.providerSubscriptionId).toBe(newer.subscriptionId)
    expect(stored.plan).toBe('BUSINESS')
  })
  it('leaves failed webhook processing retryable and rejects conflicting event identifier reuse', async () => {
    const user = await account(), item = await checkout(user)
    paid(item)
    const key = randomUUID()
    sdk.subscriptions.fetch.mockRejectedValueOnce(new Error('unavailable'))
    expect((await webhook(item, 'subscription.charged', key)).status).toBe(503)
    expect((await webhook(item, 'subscription.charged', key)).status).toBe(200)
    expect((await webhook(item, 'subscription.cancelled', key)).status).toBe(409)
  })
  it('preserves paid access through renewal failures and confirmed cancellation, then expires to Free', async () => {
    const user = await account(), item = await checkout(user)
    expect((await post('/verify', user.accessToken, paid(item))).status).toBe(200)
    subscriptions.get(item.subscriptionId).status = 'halted'
    expect((await webhook(item, 'subscription.halted')).status).toBe(200)
    const key = randomUUID(), cancelled = await post('/cancel', user.accessToken, {}, key)
    expect(cancelled.body.data.subscription).toMatchObject({ plan: 'PRO', cancelAtPeriodEnd: true })
    expect(subscriptions.get(item.subscriptionId).status).toBe('cancelled')
    expect((await post('/cancel', user.accessToken, {}, key)).body.data).toEqual(cancelled.body.data)
    await Subscription.updateOne({ userId: user.user.id }, { $set: { currentPeriodEnd: new Date(0) } })
    expect(await canUseAI(user.user.id)).toBe(false)
    expect(await canAddWebsite(user.user.id, 1)).toBe(false)
    await expect(validateAuditInterval(user.user.id, 60)).rejects.toMatchObject({ code: 'PLAN_AUDIT_INTERVAL_LIMIT' })
  })
  it.each([['PRO', 'BUSINESS'], ['BUSINESS', 'PRO']])('schedules %s to %s without prematurely changing paid access', async (from, to) => {
    const user = await account(), item = await checkout(user, from)
    await post('/verify', user.accessToken, paid(item))
    const changed = await checkout(user, to)
    expect(changed.requiresAuthorization).toBe(false)
    expect(sdk.subscriptions.update).toHaveBeenCalledWith(item.subscriptionId, expect.objectContaining({ schedule_change_at: 'cycle_end' }))
    const current = (await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription
    expect(current).toMatchObject({ plan: from, pendingPlan: to })
  })
  it('uses confirmed cancellation/replacement for unsupported payment methods without overlapping paid cycles', async () => {
    const user = await account(), item = await checkout(user)
    await post('/verify', user.accessToken, paid(item))
    sdk.subscriptions.update.mockRejectedValueOnce({ statusCode: 400 })
    const replacement = await checkout(user, 'BUSINESS')
    expect(replacement.requiresAuthorization).toBe(true)
    expect(subscriptions.get(item.subscriptionId).status).toBe('cancelled')
    expect(subscriptions.get(replacement.subscriptionId).start_at).toBe(subscriptions.get(item.subscriptionId).current_end)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('PRO')
  })
  it('reconciles an accepted replacement timeout without confusing it with the cancelled mandate', async () => {
    const user = await account(), item = await checkout(user)
    await post('/verify', user.accessToken, paid(item))
    sdk.subscriptions.update.mockRejectedValueOnce({ statusCode: 400 })
    const create = sdk.subscriptions.create.getMockImplementation()
    sdk.subscriptions.create.mockImplementationOnce(async (input) => { await create(input); throw new Error('timeout') })
    expect((await post('/change-plan', user.accessToken, { plan: 'BUSINESS' })).status).toBe(503)
    const pending = await BillingEvent.findOne({ userId: user.user.id, eventType: 'CHECKOUT_CREATED', processingStatus: 'UNCERTAIN' }).lean()
    expect(pending.providerStatus).toBe('CREATING')
    expect(pending.providerSubscriptionId).toBeUndefined()
    const response = await post('/reconcile', user.accessToken)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const recovered = await BillingEvent.findById(pending._id).lean()
    expect(recovered.processingStatus).toBe('READY')
    expect(recovered.providerSubscriptionId).not.toBe(item.subscriptionId)
    expect(subscriptions.get(recovered.providerSubscriptionId).plan_id).toBe('plan_Business')
    expect(sdk.subscriptions.create).toHaveBeenCalledTimes(2)
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.subscription.plan).toBe('PRO')
  })
  it('preserves forty websites while an expired Business plan deterministically pauses all but one', async () => {
    const user = await account()
    await Subscription.create({ userId: user.user.id, plan: 'BUSINESS', currentPeriodEnd: new Date(0) })
    const sites = Array.from({ length: 40 }, () => websiteFixture(user.user.id, { auditIntervalMinutes: 15, lastAuditAt: new Date() }))
    const result = await reconcileWebsiteEntitlements(user.user.id, { Website: websiteAdapter(sites) })
    expect(result.paused).toBe(39)
    expect(sites).toHaveLength(40)
    expect(sites[0]).toMatchObject({ status: 'ACTIVE', auditIntervalMinutes: 1440 })
    expect(sites.slice(1).every((site) => site.status === 'PAUSED' && site.nextAuditAt === null)).toBe(true)
    expect(await canUseAI(user.user.id)).toBe(false)
  })
  it('sanitizes credential failures and preserves a recoverable pending checkout when Checkout is dismissed', async () => {
    const user = await account()
    sdk.plans.fetch.mockRejectedValueOnce({ statusCode: 401, error: { description: secret } })
    const failure = await post('/checkout', user.accessToken, { plan: 'PRO' }, 'credential')
    expect(failure.status).toBe(503)
    expect(JSON.stringify(failure.body)).not.toContain(secret)
    const item = await checkout(user, 'PRO', 'credential')
    expect((await protectedGet(base + '/checkout/' + item.id, user.accessToken)).body.data.checkout.id).toBe(item.id)
    const cancel = await post('/cancel', user.accessToken)
    expect(cancel.status).toBe(200)
    expect(subscriptions.get(item.subscriptionId).status).toBe('cancelled')
    expect((await protectedGet(base + '/subscription', user.accessToken)).body.data.pendingCheckout).toBeNull()
  })
})
