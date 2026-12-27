import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { billingHistory, verifyRazorpayCheckout, reconcileRazorpay, processRazorpayWebhook, razorpayCheckoutData } from '../services/billing/razorpayBilling.service.js'
import { BillingEvent } from '../models/BillingEvent.js'
import { ApiResponse } from '../utils/ApiResponse.js'
import { getPlans } from '../services/billing/plan.service.js'
import { getCurrentSubscription } from '../services/billing/subscription.service.js'
import { createCheckout, completeCheckout, cancelSubscription } from '../services/billing/billing.service.js'

export function plans(req, res) { res.json(new ApiResponse(getPlans(), 'Plans retrieved')) }
export async function subscription(req, res) {
  res.json(new ApiResponse(await getCurrentSubscription(req.auth.userId), 'Subscription retrieved'))
}
export async function checkout(req, res) {
  res.status(201).json(new ApiResponse(await createCheckout(req.auth.userId, req.billingKey, req.validated.body), env.billing.provider === 'mock' ? 'Mock checkout created' : 'Subscription checkout prepared'))
}
export async function complete(req, res) {
  res.json(new ApiResponse(await completeCheckout(req.auth.userId, req.billingKey,
    req.validated.params.checkoutId, req.validated.body), 'Mock checkout completed'))
}
export async function cancel(req, res) {
  res.json(new ApiResponse(await cancelSubscription(req.auth.userId, req.billingKey), 'Subscription updated'))
}

export async function verify(req, res) {
  if (env.billing.provider !== 'razorpay') throw new ApiError(409, 'Razorpay billing is not enabled.', 'RAZORPAY_DISABLED')
  res.json(new ApiResponse(await verifyRazorpayCheckout(req.auth.userId, req.billingKey, req.validated.body), 'Checkout verified'))
}
export async function reconcile(req, res) {
  const data = env.billing.provider === 'razorpay' ? await reconcileRazorpay(req.auth.userId, req.billingKey) : await getCurrentSubscription(req.auth.userId)
  res.json(new ApiResponse(data, 'Subscription refreshed'))
}
export async function history(req, res) {
  const { events, meta } = await billingHistory(req.auth.userId, req.validated.query)
  res.json(new ApiResponse({ events }, 'Billing history retrieved', meta))
}
export async function pendingCheckout(req, res) {
  const event = await BillingEvent.findOne({ _id: req.validated.params.checkoutId, userId: req.auth.userId,
    provider: 'razorpay', eventType: 'CHECKOUT_CREATED' }).lean()
  if (!event) throw new ApiError(404, 'Checkout not found.', 'CHECKOUT_NOT_FOUND')
  if (event.processingStatus !== 'READY') throw new ApiError(409, 'Checkout is not ready. Retry its original request or refresh billing.', 'CHECKOUT_NOT_READY')
  res.json(new ApiResponse(razorpayCheckoutData(event), 'Checkout retrieved'))
}
export async function webhook(req, res) {
  if (Object.keys(req.query).length) throw new ApiError(400, 'Webhook query parameters are not supported.', 'VALIDATION_ERROR')
  const result = await processRazorpayWebhook(req.body, req.get('X-Razorpay-Signature'), req.get('x-razorpay-event-id'))
  res.json(new ApiResponse(result, 'Webhook accepted'))
}
