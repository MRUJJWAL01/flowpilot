import { PLANS } from '../../constants/plans.js'
import { env } from '../../config/env.js'

const names = { FREE: 'Free', PRO: 'Pro', BUSINESS: 'Business' }
export function getPlans() {
  const amounts = { FREE: 0, PRO: env.billing.proAmountPaisa, BUSINESS: env.billing.businessAmountPaisa }
  return { mode: env.billing.provider, currency: 'INR', plans: Object.entries(PLANS).map(([code, entitlements]) =>
    ({ code, name: names[code], amountPaisa: amounts[code], interval: 'month', entitlements })) }
}
export function getPlanPrice(plan) {
  return getPlans().plans.find((entry) => entry.code === plan).amountPaisa
}
