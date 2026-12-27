import Razorpay from 'razorpay'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../../config/env.js'
import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'
import { getPlanPrice } from '../../services/billing/plan.service.js'

export function razorpayClient() {
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(env.razorpay.keyId || '') || !env.razorpay.keySecret) {
    throw new ApiError(503, 'Configure Razorpay test credentials before using billing.', 'RAZORPAY_NOT_CONFIGURED')
  }
  const client = new Razorpay({ key_id: env.razorpay.keyId, key_secret: env.razorpay.keySecret })
  // The installed SDK exposes its Axios instance; bound transport without changing its API methods.
  if (client.api?.rq) Object.assign(client.api.rq.defaults, { timeout: 10000, maxRedirects: 0, maxContentLength: 1048576 })
  return client
}
export async function providerCall(operation) {
  try { return await operation() } catch (error) {
    if (error instanceof ApiError) throw error
    const status = error.statusCode || error.response?.status
    logs.error({ status: status || null }, 'Razorpay operation failed')
    if ([401, 403].includes(status)) throw new ApiError(503, 'Razorpay credentials or account access were rejected. Contact support.', 'RAZORPAY_AUTH_FAILED')
    if (status === 400) throw new ApiError(409, 'Razorpay could not perform this subscription operation.', 'RAZORPAY_OPERATION_UNSUPPORTED')
    throw new ApiError(503, 'Billing confirmation is unavailable. Refresh or retry the same request; do not start another payment.', 'RAZORPAY_UNCERTAIN')
  }
}
export function verifySignature(payload, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret).update(payload).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}
export async function validateProviderPlan(client, code) {
  const plan = await providerCall(() => client.plans.fetch(env.razorpay.plans[code]))
  if (plan.id !== env.razorpay.plans[code] || plan.period !== 'monthly' || plan.interval !== 1 ||
    plan.item?.currency !== 'INR' || plan.item?.amount !== getPlanPrice(code)) {
    throw new ApiError(503, 'The Razorpay test plan does not match the configured monthly price.', 'RAZORPAY_PLAN_MISMATCH')
  }
  return plan
}
export async function recoverCreatedSubscription(client, command) {
  for (let skip = 0; skip < 500; skip += 100) {
    const page = await providerCall(() => client.subscriptions.all({ count: 100, skip,
      from: Math.floor(command.receivedAt.getTime() / 1000) - 120 }))
    const found = page.items?.filter((item) => item.notes?.flowpilot_command === String(command._id)) || []
    if (found.length > 1) throw new ApiError(409, 'Multiple provider subscriptions require administrator review.', 'RAZORPAY_RECONCILIATION_REQUIRED')
    if (found.length === 1) return found[0]
    if (!page.items || page.items.length < 100) break
  }
  throw new ApiError(503, 'The earlier checkout is still unconfirmed. Refresh later or contact support; no additional subscription was created.', 'RAZORPAY_UNCERTAIN')
}
export async function providerSnapshot(client, id, paymentId) {
  const remote = await providerCall(() => client.subscriptions.fetch(id))
  if (remote.id !== id || remote.quantity !== 1) throw new ApiError(409, 'Provider subscription details do not match.', 'RAZORPAY_SUBSCRIPTION_MISMATCH')
  const plan = Object.entries(env.razorpay.plans).find(([, value]) => value === remote.plan_id)?.[0]
  if (!plan) throw new ApiError(409, 'Provider plan is not supported.', 'RAZORPAY_PLAN_MISMATCH')
  await validateProviderPlan(client, plan)
  let invoice
  if (paymentId) {
    const payment = await providerCall(() => client.payments.fetch(paymentId))
    if (!payment.invoice_id) throw new ApiError(409, 'Payment is not linked to a subscription invoice.', 'RAZORPAY_PAYMENT_MISMATCH')
    invoice = await providerCall(() => client.invoices.fetch(payment.invoice_id))
    if (invoice.subscription_id !== id || invoice.payment_id !== payment.id || payment.id !== paymentId) {
      throw new ApiError(409, 'Payment belongs to another subscription.', 'RAZORPAY_PAYMENT_MISMATCH')
    }
    invoice = { ...invoice, payment }
  } else {
    const invoices = await providerCall(() => client.invoices.all({ subscription_id: id, count: 100 }))
    const current = (invoices.items || []).filter((item) => item.subscription_id === id && item.status === 'paid' &&
      item.type === 'invoice' && item.billing_start === remote.current_start && item.billing_end === remote.current_end)
      .sort((a, b) => b.paid_at - a.paid_at)[0]
    if (current?.payment_id) {
      const payment = await providerCall(() => client.payments.fetch(current.payment_id))
      if (payment.invoice_id !== current.id || payment.id !== current.payment_id) throw new ApiError(409, 'Payment invoice mismatch.', 'RAZORPAY_PAYMENT_MISMATCH')
      invoice = { ...current, payment }
    }
  }
  const payment = invoice?.payment
  const paid = ['active', 'cancelled', 'completed', 'pending', 'halted', 'paused'].includes(remote.status) &&
    Number.isSafeInteger(remote.current_start) && Number.isSafeInteger(remote.current_end) && remote.current_end > remote.current_start &&
    invoice?.billing_start === remote.current_start && invoice?.billing_end === remote.current_end &&
    invoice?.type === 'invoice' && invoice.status === 'paid' && invoice.amount === getPlanPrice(plan) &&
    invoice.amount_paid === invoice.amount && invoice.currency === 'INR' && payment?.status === 'captured' &&
    payment.captured === true && payment.currency === 'INR' && payment.amount === invoice.amount && !payment.amount_refunded
  logs.info({ status: remote.status, paid: Boolean(paid) }, 'Razorpay state checked')
  return { remote, plan, paid: Boolean(paid), payment }
}
