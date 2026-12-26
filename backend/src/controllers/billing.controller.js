import { ApiResponse } from '../utils/ApiResponse.js'
import { getPlans } from '../services/billing/plan.service.js'
import { getCurrentSubscription } from '../services/billing/subscription.service.js'
import { createCheckout, completeCheckout, cancelSubscription } from '../services/billing/billing.service.js'

export function plans(req, res) { res.json(new ApiResponse(getPlans(), 'Plans retrieved')) }
export async function subscription(req, res) {
  res.json(new ApiResponse(await getCurrentSubscription(req.auth.userId), 'Subscription retrieved'))
}
export async function checkout(req, res) {
  res.status(201).json(new ApiResponse(await createCheckout(req.auth.userId, req.billingKey, req.validated.body), 'Mock checkout created'))
}
export async function complete(req, res) {
  res.json(new ApiResponse(await completeCheckout(req.auth.userId, req.billingKey,
    req.validated.params.checkoutId, req.validated.body), 'Mock checkout completed'))
}
export async function cancel(req, res) {
  res.json(new ApiResponse(await cancelSubscription(req.auth.userId, req.billingKey), 'Subscription updated'))
}
