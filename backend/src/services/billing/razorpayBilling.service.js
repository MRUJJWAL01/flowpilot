import { reconcileWebsiteEntitlementsSafely } from './websiteEntitlements.service.js'
import { randomUUID } from 'node:crypto'
import { Subscription } from '../../models/Subscription.js'
import { BillingEvent } from '../../models/BillingEvent.js'
import { env } from '../../config/env.js'
import { logs } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'
import { getPlanPrice } from './plan.service.js'
import { subscriptionData, receiptFields, receiptData } from './subscription.service.js'
import { effectivePlan } from './entitlement.service.js'
import { razorpayClient, providerCall, verifySignature, validateProviderPlan,
  recoverCreatedSubscription, providerSnapshot } from '../../providers/payment/razorpay.provider.js'
import { reserveRazorpayCommand, withBillingLease, markProviderAttempt, clearProviderAttempt,
  recordCommandFailure, pendingCheckoutFilter, billingHash } from './razorpayCommand.service.js'

const terminal = (status) => ['cancelled', 'completed', 'expired'].includes(status)
const secondsDate = (value) => Number.isSafeInteger(value) && value > 0 ? new Date(value * 1000) : undefined
export function razorpayCheckoutData(event) {
  return { checkout: { id: String(event._id), plan: event.plan, amountPaisa: event.amountPaisa, currency: 'INR',
    mode: 'razorpay', expiresAt: new Date(event.expiresAt).toISOString(), keyId: env.razorpay.keyId,
    subscriptionId: event.providerSubscriptionId, requiresAuthorization: !event.resultPendingPlan,
    changeAt: event.resultPendingChangeAt ? new Date(event.resultPendingChangeAt).toISOString() : null } }
}
function commandReceipt(subscription) {
  return { ...receiptFields(subscription, new Date()), resultBillingProvider: subscription.billingProvider,
    resultProviderSubscriptionId: subscription.providerSubscriptionId, resultProviderStatus: subscription.providerStatus,
    resultCancelAtPeriodEnd: subscription.cancelAtPeriodEnd, resultPendingPlan: subscription.pendingPlan,
    resultPendingChangeAt: subscription.pendingChangeAt }
}
async function assertKnownSubscription(userId, id) {
  const known = await BillingEvent.exists({ userId, provider: 'razorpay', providerSubscriptionId: id, eventType: 'CHECKOUT_CREATED' })
  if (!known) throw new ApiError(404, 'Subscription not found.', 'SUBSCRIPTION_NOT_FOUND')
}
async function synchronizeSnapshot(userId, snapshot, commit, command) {
  const { remote, plan, payment, paid } = snapshot
  const result = await commit(async (session, current) => {
    const replacesCurrent = !current.providerSubscriptionId || current.providerSubscriptionId === remote.id ||
      (paid && remote.current_end * 1000 > (current.currentPeriodEnd?.getTime() || 0))
    const changes = { lastSyncedAt: new Date() }
    if (replacesCurrent) Object.assign(changes, { billingProvider: 'razorpay', providerSubscriptionId: remote.id,
      providerPlanId: remote.plan_id, providerStatus: remote.status, lastPaymentStatus: payment?.status || current.lastPaymentStatus || 'unconfirmed',
      nextBillingAt: terminal(remote.status) ? null : secondsDate(remote.charge_at) || null,
      cancelAtPeriodEnd: terminal(remote.status), cancelledAt: remote.status === 'cancelled' ? (current.providerSubscriptionId === remote.id && current.cancelledAt || secondsDate(remote.ended_at) || new Date()) : null })
    if (paid && replacesCurrent && remote.current_start * 1000 <= Date.now() &&
      remote.current_end * 1000 >= (current.currentPeriodEnd?.getTime() || 0)) {
      Object.assign(changes, { plan, status: 'ACTIVE', providerPaymentId: payment.id,
        currentPeriodStart: secondsDate(remote.current_start), currentPeriodEnd: secondsDate(remote.current_end) })
      if (current.pendingPlan === plan) Object.assign(changes, { pendingPlan: null, pendingChangeAt: null })
      const paymentId = 'payment:' + payment.id
      await BillingEvent.updateOne({ provider: 'razorpay', providerEventId: paymentId }, { $setOnInsert: {
        userId, eventType: 'PAYMENT_CONFIRMED', payloadHash: billingHash(payment.id), processingStatus: 'PROCESSED',
        receivedAt: new Date(), processedAt: new Date(), plan, amountPaisa: payment.amount, currency: payment.currency,
        expectedRevision: current.revision, providerSubscriptionId: remote.id, providerPaymentId: payment.id,
        providerPlanId: remote.plan_id, providerStatus: remote.status,
        resultCurrentPeriodStart: secondsDate(remote.current_start), resultCurrentPeriodEnd: secondsDate(remote.current_end),
      } }, { session, upsert: true, runValidators: true })
      await BillingEvent.updateMany({ userId, ...pendingCheckoutFilter, providerSubscriptionId: remote.id },
        { $set: { processingStatus: 'PROCESSED', processedAt: new Date(), checkoutOutcome: 'SUCCEEDED' } }, { session })
    }
    if (terminal(remote.status)) await BillingEvent.updateMany({ userId, ...pendingCheckoutFilter, providerSubscriptionId: remote.id },
      { $set: { processingStatus: 'FAILED', processedAt: new Date(), checkoutOutcome: 'CANCELLED' } }, { session })
    const updated = await Subscription.findOneAndUpdate({ _id: current._id }, { $set: changes },
      { session, returnDocument: 'after', runValidators: true }).lean()
    if (command) await BillingEvent.updateOne({ _id: command._id }, { $set: { ...commandReceipt(updated),
      processingStatus: 'PROCESSED', processedAt: new Date(), providerSubscriptionId: remote.id,
      ...(payment ? { providerPaymentId: payment.id } : {}), providerStatus: remote.status } }, { session })
    return command ? receiptData(await BillingEvent.findById(command._id).session(session).lean()) : subscriptionData(updated)
  })
  await reconcileWebsiteEntitlementsSafely(userId)
  return result
}
async function cancelRemote(client, command, id) {
  let remote = await providerCall(() => client.subscriptions.fetch(id))
  if (terminal(remote.status)) return remote
  if (command.providerStatus === 'CANCELLING' && command.externalAttemptedAt && command.providerSubscriptionId === id) {
    throw new ApiError(503, 'Cancellation is awaiting provider confirmation. Refresh later.', 'RAZORPAY_UNCERTAIN')
  }
  await markProviderAttempt(command, 'CANCELLING', id)
  await providerCall(() => client.subscriptions.cancel(id, false))
  remote = await providerCall(() => client.subscriptions.fetch(id))
  if (!terminal(remote.status)) throw new ApiError(503, 'Cancellation is not confirmed yet. Refresh later.', 'RAZORPAY_UNCERTAIN')
  await clearProviderAttempt(command, 'CANCELLED')
  return remote
}
export async function createRazorpayCheckout(userId, key, { plan }) {
  const command = await reserveRazorpayCommand(userId, 'CHECKOUT_CREATED', key, { plan },
    { plan, amountPaisa: getPlanPrice(plan), providerPlanId: env.razorpay.plans[plan], expiresAt: new Date(Date.now() + 86400000) })
  if (['READY', 'PROCESSED'].includes(command.processingStatus)) return razorpayCheckoutData(command)
  return withBillingLease(userId, command._id, async ({ current, commit }) => {
    const fresh = await BillingEvent.findById(command._id).lean()
    Object.assign(command, fresh)
    if (['READY', 'PROCESSED'].includes(command.processingStatus)) return razorpayCheckoutData(command)
    const client = razorpayClient()
    try {
      if (current.billingProvider === 'stripe' && current.providerSubscriptionId && !terminal(current.providerStatus)) {
        throw new ApiError(409, 'Review the historical Stripe subscription before changing providers.', 'HISTORICAL_PROVIDER_REVIEW_REQUIRED')
      }
      await validateProviderPlan(client, plan)
      if (effectivePlan(current) === plan && !current.pendingPlan) throw new ApiError(409, 'This is already your current plan.', 'PLAN_ALREADY_ACTIVE')
      const oldId = current.billingProvider === 'razorpay' ? current.providerSubscriptionId : null
      if (oldId && !['CREATING', 'REPLACEMENT', 'CANCELLED'].includes(command.providerStatus)) {
        const old = await providerCall(() => client.subscriptions.fetch(oldId))
        if (!terminal(old.status)) {
          let pending
          if (old.has_scheduled_changes) pending = await providerCall(() => client.subscriptions.pendingUpdate(oldId))
          if (pending && pending.plan_id !== env.razorpay.plans[plan]) throw new ApiError(409, 'Another plan change is already scheduled. Refresh billing.', 'PLAN_CHANGE_PENDING')
          if (!pending && command.providerStatus !== 'CANCELLING') {
            if (command.providerStatus === 'UPDATING' && command.externalAttemptedAt) {
              throw new ApiError(503, 'The earlier plan update is awaiting confirmation. Refresh later.', 'RAZORPAY_UNCERTAIN')
            }
            await markProviderAttempt(command, 'UPDATING', oldId)
            try {
              await providerCall(() => client.subscriptions.update(oldId, { plan_id: env.razorpay.plans[plan], schedule_change_at: 'cycle_end', customer_notify: 1 }))
              pending = await providerCall(() => client.subscriptions.pendingUpdate(oldId))
              if (pending.plan_id !== env.razorpay.plans[plan]) throw new ApiError(503, 'The plan change is awaiting confirmation.', 'RAZORPAY_UNCERTAIN')
            } catch (error) {
              if (error.code !== 'RAZORPAY_OPERATION_UNSUPPORTED') throw error
              await clearProviderAttempt(command, 'REPLACEMENT')
            }
          }
          if (pending) {
            await commit(async (session, owned) => {
              const updated = await Subscription.findOneAndUpdate({ _id: owned._id }, { $set: { pendingPlan: plan,
                pendingChangeAt: secondsDate(old.current_end), lastSyncedAt: new Date() } }, { session, returnDocument: 'after' }).lean()
              await BillingEvent.updateOne({ _id: command._id }, { $set: { ...commandReceipt(updated), providerSubscriptionId: oldId,
                processingStatus: 'PROCESSED', processedAt: new Date() } }, { session })
            })
            return razorpayCheckoutData(await BillingEvent.findById(command._id).lean())
          }
          await cancelRemote(client, command, oldId)
        }
      }
      // A replacement is not created until the old mandate is confirmed stopped.
      if (oldId) {
        const old = await providerCall(() => client.subscriptions.fetch(oldId))
        if (!terminal(old.status)) await cancelRemote(client, command, oldId)
      }
      let remote
      if (command.providerStatus === 'CREATING' && command.externalAttemptedAt) remote = await recoverCreatedSubscription(client, command)
      else {
        await markProviderAttempt(command, 'CREATING')
        const startAt = current.currentPeriodEnd?.getTime() > Date.now() ? Math.ceil(current.currentPeriodEnd.getTime() / 1000) : null
        remote = await providerCall(() => client.subscriptions.create({ plan_id: env.razorpay.plans[plan],
          total_count: env.razorpay.totalCount, quantity: 1, customer_notify: 1,
          expire_by: Math.floor(command.expiresAt.getTime() / 1000), ...(startAt ? { start_at: startAt } : {}),
          notes: { flowpilot_command: String(command._id) } }))
      }
      if (remote.plan_id !== command.providerPlanId || remote.notes?.flowpilot_command !== String(command._id) || !/^sub_[A-Za-z0-9]+$/.test(remote.id)) {
        throw new ApiError(409, 'Subscription details require review before checkout.', 'RAZORPAY_SUBSCRIPTION_MISMATCH')
      }
      await commit(async (session, owned) => {
        await BillingEvent.updateOne({ _id: command._id }, { $set: { processingStatus: 'READY',
          providerSubscriptionId: remote.id, providerStatus: remote.status, processedAt: new Date() } }, { session })
        await Subscription.updateOne({ _id: owned._id }, { $set: { pendingPlan: plan,
          ...(current.currentPeriodEnd ? { pendingChangeAt: current.currentPeriodEnd } : {}) } }, { session })
      })
      logs.info('Razorpay checkout prepared')
      return razorpayCheckoutData(await BillingEvent.findById(command._id).lean())
    } catch (error) { await recordCommandFailure(command, error); throw error }
  })
}
export async function verifyRazorpayCheckout(userId, key, input) {
  const checkout = await BillingEvent.findOne({ _id: input.checkoutId, userId, provider: 'razorpay', eventType: 'CHECKOUT_CREATED' }).lean()
  if (!checkout || !checkout.providerSubscriptionId) throw new ApiError(404, 'Checkout not found.', 'CHECKOUT_NOT_FOUND')
  if (checkout.providerSubscriptionId !== input.razorpay_subscription_id ||
    !verifySignature(input.razorpay_payment_id + '|' + checkout.providerSubscriptionId, input.razorpay_signature, env.razorpay.keySecret)) {
    throw new ApiError(400, 'Payment verification failed. Refresh billing or contact support.', 'INVALID_PAYMENT_SIGNATURE')
  }
  const command = await reserveRazorpayCommand(userId, 'CHECKOUT_VERIFIED', key, input, { plan: checkout.plan, checkoutId: checkout._id })
  if (command.processingStatus === 'PROCESSED') return receiptData(command)
  return withBillingLease(userId, command._id, async ({ commit }) => {
    const snapshot = await providerSnapshot(razorpayClient(), checkout.providerSubscriptionId, input.razorpay_payment_id)
    if (snapshot.remote.plan_id !== checkout.providerPlanId) throw new ApiError(409, 'Checkout plan changed. Refresh billing.', 'RAZORPAY_PLAN_MISMATCH')
    const authorizationOnly = snapshot.remote.status === 'authenticated' && !snapshot.remote.current_start &&
      ['authorized', 'captured'].includes(snapshot.payment?.status) && snapshot.payment.currency === 'INR' &&
      snapshot.payment.amount <= getPlanPrice(snapshot.plan)
    if (!snapshot.paid && !authorizationOnly) {
      throw new ApiError(409, 'Payment is not confirmed for the current billing period. Refresh billing before retrying.', 'PAYMENT_NOT_CONFIRMED')
    }
    // Nominal mandate authentication is acknowledged without granting paid features.
    return synchronizeSnapshot(userId, snapshot, commit, command)
  })
}
export async function reconcileRazorpay(userId, key = randomUUID()) {
  const command = await reserveRazorpayCommand(userId, 'RECONCILED', key, {})
  if (command.processingStatus === 'PROCESSED') return receiptData(command)
  return withBillingLease(userId, command._id, async ({ current, commit }) => {
    const client = razorpayClient()
    const pending = await BillingEvent.findOne({ userId, ...pendingCheckoutFilter }).lean()
    if (pending && !pending.providerSubscriptionId && pending.externalAttemptedAt) {
      if (pending.providerStatus !== 'CREATING') throw new ApiError(503, 'The previous plan change requires confirmation. Retry its original request.', 'RAZORPAY_UNCERTAIN')
      const recovered = await recoverCreatedSubscription(client, pending)
      if (recovered.plan_id !== pending.providerPlanId || recovered.notes?.flowpilot_command !== String(pending._id)) {
        throw new ApiError(409, 'Provider subscription details require review.', 'RAZORPAY_SUBSCRIPTION_MISMATCH')
      }
      await commit(async (session) => BillingEvent.updateOne({ _id: pending._id }, { $set: {
        processingStatus: 'READY', providerSubscriptionId: recovered.id, providerStatus: recovered.status } }, { session }))
      pending.providerSubscriptionId = recovered.id
    }
    const id = pending?.providerSubscriptionId || (current.billingProvider === 'razorpay' ? current.providerSubscriptionId : null)
    if (!id) return commit(async (session, owned) => {
      await BillingEvent.updateOne({ _id: command._id }, { $set: { ...commandReceipt(owned), processingStatus: 'PROCESSED', processedAt: new Date() } }, { session })
      return receiptData(await BillingEvent.findById(command._id).session(session).lean())
    })
    await assertKnownSubscription(userId, id)
    return synchronizeSnapshot(userId, await providerSnapshot(client, id), commit, command)
  })
}
export async function cancelRazorpaySubscription(userId, key) {
  const command = await reserveRazorpayCommand(userId, 'SUBSCRIPTION_CANCELLED', key, {})
  if (command.processingStatus === 'PROCESSED') return receiptData(command)
  return withBillingLease(userId, command._id, async ({ current, commit }) => {
    try {
      const client = razorpayClient()
      const pending = await BillingEvent.findOne({ userId, ...pendingCheckoutFilter }).lean()
      const ids = [...new Set([pending?.providerSubscriptionId, current.billingProvider === 'razorpay' && current.providerSubscriptionId].filter(Boolean))]
      if (pending && !pending.providerSubscriptionId && pending.externalAttemptedAt) throw new ApiError(409, 'Recover the pending checkout before cancelling it.', 'CHECKOUT_RECOVERY_REQUIRED')
      for (const id of ids) { await assertKnownSubscription(userId, id); await cancelRemote(client, command, id) }
      return commit(async (session, owned) => {
        const updated = await Subscription.findOneAndUpdate({ _id: owned._id }, { $set: { cancelAtPeriodEnd: true,
          cancelledAt: new Date(), pendingPlan: null, pendingChangeAt: null,
          ...(ids.length ? { providerStatus: 'cancelled', lastSyncedAt: new Date(), nextBillingAt: null } : {}) } },
        { session, returnDocument: 'after' }).lean()
        if (pending) await BillingEvent.updateOne({ _id: pending._id }, { $set: { processingStatus: 'FAILED', checkoutOutcome: 'CANCELLED' } }, { session })
        await BillingEvent.updateOne({ _id: command._id }, { $set: { ...commandReceipt(updated), processingStatus: 'PROCESSED', processedAt: new Date() } }, { session })
        return receiptData(await BillingEvent.findById(command._id).session(session).lean())
      })
    } catch (error) { await recordCommandFailure(command, error); throw error }
  })
}
export async function billingHistory(userId, { page, limit }) {
  const filter = { userId, processingStatus: 'PROCESSED', eventType: { $in: ['PAYMENT_CONFIRMED', 'CHECKOUT_COMPLETED', 'SUBSCRIPTION_CANCELLED'] } }
  const [events, total] = await Promise.all([BillingEvent.find(filter).select('provider eventType plan amountPaisa currency receivedAt checkoutOutcome providerStatus')
    .sort({ receivedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), BillingEvent.countDocuments(filter)])
  logs.info('Billing history retrieved')
  return { events: events.map((event) => ({ id: String(event._id), provider: event.provider, eventType: event.eventType,
    plan: event.plan, amountPaisa: event.amountPaisa, currency: event.currency, receivedAt: event.receivedAt,
    status: event.checkoutOutcome || event.providerStatus || 'PROCESSED' })), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } }
}
export async function processRazorpayWebhook(raw, signature, eventId) {
  if (env.billing.provider !== 'razorpay' || !env.razorpay.webhookSecret) throw new ApiError(503, 'Razorpay webhooks are not enabled.', 'RAZORPAY_NOT_CONFIGURED')
  if (!Buffer.isBuffer(raw) || !verifySignature(raw, signature, env.razorpay.webhookSecret)) throw new ApiError(400, 'Invalid webhook signature.', 'INVALID_WEBHOOK_SIGNATURE')
  if (typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(eventId)) throw new ApiError(400, 'A valid Razorpay event identifier is required.', 'INVALID_WEBHOOK_EVENT_ID')
  let body
  try { body = JSON.parse(raw.toString('utf8')) } catch { throw new ApiError(400, 'Invalid webhook JSON.', 'INVALID_WEBHOOK') }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.event !== 'string') throw new ApiError(400, 'Invalid webhook event.', 'INVALID_WEBHOOK')
  const allowed = ['authenticated', 'activated', 'charged', 'updated', 'pending', 'halted', 'cancelled', 'completed', 'paused', 'resumed']
  if (!allowed.some((name) => body.event === 'subscription.' + name) && body.event !== 'payment.failed') return { accepted: true, ignored: true }
  const id = body.payload?.subscription?.entity?.id
  const payment = body.payload?.payment?.entity
  if (body.event.startsWith('subscription.') && !/^sub_[A-Za-z0-9]{1,100}$/.test(id || '')) throw new ApiError(400, 'Invalid subscription event.', 'INVALID_WEBHOOK')
  const known = id ? await BillingEvent.findOne({ provider: 'razorpay', eventType: 'CHECKOUT_CREATED', providerSubscriptionId: id }).lean() :
    payment?.invoice_id ? await providerCall(async () => {
      const invoice = await razorpayClient().invoices.fetch(payment.invoice_id)
      return BillingEvent.findOne({ provider: 'razorpay', eventType: 'CHECKOUT_CREATED', providerSubscriptionId: invoice.subscription_id }).lean()
    }) : null
  if (!known) {
    const commandId = body.payload?.subscription?.entity?.notes?.flowpilot_command
    if (/^[a-fA-F0-9]{24}$/.test(commandId || '') && await BillingEvent.exists({ _id: commandId,
      provider: 'razorpay', eventType: 'CHECKOUT_CREATED', processingStatus: { $in: ['PENDING', 'PROCESSING', 'UNCERTAIN'] } })) {
      throw new ApiError(503, 'Subscription creation is awaiting confirmation. Retry webhook delivery.', 'RAZORPAY_UNCERTAIN')
    }
    logs.info('Unrelated Razorpay webhook ignored')
    return { accepted: true, ignored: true }
  }
  const command = await reserveRazorpayCommand(known.userId, 'WEBHOOK', eventId, { hash: billingHash(raw) },
    { providerEventName: body.event, providerSubscriptionId: known.providerSubscriptionId })
  if (command.processingStatus === 'PROCESSED') return { accepted: true, duplicate: true }
  try {
    await withBillingLease(known.userId, command._id, async ({ commit }) => {
      // Fetch current subscription/invoice state. Payload ordering never determines entitlement.
      const snapshot = await providerSnapshot(razorpayClient(), known.providerSubscriptionId)
      await synchronizeSnapshot(known.userId, snapshot, commit, command)
    })
    logs.info({ event: body.event }, 'Razorpay webhook processed')
    return { accepted: true }
  } catch (error) { await recordCommandFailure(command, error); throw error }
}
